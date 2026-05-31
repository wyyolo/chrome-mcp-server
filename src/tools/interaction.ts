/**
 * 交互工具
 *
 * 需求：
 * - 点击页面上指定选择器的元素
 * - 在 input/textarea/contentEditable 元素中输入文本
 * - 支持等待元素出现后才执行操作
 * - 返回明确的执行结果描述
 */
import type { ClickParams, TypeParams, InteractionResult } from '../types.js';
import type { BrowserPool } from '../browser.js';

export async function click(
  pool: BrowserPool,
  params: ClickParams,
): Promise<InteractionResult> {
  try {
    const conn = await pool.getConnection(params.browser);
    const msg = await conn.click(params.selector, params.timeout || 5000);
    return { success: true, message: msg };
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }
}

export async function type(
  pool: BrowserPool,
  params: TypeParams,
): Promise<InteractionResult> {
  try {
    const conn = await pool.getConnection(params.browser);
    const msg = await conn.type(
      params.selector,
      params.text,
      params.clear || false,
      params.timeout || 5000,
    );
    return { success: true, message: msg };
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }
}
