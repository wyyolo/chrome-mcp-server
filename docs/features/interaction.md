# 交互工具 (click / type)

## 一、需求描述

### 1.1 功能概述

在浏览器页面上执行点击和文本输入操作。

### 1.2 用户故事

- 作为开发者，希望让 AI 帮我点击页面上的按钮
- 作为开发者，希望让 AI 帮我在表单中填入测试数据
- 作为开发者，希望在 AI 排查问题时能模拟用户操作

### 1.3 功能需求

| 编号 | 需求 | 优先级 |
|------|------|--------|
| F1 | 点击指定 CSS 选择器的元素 | P0 |
| F2 | 点击前等待元素出现（可配置超时） | P0 |
| F3 | 点击前自动滚动到元素位置 | P1 |
| F4 | 在 input/textarea 中输入文本 | P0 |
| F5 | 输入前可选清空已有内容 | P1 |
| F6 | 支持 contentEditable 元素 | P2 |

## 二、技术设计

### 2.1 click 实现

不使用 CDP Input.dispatchMouseEvent（需要计算坐标），而使用 JS 直接触发 click 事件：

```
1. waitForSelector(selector, timeout, 'visible')
   │  轮询等待元素出现在 DOM 中且可见
   │
2. Runtime.evaluate:
   ├── el.scrollIntoView({ block: 'center' })  ← 滚到可见区域
   ├── el.click()                               ← 触发点击
   └── 返回操作描述
```

### 2.2 type 实现

```
1. waitForSelector(selector, timeout, 'visible')
2. Runtime.evaluate:
   ├── el.focus()
   ├── 如果 clear=true → el.value = ''
   ├── 设置值（el.value 或 el.textContent）
   └── dispatchEvent(input/change)  ← 触发 React/Vue 的响应事件
```

### 2.3 为什么用 JS 模拟而不是 CDP？

- CDP 的 Input.domain 需要计算点击坐标，不同页面差异大
- JS 的 `el.click()` 和 `dispatchEvent` 更可靠，能正确触发现代框架的事件监听
- `scrollIntoView` 确保元素在可视区域内，避免点击被遮挡

## 三、测试方案

| 编号 | 测试场景 | 预期结果 |
|------|---------|---------|
| T1 | 点击存在的按钮 | success=true, 返回描述 |
| T2 | 点击不存在的选择器 | success=false |
| T3 | 点击后等待页面变化 | 页面按预期响应 |
| T4 | 在 input 中输入文本 | 文本被填入 |
| T5 | clear=true 后输入 | 旧内容被清空 |
| T6 | contentEditable 元素输入 | 内容被填入 |
