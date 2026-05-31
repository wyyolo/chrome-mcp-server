/**
 * 浏览器连接管理
 *
 * 技术原理：
 * 1. CDP 协议基于 WebSocket，浏览器启动时通过 --remote-debugging-port 开启调试服务
 * 2. 先通过 HTTP 获取 http://localhost:{port}/json 得到所有可用 Target（标签页）
 * 3. 再通过 chrome-remote-interface 连接到指定 Target 的 WebSocket 地址
 * 4. 同一 Target 同时只能被一个客户端连接（DevTools 也是客户端）
 *
 * 架构设计：
 * - BrowserPool 管理多个浏览器连接
 * - 每个浏览器维护自己的 Target 列表
 * - 自动选择活跃的 page 类型 Target
 */
import CDP from 'chrome-remote-interface';
import type { Client } from 'chrome-remote-interface';
import type {
  BrowserConfig,
  ServerConfig,
  TargetInfo,
  ConsoleEntry,
  NetworkEntry,
} from './types.js';

// ========== 默认配置 ==========

export const DEFAULT_CONFIG: ServerConfig = {
  browsers: [
    { name: 'Chrome', type: 'chrome', port: 9222, host: 'localhost', default: true },
    { name: 'Edge', type: 'edge', port: 9223, host: 'localhost' },
  ],
  timeout: 10000,
};

// ========== Target 管理 ==========

/** 通过 HTTP 获取浏览器所有可用目标 */
async function fetchTargets(host: string, port: number): Promise<TargetInfo[]> {
  try {
    const response = await fetch(`http://${host}:${port}/json`);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    const targets: TargetInfo[] = await response.json();
    return targets.filter(t => t.type === 'page');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ECONNREFUSED') {
      throw new Error(
        `无法连接到浏览器调试端口 ${port}。请确认浏览器已启动且开启了远程调试端口。\n` +
        `Chrome: /Applications/Google\\ Chrome.app/Contents/MacOS/Google\\ Chrome --remote-debugging-port=${port}\n` +
        `Edge:   /Applications/Microsoft\\ Edge.app/Contents/MacOS/Microsoft\\ Edge --remote-debugging-port=${port}`
      );
    }
    throw new Error(`获取浏览器 Target 列表失败: ${(err as Error).message}`);
  }
}

/** 获取第一个可用的 page Target */
async function getFirstPageTarget(host: string, port: number): Promise<TargetInfo> {
  const targets = await fetchTargets(host, port);
  if (targets.length === 0) {
    throw new Error(`浏览器 ${host}:${port} 没有打开的标签页`);
  }
  // 优先选活跃的（非 devtools 页面）
  const active = targets.find(t => !t.url.startsWith('devtools://')) || targets[0];
  return active;
}

// ========== 控制台日志搜集器 ==========

/** 在页面注入日志拦截脚本 */
const LOG_INTERCEPTOR = `
(() => {
  if (window.__cdp_log_collector__) return;
  window.__cdp_log_collector__ = true;
  window.__cdp_logs__ = [];
  const levels = ['log','info','warn','error','debug'];
  levels.forEach(level => {
    const orig = console[level];
    console[level] = function(...args) {
      window.__cdp_logs__.push({
        level: level === 'log' ? 'info' : level,
        text: args.map(a => {
          try {
            if (a instanceof Error) return a.stack || a.message;
            return typeof a === 'object' ? JSON.stringify(a, null, 2) : String(a);
          } catch(e) { return String(a); }
        }).join(' '),
        timestamp: Date.now()
      });
      orig.apply(console, args);
    };
  });
  // 也捕获未处理的错误
  window.addEventListener('error', e => {
    window.__cdp_logs__.push({
      level: 'error',
      text: e.message + (e.filename ? ' (' + e.filename + ':' + e.lineno + ')' : ''),
      timestamp: Date.now()
    });
  });
  window.addEventListener('unhandledrejection', e => {
    window.__cdp_logs__.push({
      level: 'error',
      text: 'Unhandled Promise: ' + (e.reason?.message || e.reason || ''),
      timestamp: Date.now()
    });
  });
})();
`;

