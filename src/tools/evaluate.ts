/**
 * JavaScript 执行工具
 *
 * 需求：
 * - 在浏览器页面中执行任意 JavaScript 代码
 * - 返回执行结果的值和字符串表示
 * - 支持异步 Promise 返回值
 *
 * 技术原理：
 * - 通过 CDP Runtime.evaluate 在页面上下文执行代码
 * - awaitPromise: true 等待 Promise 完成
 * - returnByValue: true 将结果序列化传回
 *
 * 安全提醒：
 * - 此工具可执行任意 JS，Claude Code 会谨慎使用
 * - 仅操作当前页面，不影响浏览器其他部分
 *
 * 使用场景：
 * - 读取页面变量/状态（如 window.__APP_STATE__）
 * - 调用页面暴露的 API
 * - 快速调试和验证 DOM 操作
 */
import type { EvaluateParams, EvaluateResult } from '../types.js';
import type { BrowserPool } from '../browser.js';

export async function evaluate(
  pool: BrowserPool,
  params: EvaluateParams,
): Promise<EvaluateResult> {
  try {
    const conn = await pool.getConnection(params.browser);
    const { result, display } = await conn.evaluate(params.expression);
    return { success: true, result, display };
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }
}
