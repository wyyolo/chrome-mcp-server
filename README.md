# Chrome MCP Server

> 连接 Claude Code 与 Chrome/Edge 浏览器的 MCP Server —— AI 开发与线上排障时，直接在 Claude Code 中操控浏览器。

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18-brightgreen)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-blue)](https://www.typescriptlang.org)

---

## 目录

- [项目简介](#项目简介)
- [项目结构](#项目结构)
- [环境要求](#环境要求)
- [安装与编译](#安装与编译)
- [浏览器配置（双 Chrome 共存方案）](#浏览器配置双-chrome-共存方案)
- [Claude Code 配置](#claude-code-配置)
- [验证与使用](#验证与使用)
- [可用工具列表](#可用工具列表)
- [技术架构](#技术架构)
- [常见问题](#常见问题)
- [许可](#许可)

---

## 项目简介

### 它能干什么？

在 Claude Code 中开发前端项目或排查线上 Bug 时，直接让 AI 助手：

| 能力 | 说明 |
|------|------|
| 📸 **页面截图** | 对当前页面截图，AI 能看到你看到的画面 |
| 📋 **读取控制台日志** | 获取 console.log / warn / error，发现 JS 报错 |
| 🌐 **监控网络请求** | 查看 API 调用是否成功、状态码、响应头、耗时 |
| 🔍 **查看 DOM 结构** | 获取页面元素树，定位布局和组件问题 |
| 🖱️ **操控页面** | 点击按钮、输入文本、滚动页面、导航 URL |
| ⚡ **执行 JavaScript** | 在页面上下文中执行任意代码，读取运行时状态 |

全程不需要离开 Claude Code 终端，不需要手动打开 DevTools。

### 为什么需要这个项目？

日常前端开发或线上 Bug 排查时，通常的流程是：

1. 眼睛看到页面异常
2. 手动打开 DevTools → Console / Network / Elements
3. 在 Claude Code 里向 AI 描述问题
4. AI 给出猜测 → 你去验证 → 回来告诉 AI

有了这个 MCP Server 后，流程变成：

1. Claude Code 直接看截图、看日志、看网络请求
2. Claude Code 直接在页面上执行 JS 验证
3. AI 自主完成"观察 → 分析 → 验证"的闭环

### 支持的浏览器

| 浏览器 | 内核 | 状态 |
|--------|------|------|
| **Google Chrome** | Chromium | ✅ 完全支持 |
| **Microsoft Edge** | Chromium | ✅ 完全支持 |

> 同一套 CDP 协议，其他 Chromium 内核浏览器理论上也可用。

---

## 项目结构

```
chrome-mcp-server/
│
├── README.md                          # 项目总览（本文件）
├── package.json                       # npm 依赖与脚本
├── tsconfig.json                      # TypeScript 编译配置
│
├── docs/                              # 文档
│   ├── architecture.md                # 技术架构与原理详解
│   ├── setup.md                       # 安装部署详细指南
│   └── features/                      # 各功能需求/开发/测试文档
│       ├── screenshot.md              # 页面截图
│       ├── console.md                 # 控制台日志采集
│       ├── network.md                 # 网络请求监控
│       ├── dom.md                     # DOM 结构查询
│       ├── navigation.md              # 导航、刷新、滚动、等待
│       ├── interaction.md             # 点击、输入
│       └── evaluate.md                # JavaScript 执行
│
├── src/                               # 源代码
│   ├── index.ts                       # MCP Server 入口，Stdio Transport
│   ├── browser.ts                     # CDP 连接管理，BrowserPool 连接池
│   ├── types.ts                       # 完整 TypeScript 类型定义
│   ├── cdp.d.ts                       # chrome-remote-interface 类型声明
│   │
│   ├── test.ts                        # 集成测试
│   ├── test-connection.ts             # 连接可用性快速验证
│   │
│   └── tools/                         # MCP 工具实现
│       ├── index.ts                   # 工具注册 & 请求路由
│       ├── screenshot.ts              # 页面截图
│       ├── console.ts                 # 控制台日志
│       ├── network.ts                 # 网络请求监控
│       ├── dom.ts                     # DOM 结构查询
│       ├── navigation.ts             # 导航 / 刷新 / 滚动 / 等待元素
│       ├── interaction.ts            # 点击 / 文本输入
│       └── evaluate.ts               # JavaScript 执行
│
└── dist/                              # 编译产物（npm run build 生成）
    └── ...
```

---

## 环境要求

| 依赖 | 最低版本 | 推荐版本 |
|------|---------|---------|
| **Node.js** | 18.0.0 | 22.x LTS |
| **npm** | 8.0.0 | 10.x |
| **Google Chrome** | 80+ | 最新稳定版 |
| **Microsoft Edge** (可选) | 80+ | 最新稳定版 |
| **操作系统** | macOS 12+ / Windows 10+ / Linux | macOS 15+ |

---

## 安装与编译

```bash
# 1. 进入项目目录
cd /Users/wyyolo/Documents/chrome-mcp-server

# 2. 安装依赖
npm install

# 3. 编译 TypeScript
npm run build

# 4. 验证编译成功
ls dist/index.js   # 应存在此文件

# 5. 快速验证 MCP Server 能否启动
node dist/index.js &
# 看到 "[chrome-mcp] MCP Server 已就绪，等待 Claude Code 连接..." 即成功
# 按 Ctrl+C 退出
```

---

## 浏览器配置（双 Chrome 共存方案）

### 设计原则

macOS 上 Chrome 要求远程调试必须使用**非默认的用户数据目录**（`--user-data-dir`），这是一个安全限制。

我们利用这一点，实现**双 Chrome 共存**：

```
┌─────────────────────────────────────────────────┐
│                macOS 桌面                         │
│                                                  │
│  ┌──────────────────┐  ┌──────────────────────┐  │
│  │   日常 Chrome     │  │   调试 Chrome         │  │
│  │                  │  │                      │  │
│  │  默认用户目录     │  │  独立用户目录         │  │
│  │  正常启动         │  │  --remote-debugging   │  │
│  │  无调试端口       │  │  -port=9222          │  │
│  │                  │  │                      │  │
│  │  日常上网         │  │  AI 开发 & 排障       │  │
│  │  书签/插件/账号   │  │  ← Claude Code 操控   │  │
│  └──────────────────┘  └──────────────────────┘  │
│        独立运行              独立运行             │
│        互不影响              互不影响             │
└─────────────────────────────────────────────────┘
```

### 优势

- **数据永久保留**：书签、插件、登录状态不会丢失
- **可同步 Google 账号**：登录后书签和插件自动同步
- **日常浏览器不受影响**：两个 Chrome 各自独立运行
- **一次配置，长期使用**：数据目录不会因重启而清空

### 一键启动脚本

创建启动脚本 `~/bin/chrome-debug`：

```bash
# 创建脚本
cat > ~/bin/chrome-debug << 'SCRIPT'
#!/bin/bash
# ============================================
#  Chrome 调试模式启动脚本
#  用于 Claude Code MCP Server 连接
# ============================================

CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
DATA_DIR="$HOME/Library/Application Support/Google/ChromeDebug"
DEBUG_PORT=9222

# 检查 Chrome 路径
if [ ! -f "$CHROME" ]; then
    echo "❌ 未找到 Chrome，请确认安装路径: $CHROME"
    exit 1
fi

# 创建数据目录（首次运行）
mkdir -p "$DATA_DIR"

# 启动调试 Chrome（不与已有的日常 Chrome 冲突）
"$CHROME" \
    --remote-debugging-port="$DEBUG_PORT" \
    --user-data-dir="$DATA_DIR" \
    > /dev/null 2>&1 &

sleep 1

# 验证启动
if curl -s http://localhost:$DEBUG_PORT/json > /dev/null 2>&1; then
    echo "✅ Chrome 调试模式已启动"
    echo "   调试端口: $DEBUG_PORT"
    echo "   数据目录: $DATA_DIR"
    echo "   验证命令: curl http://localhost:$DEBUG_PORT/json"
else
    echo "❌ 启动失败，请检查是否有其他程序占用端口 $DEBUG_PORT"
fi
SCRIPT

# 赋予执行权限
chmod +x ~/bin/chrome-debug
```

### 日常使用

```bash
# 每次开发前执行一次即可，Chrome 可以一直开着
chrome-debug
```

启动后在调试 Chrome 中登录 Google 账号，书签和插件会自动同步，之后就跟日常 Chrome 体验一样了。

### Edge 调试启动（可选）

```bash
cat > ~/bin/edge-debug << 'SCRIPT'
#!/bin/bash
EDGE="/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"
DATA_DIR="$HOME/Library/Application Support/Microsoft/EdgeDebug"

if [ ! -f "$EDGE" ]; then
    echo "❌ 未找到 Edge"
    exit 1
fi

mkdir -p "$DATA_DIR"

"$EDGE" \
    --remote-debugging-port=9223 \
    --user-data-dir="$DATA_DIR" \
    > /dev/null 2>&1 &

sleep 1

if curl -s http://localhost:9223/json > /dev/null 2>&1; then
    echo "✅ Edge 调试模式已启动 (端口 9223)"
else
    echo "❌ Edge 启动失败"
fi
SCRIPT

chmod +x ~/bin/edge-debug
```

### 验证浏览器调试端口

```bash
# 验证 Chrome
curl -s http://localhost:9222/json | python3 -m json.tool | head -20

# 验证 Edge
curl -s http://localhost:9223/json | python3 -m json.tool | head -20
```

成功的话会看到当前打开标签页的 JSON 列表。

---

## Claude Code 配置

### 项目级配置（推荐）

在你用 Claude Code 开发的项目根目录下，编辑 `.claude/settings.json`：

```bash
# 例如你的项目在 ~/Documents/my-project
mkdir -p ~/Documents/my-project/.claude
```

写入以下内容：

```json
{
  "mcpServers": {
    "chrome": {
      "command": "node",
      "args": [
        "/Users/wyyolo/Documents/chrome-mcp-server/dist/index.js"
      ],
      "env": {
        "CHROME_DEBUG_PORT": "9222",
        "EDGE_DEBUG_PORT": "9223",
        "BROWSER_TIMEOUT": "10000"
      }
    }
  }
}
```

> ⚠️ `args` 中的路径必须使用**绝对路径**。将 `wyyolo` 替换为你的 macOS 用户名。

### 全局配置（所有项目生效）

编辑 `~/.claude/settings.json`：

```json
{
  "mcpServers": {
    "chrome": {
      "command": "node",
      "args": [
        "/Users/wyyolo/Documents/chrome-mcp-server/dist/index.js"
      ]
    }
  }
}
```

### 环境变量说明

| 变量 | 默认值 | 说明 |
|------|--------|------|
| `CHROME_DEBUG_PORT` | `9222` | Chrome 远程调试端口 |
| `EDGE_DEBUG_PORT` | `9223` | Edge 远程调试端口 |
| `BROWSER_TIMEOUT` | `10000` | 操作超时（毫秒） |

### 配置完成后的完整启动流程

```bash
# 每次开发时：
# 1. 启动调试 Chrome（只需一次，可以一直开着）
chrome-debug

# 2. 打开你要调试的网页（在调试 Chrome 里正常操作）

# 3. 进入项目，启动 Claude Code
cd ~/Documents/my-project
claude
```

---

## 验证与使用

### 验证 MCP Server 已连接

在 Claude Code 中输入：

```
你有浏览器相关的工具吗？
```

如果配置成功，Claude 会列出所有 14 个可用工具。

### 日常使用示例

| 场景 | 对 Claude Code 说的话 |
|------|----------------------|
| 查看页面状态 | "帮我截个图看看当前页面" |
| 排查 JS 报错 | "当前页面控制台有没有报错？" |
| 排查 API 问题 | "页面有没有失败的 API 请求？只看 XHR 类型的" |
| 查看元素 | "查一下 class 为 .error-msg 的元素内容是什么" |
| 交互测试 | "帮我点击登录按钮，然后输入用户名 test" |
| 读取状态 | "执行 document.querySelectorAll('button').length 看有几个按钮" |
| 切换浏览器 | "用 Edge 打开 https://example.com" |

---

## 可用工具列表

### 页面操作

| 工具名 | 功能 | 关键参数 |
|--------|------|----------|
| `screenshot` | 页面截图，返回 Base64 | `format`, `selector`, `fullPage` |
| `navigate` | 导航到指定 URL | `url`, `waitUntil` |
| `reload` | 刷新当前页面 | `browser` |
| `get_page_info` | 获取 URL、标题、视口尺寸 | `browser` |
| `scroll` | 滚动到指定坐标 | `x`, `y` |

### 数据采集

| 工具名 | 功能 | 关键参数 |
|--------|------|----------|
| `get_console_logs` | 获取控制台日志 | `level`, `limit`, `clear` |
| `get_network_requests` | 获取网络请求列表 | `urlFilter`, `resourceType`, `onlyErrors` |
| `get_dom` | 获取 DOM 结构树 | `selector`, `depth`, `includeText` |

### 交互与控制

| 工具名 | 功能 | 关键参数 |
|--------|------|----------|
| `click` | 点击页面元素 | `selector`, `timeout` |
| `type` | 在 input 中输入文本 | `selector`, `text`, `clear` |
| `wait_for_selector` | 等待元素出现 | `selector`, `timeout`, `state` |
| `evaluate` | 执行 JavaScript | `expression` |

### 清理工具

| 工具名 | 功能 |
|--------|------|
| `clear_console_logs` | 清空控制台日志缓冲区 |
| `clear_network_requests` | 清空网络请求记录 |

> 所有工具均支持 `browser` 参数，传入 `"Chrome"` 或 `"Edge"` 来选择操作目标。

---

## 技术架构

### 通信链路

```
Claude Code ──Stdio(JSON-RPC)──▶ MCP Server ──CDP(WebSocket)──▶ Chrome 浏览器
   (AI 助手)                     (Node.js 进程)                 (调试端口 9222)
```

### 核心原理

1. **MCP 协议** (`@modelcontextprotocol/sdk`)：Claude Code 通过 stdio 与 MCP Server 通信，采用 JSON-RPC 格式
2. **CDP 协议** (`chrome-remote-interface`)：MCP Server 通过 WebSocket 连接 Chrome 远程调试端口，控制浏览器
3. **BrowserPool 连接池**：管理多个浏览器连接，支持懒加载、断线重连
4. **页面注入拦截**：Console 日志通过注入 JS 拦截脚本采集，Network 通过 CDP 事件流采集

### 技术栈

| 层次 | 技术 | 说明 |
|------|------|------|
| 运行时 | Node.js ≥ 18 | JavaScript 运行时 |
| 语言 | TypeScript 5.8 | 类型安全 |
| MCP SDK | @modelcontextprotocol/sdk 1.x | MCP 协议实现 |
| CDP 库 | chrome-remote-interface 0.33 | 浏览器控制 |
| 传输 | Stdio | 标准输入输出通信 |
| 构建 | tsc | TypeScript 编译器 |

> 更详细的技术原理见 [docs/architecture.md](docs/architecture.md)

---

## 常见问题

### Q1: 提示"无法连接到浏览器调试端口 9222"

**原因**：调试 Chrome 没有启动。

**解决**：
```bash
chrome-debug
curl http://localhost:9222/json  # 验证
```

### Q2: 提示"DevTools remote debugging requires a non-default data directory"

**原因**：macOS 上 Chrome 要求调试模式必须指定独立用户数据目录。

**解决**：使用 `chrome-debug` 脚本启动，脚本已自动包含 `--user-data-dir` 参数。

### Q3: 提示"没有打开的标签页"

**原因**：Chrome 启动了但没有打开任何网页。

**解决**：在调试 Chrome 中打开一个标签页，或使用 `navigate` 工具导航。

### Q4: Chrome DevTools 无法同时打开

**原因**：CDP 协议限制，同一个标签页只能被一个客户端连接。MCP Server 连接后，DevTools 无法同时连接同一标签页。

**解决**：
- 打开新标签页使用 DevTools
- 或断开 MCP Server 后再用 DevTools

### Q5: 截图为空白/黑色

**原因**：某些 GPU 加速场景下截图异常。

**解决**：修改 `~/bin/chrome-debug`，添加 `--disable-gpu` 参数。

### Q6: 调试 Chrome 的数据会丢失吗？

**不会**。用户数据存储在 `~/Library/Application Support/Google/ChromeDebug`，是永久目录，重启不会丢失。

### Q7: 日常 Chrome 和调试 Chrome 能同时登录同一个 Google 账号吗？

**可以**。两个 Chrome 使用不同的用户数据目录，各自独立登录，互不影响。

---

## 许可

MIT License

---

## 相关文档

| 文档 | 内容 |
|------|------|
| [docs/architecture.md](docs/architecture.md) | 技术架构、CDP 协议原理、数据流详解 |
| [docs/setup.md](docs/setup.md) | 详细部署指南、Windows/Linux 支持 |
| [docs/features/](docs/features/) | 每个功能的需求、开发、测试文档 |
