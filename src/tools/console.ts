/**
 * 控制台日志工具
 *
 * 需求：
 * - 获取浏览器控制台的 console 日志
 * - 支持按级别过滤（info / warning / error）
 * - 支持限制返回条数
 * - 支持清空当前日志缓冲区
 *
 * 技术原理：
 * - 在页面注入 JS 拦截脚本，劫持 console.log/warn/error 等方法
 * - 同时监听 window.onerror 和 unhandledrejection 事件
 * - 日志存储在 window.__cdp_logs__ 数组中
 * - 通过 CDP Runtime.evaluate 读取该数组
 *
 * 限制：
 * - 只能获取注入之后产生的日志（历史日志无法获取）
 * - 页面导航后需要重新注入
 */
import type { ConsoleParams, ConsoleResult } from '../types.js';
import type { BrowserPool } from '../browser.js';

export async function getConsoleLogs(
  pool: BrowserPool,
  params: ConsoleParams,
): Promise<ConsoleResult> {
  try {
    const conn = await pool.getConnection(params.browser);
    const entries = await conn.getConsoleLogs(params.level, params.limit || 50);

    if (params.clear) {
      await conn.clearConsoleLogs();
    }

    return { success: true, entries, count: entries.length };
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }
}

export async function clearConsoleLogs(
  pool: BrowserPool,
  params: { browser?: string },
): Promise<{ success: boolean; error?: string }> {
  try {
    const conn = await pool.getConnection(params.browser);
    await conn.clearConsoleLogs();
    return { success: true };
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }
}
