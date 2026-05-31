# 安装与部署指南

## 一、环境要求

| 项目 | 最低版本 | 推荐版本 |
|------|---------|---------|
| Node.js | 18.0.0 | 22.x |
| npm | 8.0.0 | 10.x |
| Chrome | 80+ | 最新稳定版 |
| Edge (可选) | 80+ | 最新稳定版 |

## 二、安装步骤

### 2.1 克隆 & 安装依赖

```bash
cd /Users/wyyolo/Documents/chrome-mcp-server
npm install
```

### 2.2 编译

```bash
npm run build
```

### 2.3 验证编译

```bash
ls dist/index.js  # 应存在

# 验证 MCP Server 能启动（会一直等待 stdio 输入，Ctrl+C 退出）
node dist/index.js &
sleep 1
# 应看到: [chrome-mcp] MCP Server 已就绪，等待 Claude Code 连接...
kill %1 2>/dev/null
```

## 三、浏览器配置：双 Chrome 共存方案

### 3.1 为什么需要双 Chrome？

macOS 上 Chrome 有一个安全限制：**远程调试必须在非默认用户数据目录下运行**。

这意味着直接用 `open -a "Google Chrome" --args --remote-debugging-port=9222` **不会生效**。

解决方案：使用独立的用户数据目录，启动一个专用于调试的 Chrome 实例。两个 Chrome 同时运行，互不干扰。

```
日常 Chrome（默认用户目录）    调试 Chrome（独立用户目录）
     │                              │
     │  无调试端口                   │  --remote-debugging-port=9222
     │  日常上网                     │  AI 开发专用
     │  书签/插件/密码               │  可登录同一账号同步
```

### 3.2 创建一键启动脚本

创建 `~/bin/chrome-debug`：

```bash
cat > ~/bin/chrome-debug << 'SCRIPT'
#!/bin/bash
# ============================================
#  Chrome 调试模式启动脚本
#  用于 Claude Code MCP Server 连接
#  与日常 Chrome 独立运行，互不影响
# ============================================

CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
DATA_DIR="$HOME/Library/Application Support/Google/ChromeDebug"
DEBUG_PORT=9222

# 检查 Chrome 是否已安装
if [ ! -f "$CHROME" ]; then
    echo "❌ 未找到 Chrome，请确认安装路径: $CHROME"
    exit 1
fi

# 首次运行自动创建数据目录
mkdir -p "$DATA_DIR"

# 启动调试 Chrome
"$CHROME" \
    --remote-debugging-port="$DEBUG_PORT" \
    --user-data-dir="$DATA_DIR" \
    > /dev/null 2>&1 &

sleep 1

# 验证是否启动成功
if curl -s http://localhost:$DEBUG_PORT/json > /dev/null 2>&1; then
    echo "✅ Chrome 调试模式已启动"
    echo "   调试端口: $DEBUG_PORT"
    echo "   数据目录: $DATA_DIR"
    echo ""
    echo "   💡 提示：在调试 Chrome 中登录 Google 账号即可同步书签和插件"
    echo "   验证: curl http://localhost:$DEBUG_PORT/json"
else
    echo "❌ 启动失败"
    echo "   可能原因："
    echo "   1. 端口 $DEBUG_PORT 被占用 → lsof -i :$DEBUG_PORT"
    echo "   2. 日常 Chrome 正在运行冲突 → 无需担心，脚本已兼容"
fi
SCRIPT

chmod +x ~/bin/chrome-debug
```

### 3.3 Edge 调试（可选）

```bash
cat > ~/bin/edge-debug << 'SCRIPT'
#!/bin/bash
EDGE="/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"
DATA_DIR="$HOME/Library/Application Support/Microsoft/EdgeDebug"
DEBUG_PORT=9223

if [ ! -f "$EDGE" ]; then
    echo "❌ 未找到 Edge"
    exit 1
fi

mkdir -p "$DATA_DIR"

"$EDGE" \
    --remote-debugging-port="$DEBUG_PORT" \
    --user-data-dir="$DATA_DIR" \
    > /dev/null 2>&1 &

sleep 1

if curl -s http://localhost:$DEBUG_PORT/json > /dev/null 2>&1; then
    echo "✅ Edge 调试模式已启动 (端口 $DEBUG_PORT)"
else
    echo "❌ Edge 启动失败"
fi
SCRIPT

chmod +x ~/bin/edge-debug
```

### 3.4 首次使用

```bash
# 1. 启动调试 Chrome
chrome-debug

# 2. 首次打开的 Chrome 是全新的，登录你的 Google 账号
#    书签、插件会自动同步

# 3. 以后每次开发只需执行 chrome-debug 即可
#    数据永久保留，不会丢失
```

---

## 四、配置 Claude Code

### 4.1 项目级配置（推荐）

在项目 `.claude/settings.json` 中：

```json
{
  "mcpServers": {
    "chrome": {
      "command": "node",
      "args": ["/Users/wyyolo/Documents/chrome-mcp-server/dist/index.js"],
      "env": {
        "CHROME_DEBUG_PORT": "9222",
        "EDGE_DEBUG_PORT": "9223"
      }
    }
  }
}
```

### 4.2 全局配置

在 `~/.claude/settings.json` 中配置同上，所有项目生效。

### 4.3 环境变量

| 变量 | 默认值 | 说明 |
|------|--------|------|
| `CHROME_DEBUG_PORT` | `9222` | Chrome 调试端口 |
| `EDGE_DEBUG_PORT` | `9223` | Edge 调试端口 |
| `BROWSER_TIMEOUT` | `10000` | 操作超时(ms) |

---

## 五、完整启动流程

```bash
# 第一步：启动调试 Chrome（每天一次即可，浏览器可以一直开着）
chrome-debug

# 第二步：在调试 Chrome 中打开你的项目页面
# 例如 http://localhost:3000

# 第三步：启动 Claude Code
cd ~/your-project
claude

# 第四步：直接对 AI 说话
# "帮我看看当前页面有没有报错"
```

---

## 六、验证 MCP 连接

Claude Code 启动后输入：

```
你有浏览器相关的工具吗？
```

如果看到工具列表，说明配置成功。

---

## 七、故障排除

| 现象 | 原因 | 解决 |
|------|------|------|
| Claude Code 里看不到工具 | settings.json 路径错误 | 确保 `args` 里是**绝对路径** |
| "无法连接到浏览器调试端口" | 调试 Chrome 未启动 | `chrome-debug` |
| "DevTools requires non-default data directory" | 忘了 `--user-data-dir` | 使用 `chrome-debug` 脚本 |
| "没有打开的标签页" | Chrome 没打开网页 | 打开任意网址即可 |
| 截图黑色/空白 | GPU 问题 | 启动时加 `--disable-gpu` |
| curl 9222 无返回 | 端口被占用或未启动 | `lsof -i :9222` 排查 |
