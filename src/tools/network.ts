/**
 * 网络请求监控工具
 *
 * 需求：
 * - 获取浏览器中发生的网络请求列表
 * - 支持按 URL 过滤（部分匹配）
 * - 支持按资源类型过滤（XHR、Fetch、JS、CSS 等）
 * - 支持按状态码过滤
 * - 支持只看失败的请求（4xx、5xx）
 * - 返回请求详情：URL、方法、状态码、耗时、请求/响应头
 *
 * 技术原理：
 * - 通过 CDP Network.requestWillBeSent 监听请求发起
 * - 通过 Network.responseReceived 监听响应返回
 * - 通过 Network.loadingFinished/LoadingFailed 监听请求完成/失败
 * - 所有请求存储在内存 Map<requestId, NetworkEntry> 中
 *
 * 限制：
 * - 只能获取连接建立后发起的请求（历史请求无法获取）
 * - 页面导航后请求列表保留（不清空），但跨页面可能产生大量请求
 */
import type { NetworkParams, NetworkResult } from '../types.js';
import type { BrowserPool } from '../browser.js';

export async function getNetworkRequests(
  pool: BrowserPool,
  params: NetworkParams,
): Promise<NetworkResult> {
  try {
    const conn = await pool.getConnection(params.browser);
    let requests = conn.getNetworkRequests();

    // 按 URL 过滤
    if (params.urlFilter) {
      const filter = params.urlFilter.toLowerCase();
      requests = requests.filter(r => r.url.toLowerCase().includes(filter));
    }

    // 按资源类型过滤
    if (params.resourceType) {
      requests = requests.filter(r => r.type === params.resourceType);
    }

    // 按状态码过滤
    if (params.statusCode !== undefined) {
      requests = requests.filter(r => r.status === params.statusCode);
    }

    // 只看失败
    if (params.onlyErrors) {
      requests = requests.filter(r => r.failed || (r.status && r.status >= 400));
    }

    // 限制数量
    const limit = params.limit || 50;
    const sliced = requests.slice(-limit);

    return { success: true, requests: sliced, count: sliced.length };
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }
}

export async function clearNetworkRequests(
  pool: BrowserPool,
  params: { browser?: string },
): Promise<{ success: boolean; error?: string }> {
  try {
    const conn = await pool.getConnection(params.browser);
    conn.clearNetworkRequests();
    return { success: true };
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }
}
