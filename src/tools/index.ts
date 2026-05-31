/**
 * 工具注册中心
 *
 * 将所有工具统一导出，并提供工具定义列表供 MCP Server 注册。
 * 每个工具包含 name、description、inputSchema 三部分。
 */
import type { BrowserPool } from '../browser.js';

// 导入所有工具函数
import { screenshot } from './screenshot.js';
import { navigate, getPageInfo, reload, scroll, waitForSelector } from './navigation.js';
import { click, type } from './interaction.js';
import { getConsoleLogs, clearConsoleLogs } from './console.js';
import { getNetworkRequests, clearNetworkRequests } from './network.js';
import { getDom } from './dom.js';
import { evaluate } from './evaluate.js';

// ========== 工具定义列表（MCP 协议要求） ==========

export const TOOL_DEFINITIONS = [
  // ---- 页面截图 ----
  {
    name: 'screenshot',
    description:
      '对当前浏览器页面进行截图，返回 Base64 编码的图片数据。支持全页面截图（包含滚动区域）以及对特定 CSS 选择器对应的元素进行区域截图。支持 PNG 和 JPEG 两种格式。',
    inputSchema: {
      type: 'object',
      properties: {
        browser: { type: 'string', description: '目标浏览器名称，如 "Chrome" 或 "Edge"。不传则使用默认浏览器' },
        selector: { type: 'string', description: '要截图的 CSS 选择器。不传则截取整个可视区域' },
        fullPage: { type: 'boolean', description: '是否截取完整页面（包含滚动区域），默认 false' },
        quality: { type: 'number', description: 'JPEG 图片质量 0-100，默认 80' },
        format: { type: 'string', enum: ['png', 'jpeg'], description: '图片格式，默认 png' },
      },
    },
  },

  // ---- 页面导航 ----
  {
    name: 'navigate',
    description: '控制浏览器导航到指定 URL。等待页面加载完成后返回新页面的标题和 URL。',
    inputSchema: {
      type: 'object',
      properties: {
        browser: { type: 'string', description: '目标浏览器名称' },
        url: { type: 'string', description: '要导航到的目标 URL' },
        waitUntil: { type: 'string', enum: ['load', 'networkIdle'], description: '等待策略：load=等待页面加载完成，networkIdle=等待网络空闲' },
      },
      required: ['url'],
    },
  },

  // ---- 页面刷新 ----
  {
    name: 'reload',
    description: '刷新当前浏览器页面。',
    inputSchema: {
      type: 'object',
      properties: {
        browser: { type: 'string', description: '目标浏览器名称' },
      },
    },
  },

  // ---- 页面信息 ----
  {
    name: 'get_page_info',
    description: '获取当前浏览器页面的基本信息，包括 URL、标题、视口尺寸。',
    inputSchema: {
      type: 'object',
      properties: {
        browser: { type: 'string', description: '目标浏览器名称' },
      },
    },
  },

  // ---- 元素点击 ----
  {
    name: 'click',
    description: '点击页面上指定 CSS 选择器的元素。操作前会自动滚动到该元素位置。',
    inputSchema: {
      type: 'object',
      properties: {
        browser: { type: 'string', description: '目标浏览器名称' },
        selector: { type: 'string', description: '要点击的元素的 CSS 选择器' },
        timeout: { type: 'number', description: '等待元素出现的超时时间（毫秒），默认 5000' },
      },
      required: ['selector'],
    },
  },

  // ---- 文本输入 ----
  {
    name: 'type',
    description: '在 input/textarea 或 contentEditable 元素中输入文本。支持先清空再输入。',
    inputSchema: {
      type: 'object',
      properties: {
        browser: { type: 'string', description: '目标浏览器名称' },
        selector: { type: 'string', description: '目标 input/textarea 元素的 CSS 选择器' },
        text: { type: 'string', description: '要输入的文本内容' },
        clear: { type: 'boolean', description: '是否在输入前清空已有内容，默认 false' },
        timeout: { type: 'number', description: '等待元素出现的超时时间（毫秒），默认 5000' },
      },
      required: ['selector', 'text'],
    },
  },

  // ---- 页面滚动 ----
  {
    name: 'scroll',
    description: '滚动浏览器页面到指定位置。',
    inputSchema: {
      type: 'object',
      properties: {
        browser: { type: 'string', description: '目标浏览器名称' },
        x: { type: 'number', description: '水平滚动位置（像素），默认 0' },
        y: { type: 'number', description: '垂直滚动位置（像素），默认 0' },
      },
    },
  },

  // ---- 等待元素 ----
  {
    name: 'wait_for_selector',
    description: '等待指定 CSS 选择器的元素出现（可见/隐藏/附加/分离）。',
    inputSchema: {
      type: 'object',
      properties: {
        browser: { type: 'string', description: '目标浏览器名称' },
        selector: { type: 'string', description: '要等待的元素的 CSS 选择器' },
        timeout: { type: 'number', description: '等待超时时间（毫秒），默认 10000' },
        state: { type: 'string', enum: ['visible', 'hidden', 'attached', 'detached'], description: '等待的状态，默认 visible' },
      },
      required: ['selector'],
    },
  },

  // ---- 控制台日志 ----
  {
    name: 'get_console_logs',
    description:
      '获取浏览器控制台的日志（console.log/warn/error 等）。返回最近 N 条日志，支持按级别过滤。注意：只能获取连接建立后产生的日志。',
    inputSchema: {
      type: 'object',
      properties: {
        browser: { type: 'string', description: '目标浏览器名称' },
        level: { type: 'string', enum: ['info', 'warning', 'error'], description: '按日志级别过滤' },
        limit: { type: 'number', description: '返回最近 N 条，默认 50' },
        clear: { type: 'boolean', description: '读取后是否清空日志，默认 false' },
      },
    },
  },

  // ---- 清空控制台日志 ----
  {
    name: 'clear_console_logs',
    description: '清空浏览器控制台日志缓冲区。',
    inputSchema: {
      type: 'object',
      properties: {
        browser: { type: 'string', description: '目标浏览器名称' },
      },
    },
  },

  // ---- 网络请求 ----
  {
    name: 'get_network_requests',
    description:
      '获取浏览器页面发起的所有网络请求列表。包括 XHR、Fetch、JS、CSS、图片等资源请求。每个请求包含 URL、方法、状态码、耗时、请求/响应头等信息。支持按 URL、资源类型、状态码过滤，支持只看失败的请求。',
    inputSchema: {
      type: 'object',
      properties: {
        browser: { type: 'string', description: '目标浏览器名称' },
        urlFilter: { type: 'string', description: '按 URL 过滤（支持部分匹配）' },
        resourceType: {
          type: 'string',
          enum: ['XHR', 'Fetch', 'JS', 'CSS', 'Img', 'Media', 'Font', 'Doc', 'WS', 'Manifest', 'Other'],
          description: '按资源类型过滤',
        },
        statusCode: { type: 'number', description: '按 HTTP 状态码过滤' },
        onlyErrors: { type: 'boolean', description: '只返回失败的请求（4xx、5xx 或网络错误），默认 false' },
        limit: { type: 'number', description: '返回最近 N 条，默认 50' },
      },
    },
  },

  // ---- 清空网络请求 ----
  {
    name: 'clear_network_requests',
    description: '清空浏览器网络请求记录列表。',
    inputSchema: {
      type: 'object',
      properties: {
        browser: { type: 'string', description: '目标浏览器名称' },
      },
    },
  },

  // ---- DOM 查询 ----
  {
    name: 'get_dom',
    description:
      '获取页面的 DOM 结构。支持按 CSS 选择器查找特定元素，控制返回的层级深度。返回简化后的 DOM 树（包含关键属性），以及原始 HTML 片段。',
    inputSchema: {
      type: 'object',
      properties: {
        browser: { type: 'string', description: '目标浏览器名称' },
        selector: { type: 'string', description: 'CSS 选择器。不传则返回 body 下的 DOM 结构' },
        depth: { type: 'number', description: '返回的最大层级深度，默认 5' },
        includeText: { type: 'boolean', description: '是否包含文本内容，默认 true' },
      },
    },
  },

  // ---- JS 执行 ----
  {
    name: 'evaluate',
    description:
      '在浏览器页面上下文中执行 JavaScript 代码。可用于读取页面状态、调用页面 API、操作 DOM 等。支持异步代码（Promise 会自动等待）。',
    inputSchema: {
      type: 'object',
      properties: {
        browser: { type: 'string', description: '目标浏览器名称' },
        expression: { type: 'string', description: '要执行的 JavaScript 表达式或代码' },
      },
      required: ['expression'],
    },
  },
];

