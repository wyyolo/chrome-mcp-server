# 导航与页面控制工具 (navigate / reload / scroll / get_page_info / wait_for_selector)

## 一、需求描述

### 1.1 功能概述

控制浏览器导航、刷新、滚动、获取页面信息以及等待元素出现。

### 1.2 用户故事

- 作为开发者，希望让 AI 帮我打开一个网页
- 作为开发者，希望刷新页面后查看是否恢复正常
- 作为开发者，希望滚动到页面特定位置查看内容
- 作为开发者，希望等待动态加载的元素出现后再操作
- 作为开发者，希望知道当前页面的 URL 和标题

### 1.3 功能需求

| 编号 | 需求 | 工具 | 优先级 |
|------|------|------|--------|
| F1 | 导航到指定 URL | navigate | P0 |
| F2 | 等待页面完全加载 | navigate | P0 |
| F3 | 刷新当前页面 | reload | P0 |
| F4 | 获取页面 URL/标题/视口 | get_page_info | P0 |
| F5 | 滚动到指定位置 | scroll | P1 |
| F6 | 等待元素出现/可见/隐藏 | wait_for_selector | P1 |

## 二、技术设计

### 2.1 navigate 实现

```
Runtime.evaluate → 确认当前页面（可选）
  │
  ▼
Page.navigate({ url })
  │
  ▼
Page.loadEventFired  ← 等待 load 事件
  │
  ▼
Runtime.evaluate → 读取 document.location.href + document.title
```

### 2.2 reload 实现

```
Page.reload()
  │
  ▼
Page.loadEventFired
  │
  ▼
返回页面信息
```

### 2.3 scroll 实现

```
Runtime.evaluate("window.scrollTo(x, y)")  // 简单直接
```

### 2.4 wait_for_selector 实现

```
循环轮询（200ms 间隔）：
  Runtime.evaluate → 查询选择器
  ├── 元素存在 + 状态匹配 → 返回 true
  └── 超时 → 抛出错误
```

### 2.5 get_page_info 实现

```
Runtime.evaluate → document.location.href, document.title, window.innerWidth/Height
```

## 三、测试方案

| 编号 | 测试场景 | 预期结果 |
|------|---------|---------|
| T1 | navigate("https://example.com") | 返回 URL 和标题 |
| T2 | navigate 无效 URL | success=false |
| T3 | reload 页面 | 页面刷新成功 |
| T4 | get_page_info | 返回当前页信息 |
| T5 | scroll(0, 500) | 页面下滚 |
| T6 | wait_for_selector("#id") | 元素出现后返回 true |
| T7 | wait_for_selector 超时 | success=false, 有错误 |
