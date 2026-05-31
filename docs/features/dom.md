# DOM 查询工具 (get_dom)

## 一、需求描述

### 1.1 功能概述

获取页面的 DOM 结构树，支持按 CSS 选择器查找特定元素。

### 1.2 用户故事

- 作为开发者，我想查看页面结构来定位元素问题
- 作为开发者，想找到特定错误提示元素的内容
- 作为开发者，想了解组件层级关系

### 1.3 功能需求

| 编号 | 需求 | 优先级 |
|------|------|--------|
| F1 | 获取 body 下的 DOM 结构 | P0 |
| F2 | 按 CSS 选择器查询特定元素 | P0 |
| F3 | 控制层级深度避免数据过大 | P1 |
| F4 | 返回元素关键属性（id/class/href/src 等） | P1 |
| F5 | 可选包含文本内容 | P2 |
| F6 | 返回原始 HTML 片段 | P2 |

## 二、技术设计

### 2.1 接口定义

```typescript
interface DomParams {
  browser?: string;
  selector?: string;    // CSS 选择器
  depth?: number;       // 层级深度，默认 5
  includeText?: boolean; // 是否包含文本
}

interface DomNode {
  tag: string;
  selector: string;
  attributes?: Record<string, string>;
  text?: string;
  children?: DomNode[];
  childCount?: number;
}
```

### 2.2 实现原理

在页面注入 JS 递归序列化函数 `serializeNode()`：

```javascript
function serializeNode(el, maxDepth, includeText) {
  // 1. 提取 tag、选择器
  // 2. 提取关键属性（id, class, href, src, type, name 等）
  // 3. 如果是叶子文本节点，提取 textContent
  // 4. 递归处理子节点（限制 depth）
}
```

通过 `Runtime.evaluate` 执行后返回序列化结果。

### 2.3 性能考虑

- `depth` 参数限制递归深度，防止超大树
- 文本内容截断到 200 字符
- HTML 片段截断到 5000 字符
- 属性值截断到 100-200 字符

## 三、测试方案

| 编号 | 测试场景 | 预期结果 |
|------|---------|---------|
| T1 | 获取 body 下 DOM | 返回节点树 |
| T2 | 按 #id 查询 | 返回指定元素节点 |
| T3 | depth=1 | 只有一层子节点 |
| T4 | 选择器不存在 | success=false, 有 error |
