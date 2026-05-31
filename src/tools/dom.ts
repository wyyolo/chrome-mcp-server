/**
 * DOM 查询工具
 *
 * 需求：
 * - 获取页面的 DOM 结构
 * - 支持按 CSS 选择器查找特定元素
 * - 支持控制返回的层级深度
 * - 包含关键属性信息（id、class、href、src 等）
 * - 可选包含元素文本内容
 *
 * 技术原理：
 * - 在页面执行 JS 递归序列化 DOM 树
 * - 每个节点只保留关键信息：tag、selector、attributes、text、children
 * - 支持设置 maxDepth 控制深度，避免返回过大数据
 *
 * 使用场景：
 * - AI 排查布局问题时查看页面结构
 * - 查找特定元素的选择器
 * - 了解页面组件层次
 */
import type { DomParams, DomResult } from '../types.js';
import type { BrowserPool } from '../browser.js';

export async function getDom(
  pool: BrowserPool,
  params: DomParams,
): Promise<DomResult> {
  try {
    const conn = await pool.getConnection(params.browser);
    const { node, html } = await conn.getDom(
      params.selector,
      params.depth ?? 5,
      params.includeText ?? true,
    );

    if (!node && !html) {
      return { success: false, error: `未找到元素: ${params.selector}` };
    }

    return { success: true, node: node as DomResult['node'], html };
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }
}
