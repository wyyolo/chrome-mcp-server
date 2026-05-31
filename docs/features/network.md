# 网络请求监控工具 (get_network_requests)

## 一、需求描述

### 1.1 功能概述

获取浏览器页面发起的网络请求列表，包括 XHR、Fetch、JS、CSS、图片等资源请求。

### 1.2 用户故事

- 作为开发者，排查 Bug 时希望看到有哪些 API 请求失败了（4xx/5xx）
- 作为开发者，希望查看特定 API 的请求详情（URL、状态码、响应头）
- 作为开发者，希望过滤出特定类型的请求（如只看 XHR/Fetch）

### 1.3 功能需求

| 编号 | 需求 | 优先级 |
|------|------|--------|
| F1 | 获取所有网络请求列表 | P0 |
| F2 | 按 URL 过滤（部分匹配） | P0 |
| F3 | 按资源类型过滤（XHR/Fetch/JS/CSS 等） | P1 |
| F4 | 按 HTTP 状态码过滤 | P1 |
| F5 | 只看失败的请求（4xx/5xx/网络错误） | P0 |
| F6 | 返回请求详情（方法、状态码、耗时、请求/响应头） | P0 |

## 二、技术设计

### 2.1 接口定义

```typescript
interface NetworkParams {
  browser?: string;
  urlFilter?: string;        // URL 部分匹配
  resourceType?: string;     // XHR | Fetch | JS | CSS | Img | ...
  statusCode?: number;       // HTTP 状态码
  onlyErrors?: boolean;      // 只看失败请求
  limit?: number;            // 返回条数，默认 50
}

interface NetworkEntry {
  requestId: string;
  url: string;
  method: string;
  status?: number;
  statusText?: string;
  type: string;
  mimeType?: string;
  duration?: number;
  requestHeaders?: Record<string, string>;
  responseHeaders?: Record<string, string>;
  encodedDataLength?: number;
  failed?: boolean;
  errorText?: string;
}
```

### 2.2 实现原理 —— CDP 事件监听

通过 CDP Network Domain 的事件流实现完整请求监控：

```
Network.requestWillBeSent
  │  记录: requestId, url, method, type, requestHeaders
  │  存入 Map 中
  ▼
Network.responseReceived
  │  补充: status, statusText, mimeType, responseHeaders
  │  更新 Map 中对应该 requestId 的条目
  ▼
Network.loadingFinished  →  补充: encodedDataLength, duration
Network.loadingFailed   →  标记: failed = true, errorText
```

### 2.3 实现细节

1. **建立连接时启用 Network Domain**：
   ```typescript
   await Network.enable();
   ```

2. **监听四个关键事件**：
   - `requestWillBeSent`：请求发送
   - `responseReceived`：收到响应
   - `loadingFinished`：加载完成
   - `loadingFailed`：加载失败

3. **内存存储**：
   - `Map<requestId, NetworkEntry>` 结构
   - 查询时过滤 + 切片返回
   - 支持 `clear_network_requests` 手动清空

### 2.4 限制

- 只能获取连接后的请求，历史请求不可见
- 请求在内存中累积不自动清理，建议定期调用 clear 工具
- WebSocket 请求会被标记为 type='WebSocket'

## 三、测试方案

| 编号 | 测试场景 | 预期结果 | 验证方法 |
|------|---------|---------|---------|
| T1 | 打开有 API 调用的页面 | 返回请求列表 | requests 非空 |
| T2 | 按 urlFilter 过滤 | 只返回匹配 URL | 所有请求 URL 包含过滤词 |
| T3 | onlyErrors=true | 只返回失败请求 | 所有请求 status≥400 或 failed=true |
| T4 | resourceType='XHR' | 只返回 XHR 请求 | 所有请求 type 为 XHR |
| T5 | 查询后清空 | 列表为空 | requests 为 [] |
| T6 | 查看请求详情 | 包含完整字段 | 包含 method, status, headers |

### 手动测试

```bash
# 1. 启动 Chrome，打开一个有 API 调用的页面
# 2. 让 AI 查询: "请查看当前页面有哪些网络请求失败了"
```
