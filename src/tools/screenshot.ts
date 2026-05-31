/**
 * 截图工具
 *
 * 需求：
 * - 对当前浏览器页面进行截图，返回 Base64 图片
 * - 支持全页面截图（包含滚动区域）
 * - 支持对特定元素区域截图
 * - 支持 PNG / JPEG 格式选择
 */
import type { ScreenshotParams, ScreenshotResult } from '../types.js';
import type { BrowserPool } from '../browser.js';

export async function screenshot(
  pool: BrowserPool,
  params: ScreenshotParams,
): Promise<ScreenshotResult> {
  try {
    const conn = await pool.getConnection(params.browser);
    const format = params.format || 'png';
    const quality = params.quality || 80;
    const fullPage = params.fullPage || false;

    const { data, mimeType } = await conn.screenshot(
      format,
      quality,
      fullPage,
      params.selector,
    );

    return { success: true, data, mimeType };
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }
}
