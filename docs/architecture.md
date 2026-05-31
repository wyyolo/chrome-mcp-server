# 技术架构与原理

## 一、整体架构

```
┌──────────────────────────────────────────────────────────────┐
│                        Claude Code                           │
│  (AI 助手，通过 stdio 协议与 MCP Server 通信)                 │
└──────────────────────────┬───────────────────────────────────┘
                           │ stdio (JSON-RPC)
                           ▼
┌──────────────────────────────────────────────────────────────┐
│                    Chrome MCP Server                          │
│                                                              │
│  ┌─────────────┐  ┌──────────────┐  ┌────────────────────┐  │
│  │  MCP 协议层  │  │   工具路由    │  │   浏览器连接池      │  │
│  │  (Server)   │──│ (executeTool)│──│  (BrowserPool)     │  │
│  └─────────────┘  └──────────────┘  └────────┬───────────┘  │
│                                              │               │
│                        ┌─────────────────────┤               │
│                        │                     │               │
│                   ┌────▼──────┐      ┌──────▼──────┐        │
│                   │  Chrome   │      │    Edge     │        │
│                   │ 连接(9222)│      │  连接(9223) │        │
│                   └────┬──────┘      └──────┬──────┘        │
└────────────────────────┼────────────────────┼────────────────┘
                         │ WebSocket (CDP)    │ WebSocket (CDP)
                         ▼                    ▼
          ┌──────────────────────┐  ┌──────────────────────┐
          │    Chrome 浏览器      │  │    Edge 浏览器        │
          │  ┌────────────────┐  │  │  ┌────────────────┐  │
          │  │ 你的网页(3000)  │  │  │  │ 你的网页(3000)  │  │
          │  └────────────────┘  │  │  └────────────────┘  │
          └──────────────────────┘  └──────────────────────┘
```

## 二、核心技术原理

### 2.1 MCP 协议 (Model Context Protocol)

MCP 是 Anthropic 发布的标准协议，用于 AI 助手与外部工具之间的通信。它定义了：

- **Transport 层**：通信方式，本项目使用 stdio（标准输入输出）
- **Tool 定义**：每个工具声明 name、description、inputSchema
- **Tool 调用**：JSON-RPC 请求/响应模式

Claude Code 作为 MCP Client，MCP Server 作为服务端。Claude Code 启动时会启动 MCP Server 子进程，通过 stdin/stdout 进行 JSON-RPC 通信。

**通信流程：**

```
Claude Code                          MCP Server
    │                                    │
    │── ListToolsRequest ───────────────▶│  返回所有工具定义
    │◀─ { tools: [...] } ───────────────│
    │                                    │
    │── CallToolRequest ────────────────▶│  调用 get_console_logs
    │   { name: "get_console_logs",      │
    │     arguments: { level: "error" }}  │
    │◀─ { content: [{ type: "text",     ││  返回 JSON 结果
    │       text: "{...}" }] } ──────────│
```

### 2.2 CDP 协议 (Chrome DevTools Protocol)

CDP 是 Chromium 浏览器暴露的调试协议，Chrome DevTools 自身就使用这套协议。通过 WebSocket 连接，可以远程操控浏览器的几乎所有功能。

**连接步骤：**

1. **启动浏览器时开启调试端口**
   ```bash
   chrome --remote-debugging-port=9222
   ```
   浏览器会在 `http://localhost:9222` 启动一个 HTTP 服务。

2. **获取可用 Target 列表**
   ```
   GET http://localhost:9222/json
   ```
   返回所有打开的标签页信息，包括页面 URL、标题、WebSocket 连接地址。

3. **通过 WebSocket 连接到 Target**
   ```
   ws://localhost:9222/devtools/page/{targetId}
   ```
   使用 `chrome-remote-interface` 库连接，获得 CDP Client。

4. **启用需要的 Domain**
   ```javascript
   await Page.enable();     // 页面操作（导航、截图）
   await Runtime.enable();  // JS 执行
   await Network.enable();  // 网络监听
   ```

**本项目使用的 CDP Domain：**

