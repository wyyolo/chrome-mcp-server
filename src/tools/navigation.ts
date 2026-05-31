/**
 * 导航工具
 *
 * 需求：
 * - 控制浏览器导航到指定 URL
 * - 支持等待页面完全加载或网络空闲
 * - 返回导航后的页面信息（URL、标题）
 */
import type { NavigateParams, NavigateResult, PageInfoParams, PageInfoResult, ScrollParams, InteractionResult, WaitForSelectorParams, WaitForSelectorResult } from '../types.js';
import type { BrowserPool } from '../browser.js';

export async function navigate(
  pool: BrowserPool,
  params: NavigateParams,
): Promise<NavigateResult> {
  try {
    const conn = await pool.getConnection(params.browser);
    const info = await conn.navigate(params.url, params.waitUntil || 'load');
    return { success: true, url: info.url, title: info.title };
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }
}

export async function getPageInfo(
  pool: BrowserPool,
  params: PageInfoParams,
): Promise<PageInfoResult> {
  try {
    const conn = await pool.getConnection(params.browser);
    const info = await conn.getPageInfo();
    // Get viewport size
    const { display } = await conn.evaluate(
      'JSON.stringify({ width: window.innerWidth, height: window.innerHeight })',
    );
    const viewport = JSON.parse(display);
    return {
      success: true,
      info: {
        url: info.url,
        title: info.title,
        readyState: 'complete',
        viewport,
      },
    };
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }
}

export async function reload(
  pool: BrowserPool,
  params: PageInfoParams,
): Promise<NavigateResult> {
  try {
    const conn = await pool.getConnection(params.browser);
    const client = conn.getClient();
    if (!client) throw new Error('未连接浏览器');
    await client.Page.reload();
    await client.Page.loadEventFired();
    const info = await conn.getPageInfo();
    return { success: true, url: info.url, title: info.title };
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }
}

export async function scroll(
  pool: BrowserPool,
  params: ScrollParams,
): Promise<InteractionResult> {
  try {
    const conn = await pool.getConnection(params.browser);
    const msg = await conn.scroll(params.x || 0, params.y || 0);
    return { success: true, message: msg };
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }
}

export async function waitForSelector(
  pool: BrowserPool,
  params: WaitForSelectorParams,
): Promise<WaitForSelectorResult> {
  try {
    const conn = await pool.getConnection(params.browser);
    await conn.waitForSelector(
      params.selector,
      params.timeout || 10000,
      params.state || 'visible',
    );
    return { success: true, found: true, message: `元素 "${params.selector}" 已出现` };
  } catch (err) {
    return {
      success: false,
      found: false,
      error: (err as Error).message,
    };
  }
}