// ========== 工具执行路由 ==========

/** 根据工具名称执行对应函数 */
export async function executeTool(
  name: string,
  args: Record<string, unknown>,
  pool: BrowserPool,
): Promise<Record<string, unknown>> {
  let result: unknown;

  switch (name) {
    case 'screenshot':
      result = await screenshot(pool, args as unknown as Parameters<typeof screenshot>[1]); break;
    case 'navigate':
      result = await navigate(pool, args as unknown as Parameters<typeof navigate>[1]); break;
    case 'reload':
      result = await reload(pool, args as unknown as Parameters<typeof reload>[1]); break;
    case 'get_page_info':
      result = await getPageInfo(pool, args as unknown as Parameters<typeof getPageInfo>[1]); break;
    case 'click':
      result = await click(pool, args as unknown as Parameters<typeof click>[1]); break;
    case 'type':
      result = await type(pool, args as unknown as Parameters<typeof type>[1]); break;
    case 'scroll':
      result = await scroll(pool, args as unknown as Parameters<typeof scroll>[1]); break;
    case 'wait_for_selector':
      result = await waitForSelector(pool, args as unknown as Parameters<typeof waitForSelector>[1]); break;
    case 'get_console_logs':
      result = await getConsoleLogs(pool, args as unknown as Parameters<typeof getConsoleLogs>[1]); break;
    case 'clear_console_logs':
      result = await clearConsoleLogs(pool, args as unknown as Parameters<typeof clearConsoleLogs>[1]); break;
    case 'get_network_requests':
      result = await getNetworkRequests(pool, args as unknown as Parameters<typeof getNetworkRequests>[1]); break;
    case 'clear_network_requests':
      result = await clearNetworkRequests(pool, args as unknown as Parameters<typeof clearNetworkRequests>[1]); break;
    case 'get_dom':
      result = await getDom(pool, args as unknown as Parameters<typeof getDom>[1]); break;
    case 'evaluate':
      result = await evaluate(pool, args as unknown as Parameters<typeof evaluate>[1]); break;
    default:
      return { success: false, error: `未知工具: ${name}` };
  }

  return result as Record<string, unknown>;
}