| Domain | 用途 | 关键方法 |
|--------|------|---------|
| **Page** | 页面控制 | navigate, captureScreenshot, reload |
| **Runtime** | JS 运行时 | evaluate (执行代码) |
| **Network** | 网络监控 | requestWillBeSent, responseReceived 等事件 |

### 2.3 浏览器连接池 (BrowserPool)

`BrowserPool` 是核心连接管理器，负责：

- **懒加载连接**：首次使用时才建立 WebSocket 连接
- **连接复用**：同一浏览器名称只维护一个连接
- **断线重连**：检测到连接断开后自动重新连接
- **多浏览器支持**：通过 `name` 区分不同浏览器实例

```
BrowserPool
  ├── Map<"Chrome", BrowserConnection>
  │     ├── CDP Client → Chrome (9222)
  │     ├── networkRequests: Map<requestId, NetworkEntry>
  │     └── logInterceptorInjected: boolean
  │
  └── Map<"Edge", BrowserConnection>
        ├── CDP Client → Edge (9223)
        ├── networkRequests: Map<requestId, NetworkEntry>
        └── logInterceptorInjected: boolean
```

### 2.4 Console 日志采集机制

由于 CDP 的 Runtime 域不能直接获取历史 console 输出（只能收到事件流），本项目采用 **页面注入拦截** 的方式：

1. 连接建立后，通过 `Runtime.evaluate` 注入拦截脚本
2. 拦截脚本劫持 `console.log/warn/error/debug` 方法
3. 同时监听 `window.onerror` 和 `unhandledrejection`
4. 日志存储在 `window.__cdp_logs__` 数组中
5. 查询时通过 `Runtime.evaluate` 读取该数组

**限制**：
- 只能获取注入后产生的日志
- 页面导航后拦截脚本失效，需重新注入（自动处理）

### 2.5 网络请求监控机制

通过 CDP Network Domain 的事件监听实现：

- `Network.requestWillBeSent` → 记录请求发起
- `Network.responseReceived` → 补充响应状态码、响应头
- `Network.loadingFinished` → 记录请求完成、数据大小
- `Network.loadingFailed` → 标记失败请求

所有请求存储在 `Map<requestId, NetworkEntry>` 中，支持按 URL、类型、状态码过滤。

## 三、数据流详解

### 截图流程

```
Claude Code: "帮我截个图"
  │
  ▼
screenshot({ format: "png" })
  │
  ▼
BrowserPool.getConnection("Chrome")  ──▶ 获取/创建连接
  │
  ▼
BrowserConnection.screenshot()
  │
  ├── Page.captureScreenshot({ format: "png", captureBeyondViewport: true })
  │     │
  │     ▼  Chrome 渲染引擎
  │     │  生成 PNG Base64
  │     ▼
  ├── 返回 { data: "iVBORw0KG...", mimeType: "image/png" }
  │
  ▼
MCP Response: { content: [{ type: "text", text: "{...}" }] }
  │
  ▼
Claude Code 解析图片并显示给用户
```

### 控制台日志查询流程

```
Claude Code: "有没有报错？"
  │
  ▼
get_console_logs({ level: "error", limit: 20 })
  │
  ▼
BrowserPool.getConnection()  ──▶ 确保拦截脚本已注入
  │
  ▼
Runtime.evaluate({
  expression: "window.__cdp_logs__.filter(l => l.level === 'error').slice(-20)"
})
  │
  ▼  Chrome JS 引擎执行并返回序列化结果
  │
  ▼
MCP Response: { entries: [...], count: 3 }
  │
  ▼
Claude Code: "页面有 3 个报错：xxx"
```

## 四、安全考虑

1. **本地通信**：CDP 和 MCP 通信均限制在 localhost，不暴露到网络
2. **无持久化**：截图、日志等数据不落盘，仅在内存中传输
3. **用户可控**：需要用户手动开启浏览器调试端口
4. **工具范围**：仅操作已授权的标签页，不影响浏览器其他功能

## 五、性能考虑

- **连接复用**：同一浏览器只维护一个 WebSocket 连接
- **懒加载**：仅在首次工具调用时才建立连接
- **重连机制**：连接意外断开自动重建，无需重启 MCP Server
- **内存管理**：网络请求记录无上限，建议定期清空（通过 `clear_network_requests` 工具）