// ========== 浏览器连接类 ==========

/** 单个 CDP 客户端连接的状态 */
interface ConnectionState {
  client: Client;
  config: BrowserConfig;
  targetId: string;
  /** 搜集的网络请求 */
  networkRequests: Map<string, NetworkEntry>;
}

export class BrowserConnection {
  private client: Client | null = null;
  private config: BrowserConfig;
  private networkRequests: Map<string, NetworkEntry> = new Map();
  private logInterceptorInjected = false;

  constructor(config: BrowserConfig) {
    this.config = config;
  }

  /** 获取配置 */
  getConfig(): BrowserConfig {
    return this.config;
  }

  /** 建立连接 */
  async connect(): Promise<void> {
    if (this.client) {
      // 已连接则跳过
      return;
    }

    const host = this.config.host || 'localhost';
    const target = await getFirstPageTarget(host, this.config.port);
    const wsUrl = target.url || `ws://${host}:${this.config.port}/devtools/page/${target.id}`;

    // 从原始 JSON 返回的 devtoolsFrontendUrl 中提取 WebSocket URL
    // chrome-remote-interface 可以直接用 host:port + targetId
    this.client = await CDP({
      host,
      port: this.config.port,
      target: target.id,
    });

    // 监听必要的域
    const { Page, Runtime, Network, Console, Log } = this.client;

    await Promise.all([
      Page.enable(),
      Runtime.enable(),
      Network.enable(),
      // Log domain 可能不存在于某些旧版本
      Log?.enable()?.catch(() => {}),
    ]);

    // 监听网络请求
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    Network.requestWillBeSent?.((params: any) => {
      this.networkRequests.set(params.requestId, {
        requestId: params.requestId,
        url: params.request.url,
        method: params.request.method,
        type: params.type || 'Other',
        mimeType: params.request.headers?.['content-type'],
        requestHeaders: (params.request.headers as Record<string, string>) || {},
        encodedDataLength: 0,
      });
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    Network.responseReceived?.((params: any) => {
      const entry = this.networkRequests.get(params.requestId);
      if (entry) {
        entry.status = params.response.status;
        entry.statusText = params.response.statusText;
        entry.mimeType = params.response.mimeType;
        entry.responseHeaders = (params.response.headers as Record<string, string>) || {};
      }
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    Network.loadingFinished?.((params: any) => {
      const entry = this.networkRequests.get(params.requestId);
      if (entry) {
        entry.encodedDataLength = params.encodedDataLength;
        if (params.timestamp) {
          entry.duration = params.timestamp * 1000;
        }
      }
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    Network.loadingFailed?.((params: any) => {
      const entry = this.networkRequests.get(params.requestId);
      if (entry) {
        entry.failed = true;
        entry.errorText = params.errorText;
      }
    });

    // 注入日志拦截
    await this.injectLogInterceptor();
  }

  /** 注入前端日志拦截脚本 */
  private async injectLogInterceptor(): Promise<void> {
    if (!this.client) return;
    try {
      await this.client.Runtime.evaluate({
        expression: LOG_INTERCEPTOR,
      });
      this.logInterceptorInjected = true;
    } catch {
      // 非关键操作，忽略失败
    }
  }

  /** 每页导航后重新注入 */
  private async ensureInterceptor(): Promise<void> {
    if (!this.logInterceptorInjected) {
      await this.injectLogInterceptor();
    }
  }

  /** 获取 CDP Client */
  getClient(): Client | null {
    return this.client;
  }

  /** 获取搜集的网络请求列表 */
  getNetworkRequests(): NetworkEntry[] {
    return Array.from(this.networkRequests.values());
  }

  /** 清空网络请求列表 */
  clearNetworkRequests(): void {
    this.networkRequests.clear();
  }

  /** 获取控制台日志 */
  async getConsoleLogs(level?: string, limit = 50): Promise<ConsoleEntry[]> {
    if (!this.client) throw new Error('未连接浏览器');
    await this.ensureInterceptor();

    const result = await this.client.Runtime.evaluate({
      expression: `window.__cdp_logs__ ? window.__cdp_logs__.slice(-${limit}) : []`,
      returnByValue: true,
    });

    let logs: ConsoleEntry[] = (result.result.value as ConsoleEntry[]) || [];
    if (level) {
      logs = logs.filter(l => l.level === level);
    }
    return logs;
  }

  /** 清空控制台日志 */
  async clearConsoleLogs(): Promise<void> {
    if (!this.client) return;
    try {
      await this.client.Runtime.evaluate({
        expression: 'window.__cdp_logs__ = [];',
      });
    } catch {
      // 忽略
    }
  }

  /** 导航到指定 URL */
  async navigate(url: string, waitUntil: 'load' | 'networkIdle' = 'load'): Promise<{ url: string; title: string }> {
    if (!this.client) throw new Error('未连接浏览器');

    const { Page } = this.client;
    this.logInterceptorInjected = false; // 导航后需要重新注入

    await Page.navigate({ url });

    // 等待加载
    if (waitUntil === 'load') {
      await Page.loadEventFired();
    } else {
      // 简单模拟 networkIdle：等 load 事件后再等 500ms
      await Page.loadEventFired();
      await sleep(500);
    }

    // 获取当前页面信息
    const info = await this.getPageInfo();
    return info;
  }

  /** 获取页面信息 */
  async getPageInfo(): Promise<{ url: string; title: string }> {
    if (!this.client) throw new Error('未连接浏览器');
    const { Runtime } = this.client;

    const [urlResult, titleResult] = await Promise.all([
      Runtime.evaluate({ expression: 'document.location.href', returnByValue: true }),
      Runtime.evaluate({ expression: 'document.title', returnByValue: true }),
    ]);

    return {
      url: (urlResult.result.value as string) || '',
      title: (titleResult.result.value as string) || '',
    };
  }

  /** 截图 */
  async screenshot(format: 'png' | 'jpeg' = 'png', quality = 80, fullPage = false, selector?: string): Promise<{ data: string; mimeType: string }> {
    if (!this.client) throw new Error('未连接浏览器');
    const { Page } = this.client;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const opts: any = {
      format,
      quality: format === 'jpeg' ? quality : undefined,
      captureBeyondViewport: fullPage,
    };

    if (selector) {
      // 需要先定位元素再裁剪，简化处理：对选择器元素截取
      const rectResult = await this.client.Runtime.evaluate({
        expression: `
          (() => {
            const el = document.querySelector('${selector.replace(/'/g, "\\'")}');
            if (!el) return null;
            const rect = el.getBoundingClientRect();
            return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
          })()
        `,
        returnByValue: true,
      });

      const rect = rectResult.result.value as { x: number; y: number; width: number; height: number } | null;
      if (rect && rect.width > 0 && rect.height > 0) {
        opts.clip = { x: rect.x, y: rect.y, width: rect.width, height: rect.height, scale: 1 };
      }
    }

    const result = await Page.captureScreenshot(opts);
    const mimeType = `image/${format}`;
    return { data: result.data, mimeType };
  }

  /** 点击元素 */
  async click(selector: string, timeout = 5000): Promise<string> {
    if (!this.client) throw new Error('未连接浏览器');
    const { Runtime } = this.client;

    // 先等待元素出现
    await this.waitForSelector(selector, timeout, 'visible');

    // 通过 JS 执行点击（比 CDP Input.domain 更可靠）
    const result = await Runtime.evaluate({
      expression: `
        (() => {
          const el = document.querySelector('${selector.replace(/'/g, "\\'")}');
          if (!el) return { ok: false, msg: '元素未找到: ${selector}' };
          el.scrollIntoView({ behavior: 'instant', block: 'center' });
          el.click();
          return { ok: true, msg: '已点击 ' + el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className ? '.' + el.className.split(' ')[0] : '') };
        })()
      `,
      returnByValue: true,
    });

    const res = result.result.value as { ok: boolean; msg: string };
    if (!res.ok) throw new Error(res.msg);
    return res.msg;
  }

  /** 输入文本 */
  async type(selector: string, text: string, clear = false, timeout = 5000): Promise<string> {
    if (!this.client) throw new Error('未连接浏览器');
    const { Runtime } = this.client;

    await this.waitForSelector(selector, timeout, 'visible');

    const result = await Runtime.evaluate({
      expression: `
        (() => {
          const el = document.querySelector('${selector.replace(/'/g, "\\'")}');
          if (!el) return { ok: false, msg: '元素未找到: ${selector}' };
          el.scrollIntoView({ behavior: 'instant', block: 'center' });
          el.focus();
          ${clear ? `if (el.value !== undefined) el.value = '';` : ''}
          // 模拟输入事件
          const originalValue = el.value !== undefined ? el.value : '';
          if (el.value !== undefined) {
            el.value = ${clear ? 'text' : `originalValue + text`};
          } else if (el.isContentEditable) {
            el.textContent = ${clear ? 'text' : `el.textContent + text`};
          }
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
          return { ok: true, msg: '已在 ' + el.tagName.toLowerCase() + ' 中输入 "${text.replace(/"/g, '\\"')}"' };
        })()
      `,
      returnByValue: true,
    });

    const res = result.result.value as { ok: boolean; msg: string };
    if (!res.ok) throw new Error(res.msg);
    return res.msg;
  }

  /** 滚动页面 */
  async scroll(x = 0, y = 0): Promise<string> {
    if (!this.client) throw new Error('未连接浏览器');
    await this.client.Runtime.evaluate({
      expression: `window.scrollTo(${x}, ${y});`,
    });
    return `页面已滚动到 (${x}, ${y})`;
  }

  /** 执行 JavaScript */
  async evaluate(expression: string): Promise<{ result: unknown; display: string }> {
    if (!this.client) throw new Error('未连接浏览器');
    const result = await this.client.Runtime.evaluate({
      expression,
      returnByValue: true,
      awaitPromise: true,
    });

    const value = result.result.value;
    let display: string;
    if (value === null) display = 'null';
    else if (value === undefined) display = 'undefined';
    else if (typeof value === 'object') {
      try { display = JSON.stringify(value, null, 2); } catch { display = String(value); }
    } else {
      display = String(value);
    }

    return { result: value, display };
  }

  /** 获取 DOM 结构 */
  async getDom(selector?: string, depth = 5, includeText = true): Promise<{ node: unknown; html: string }> {
    if (!this.client) throw new Error('未连接浏览器');
    const { Runtime } = this.client;

    const expression = selector
      ? `
        (() => {
          const el = document.querySelector('${selector.replace(/'/g, "\\'")}');
          if (!el) return { node: null, html: '' };
          return { node: serializeNode(el, ${depth}, ${includeText}), html: el.outerHTML.substring(0, 5000) };
        })()
      `
      : `
        (() => {
          return { node: serializeNode(document.body, ${depth}, ${includeText}), html: '' };
        })()
      `;

    // 注入序列化函数
    const fullExpression = `
      function serializeNode(el, maxDepth, includeText) {
        if (!el || !el.tagName) return null;
        const node = {
          tag: el.tagName.toLowerCase(),
          selector: el.id ? '#' + el.id : el.tagName.toLowerCase() + (el.className ? '.' + el.className.split(' ').filter(c=>c).join('.') : ''),
          attributes: {},
          text: includeText ? (el.childNodes.length === 1 && el.childNodes[0].nodeType === 3 ? el.textContent?.trim()?.substring(0, 200) : undefined) : undefined,
          children: [],
          childCount: el.children.length
        };
        for (const attr of el.attributes) {
          if (attr.name === 'class') node.attributes['class'] = attr.value.substring(0, 100);
          else if (attr.name === 'id') node.attributes['id'] = attr.value;
          else if (['href','src','type','name','placeholder','value','alt','title','role','aria-label','data-testid'].includes(attr.name)) {
            node.attributes[attr.name] = attr.value.substring(0, 200);
          }
        }
        if (maxDepth > 0) {
          for (const child of el.children) {
            const c = serializeNode(child, maxDepth - 1, includeText);
            if (c) node.children.push(c);
          }
        }
        return node;
      }
      ${expression}
    `;

    const result = await Runtime.evaluate({
      expression: fullExpression,
      returnByValue: true,
    });

    const data = result.result.value as { node: unknown; html: string };
    return { node: data?.node || null, html: data?.html || '' };
  }

  /** 等待元素 */
  async waitForSelector(
    selector: string,
    timeout = 10000,
    state: 'visible' | 'hidden' | 'attached' | 'detached' = 'visible',
  ): Promise<boolean> {
    if (!this.client) throw new Error('未连接浏览器');
    const { Runtime } = this.client;

    const start = Date.now();
    while (Date.now() - start < timeout) {
      const result = await Runtime.evaluate({
        expression: `
          (() => {
            const el = document.querySelector('${selector.replace(/'/g, "\\'")}');
            if (!el) return 'missing';
            const rect = el.getBoundingClientRect();
            const visible = rect.width > 0 && rect.height > 0;
            return visible ? 'visible' : 'hidden';
          })()
        `,
        returnByValue: true,
      });

      const s = result.result.value as string;
      if (state === 'visible' && s === 'visible') return true;
      if (state === 'hidden' && s === 'hidden') return true;
      if (state === 'attached' && s !== 'missing') return true;
      if (state === 'detached' && s === 'missing') return true;

      await sleep(200);
    }
    throw new Error(`等待元素 "${selector}" 超时 (${timeout}ms)，状态要求: ${state}`);
  }

  /** 断开连接 */
  async disconnect(): Promise<void> {
    if (this.client) {
      try {
        await this.client.close();
      } catch {
        // 忽略关闭错误
      }
      this.client = null;
      this.networkRequests.clear();
      this.logInterceptorInjected = false;
    }
  }
}

// ========== 浏览器连接池 ==========

export class BrowserPool {
  private connections: Map<string, BrowserConnection> = new Map();
  private defaultName: string;

  constructor(private config: ServerConfig = DEFAULT_CONFIG) {
    this.defaultName = config.browsers.find(b => b.default)?.name || config.browsers[0]?.name || 'Chrome';
  }

  /** 获取配置 */
  getConfig(): ServerConfig {
    return this.config;
  }

  /** 获取或创建连接 */
  async getConnection(name?: string): Promise<BrowserConnection> {
    const targetName = name || this.defaultName;
    let conn = this.connections.get(targetName);

    if (!conn) {
      const browserConfig = this.config.browsers.find(b => b.name === targetName);
      if (!browserConfig) {
        throw new Error(
          `未找到浏览器配置 "${targetName}"。已配置的浏览器: ${this.config.browsers.map(b => b.name).join(', ')}`
        );
      }
      conn = new BrowserConnection(browserConfig);
      await conn.connect();
      this.connections.set(targetName, conn);
    }

    // 确保连接有效（断线重连）
    if (!conn.getClient()) {
      try { await conn.connect(); } catch (err) {
        throw new Error(`重新连接浏览器 "${targetName}" 失败: ${(err as Error).message}`);
      }
    }

    return conn;
  }

  /** 获取所有可用目标 */
  async getTargets(browserName: string): Promise<TargetInfo[]> {
    const config = this.config.browsers.find(b => b.name === browserName);
    if (!config) throw new Error(`未找到浏览器配置 "${browserName}"`);
    return fetchTargets(config.host || 'localhost', config.port);
  }

  /** 断开所有连接 */
  async disconnectAll(): Promise<void> {
    const disconnects = Array.from(this.connections.values()).map(c => c.disconnect());
    await Promise.allSettled(disconnects);
    this.connections.clear();
  }
}

// ========== 工具函数 ==========

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}
