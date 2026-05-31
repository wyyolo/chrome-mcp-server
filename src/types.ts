/**
 * 浏览器 MCP Server —— 核心类型定义
 *
 * 技术原理：
 * - CDP (Chrome DevTools Protocol) 是 Chromium 浏览器暴露的调试协议
 * - 通过 WebSocket 连接到浏览器的远程调试端口，即可远程操控浏览器
 * - 所有 Chromium 内核浏览器（Chrome、Edge 等）共用同一套协议
 */

// ========== 浏览器配置 ==========

/** 支持的浏览器类型 */
export type BrowserType = 'chrome' | 'edge' | 'chromium';

/** 单个浏览器的连接配置 */
export interface BrowserConfig {
  /** 浏览器名称（自定义，用于在 Claude Code 中区分） */
  name: string;
  /** 浏览器类型 */
  type: BrowserType;
  /** CDP 远程调试端口 */
  port: number;
  /** CDP 调试地址，默认 localhost */
  host?: string;
  /** 是否为默认浏览器 */
  default?: boolean;
}

/** 全局配置 */
export interface ServerConfig {
  /** 多浏览器配置列表 */
  browsers: BrowserConfig[];
  /** 默认超时（毫秒） */
  timeout: number;
}

// ========== CDP 连接相关 ==========

/** CDP Target 信息（代表一个浏览器标签页） */
export interface TargetInfo {
  id: string;
  title: string;
  url: string;
  faviconUrl?: string;
  /** 页面类型：page | iframe | worker | ... */
  type: string;
  /** 是否已被另一个客户端连接 */
  attached: boolean;
}

// ========== MCP 工具参数 ==========

/** 浏览器选择参数（所有工具共用） */
export interface BrowserSelector {
  /** 目标浏览器名称（对应配置中的 name），不传则使用默认浏览器 */
  browser?: string;
}

/** 截图工具参数 */
export interface ScreenshotParams extends BrowserSelector {
  /** 截图区域选择器，不传则全屏 */
  selector?: string;
  /** 是否截取完整页面（包含滚动区域） */
  fullPage?: boolean;
  /** 图片质量 0-100（仅 JPEG 格式） */
  quality?: number;
  /** 图片格式：png | jpeg */
  format?: 'png' | 'jpeg';
}

/** 导航工具参数 */
export interface NavigateParams extends BrowserSelector {
  /** 目标 URL */
  url: string;
  /** 等待策略：load = 等页面加载完成，networkIdle = 等网络空闲 */
  waitUntil?: 'load' | 'networkIdle';
}

/** 元素交互参数 */
export interface ClickParams extends BrowserSelector {
  /** CSS 选择器 */
  selector: string;
  /** 等待选择器出现的超时时间（毫秒），默认 5000 */
  timeout?: number;
}

/** 键盘输入参数 */
export interface TypeParams extends ClickParams {
  /** 要输入的文本 */
  text: string;
  /** 是否先清空再输入 */
  clear?: boolean;
}

/** JavaScript 执行参数 */
export interface EvaluateParams extends BrowserSelector {
  /** 要执行的 JS 表达式或函数体 */
  expression: string;
}

/** DOM 查询参数 */
export interface DomParams extends BrowserSelector {
  /** CSS 选择器，不传则返回 body 下的概要结构 */
  selector?: string;
  /** 返回层级深度，默认 5 */
  depth?: number;
  /** 是否包含文本内容 */
  includeText?: boolean;
}

/** 控制台日志查询参数 */
export interface ConsoleParams extends BrowserSelector {
  /** 日志过滤级别 */
  level?: 'verbose' | 'info' | 'warning' | 'error';
  /** 返回最近 N 条，默认 50 */
  limit?: number;
  /** 是否清空已有日志 */
  clear?: boolean;
}

/** 网络请求查询参数 */
export interface NetworkParams extends BrowserSelector {
  /** 按 URL 过滤（支持部分匹配） */
  urlFilter?: string;
  /** 按请求类型过滤：XHR | Fetch | JS | CSS | Img | Media | Font | Doc | WS | Manifest | Other */
  resourceType?: string;
  /** 按 HTTP 状态码过滤 */
  statusCode?: number;
  /** 只返回失败的请求（4xx, 5xx） */
  onlyErrors?: boolean;
  /** 返回最近 N 条，默认 50 */
  limit?: number;
}

/** 页面信息参数 */
export interface PageInfoParams extends BrowserSelector {
  // 无需额外参数
}

/** 页面滚动参数 */
export interface ScrollParams extends BrowserSelector {
  /** 水平滚动位置（像素） */
  x?: number;
  /** 垂直滚动位置（像素） */
  y?: number;
}

/** 等待元素参数 */
export interface WaitForSelectorParams extends BrowserSelector {
  /** CSS 选择器 */
  selector: string;
  /** 等待超时（毫秒），默认 10000 */
  timeout?: number;
  /** 等待状态：visible | hidden | attached | detached */
  state?: 'visible' | 'hidden' | 'attached' | 'detached';
}

// ========== 工具返回结果 ==========

/** 截图结果 */
export interface ScreenshotResult {
  success: boolean;
  /** Base64 编码的图片 */
  data?: string;
  /** MIME 类型 */
  mimeType?: string;
  error?: string;
}

/** 导航结果 */
export interface NavigateResult {
  success: boolean;
  url?: string;
  title?: string;
  error?: string;
}

/** 控制台日志条目 */
export interface ConsoleEntry {
  level: string;
  text: string;
  timestamp: number;
  url?: string;
  lineNumber?: number;
  /** 参数（对象会被序列化） */
  args?: string[];
}

/** 控制台日志结果 */
export interface ConsoleResult {
  success: boolean;
  entries?: ConsoleEntry[];
  count?: number;
  error?: string;
}

/** 网络请求条目 */
export interface NetworkEntry {
  requestId: string;
  url: string;
  method: string;
  status?: number;
  statusText?: string;
  type: string;
  mimeType?: string;
  /** 请求耗时（毫秒） */
  duration?: number;
  /** 请求/响应头 */
  requestHeaders?: Record<string, string>;
  responseHeaders?: Record<string, string>;
  /** 响应体大小 */
  encodedDataLength?: number;
  /** 是否失败 */
  failed?: boolean;
  errorText?: string;
}

/** 网络请求结果 */
export interface NetworkResult {
  success: boolean;
  requests?: NetworkEntry[];
  count?: number;
  error?: string;
}

/** DOM 节点 */
export interface DomNode {
  tag: string;
  selector: string;
  attributes?: Record<string, string>;
  text?: string;
  children?: DomNode[];
  childCount?: number;
}

/** DOM 查询结果 */
export interface DomResult {
  success: boolean;
  node?: DomNode;
  html?: string;
  error?: string;
}

/** 交互结果（点击、输入、滚动） */
export interface InteractionResult {
  success: boolean;
  message?: string;
  error?: string;
}

/** JS 执行结果 */
export interface EvaluateResult {
  success: boolean;
  result?: unknown;
  /** 结果的字符串表示 */
  display?: string;
  error?: string;
}

/** 页面信息 */
export interface PageInfo {
  url: string;
  title: string;
  readyState: string;
  /** 视口尺寸 */
  viewport: { width: number; height: number };
}

/** 页面信息结果 */
export interface PageInfoResult {
  success: boolean;
  info?: PageInfo;
  error?: string;
}

/** 等待元素结果 */
export interface WaitForSelectorResult {
  success: boolean;
  found?: boolean;
  message?: string;
  error?: string;
}
