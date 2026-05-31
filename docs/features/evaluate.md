# JavaScript 执行工具 (evaluate)

## 一、需求描述

### 1.1 功能概述

在浏览器页面中执行任意 JavaScript 代码并返回结果。

### 1.2 用户故事

- 作为开发者，我想读取页面的运行时状态（如 Vuex/Redux store）
- 作为开发者，我想调用页面暴露的全局 API
- 作为开发者，我想快速验证 DOM 操作或查询

### 1.3 功能需求

| 编号 | 需求 | 优先级 |
|------|------|--------|
| F1 | 执行 JavaScript 表达式 | P0 |
| F2 | 返回执行结果的字符串表示 | P0 |
| F3 | 支持异步 Promise 返回值 | P1 |
| F4 | 对象结果自动 JSON 序列化 | P1 |

## 二、技术设计

### 2.1 接口定义

```typescript
interface EvaluateParams {
  browser?: string;
  expression: string;   // 任意 JS 代码
}

interface EvaluateResult {
  success: boolean;
  result?: unknown;     // 原始结果
  display?: string;     // 字符串表示
  error?: string;
}
```

### 2.2 实现原理

直接使用 CDP `Runtime.evaluate`：

```typescript
const result = await client.Runtime.evaluate({
  expression,             // JS 代码
  returnByValue: true,    // 序列化结果传回
  awaitPromise: true,     // 等待 Promise 完成
});
```

### 2.3 结果处理

- `null` → display: "null"
- `undefined` → display: "undefined"
- `Object` → display: `JSON.stringify(result, null, 2)`（缩进格式化）
- 序列化失败 → display: `String(result)`

### 2.4 安全提醒

该工具功能强大，可以执行任意 JS 代码。在 Claude Code 上下文中：
- AI 只在用户主动要求时使用
- 所有操作仅影响当前页面上下文
- 不会影响浏览器本身或其他标签页

## 三、测试方案

| 编号 | 测试场景 | 预期结果 |
|------|---------|---------|
| T1 | `1 + 1` | result=2 |
| T2 | `document.title` | 返回页面标题 |
| T3 | `JSON.stringify({a:1})` | 返回 `{"a":1}` |
| T4 | `Promise.resolve(42)` | result=42（awaitPromise） |
| T5 | `a.b.c`（引用错误） | success=false |

### 手动测试

```bash
# 在 Claude Code 中:
# "请执行 document.querySelectorAll('button').length 看看页面有几个按钮"
# "请读取 window.__NUXT__?.state 看看页面状态"
```
