#!/bin/bash
# ============================================
#  Chrome 调试模式启动脚本
#  用于 Claude Code MCP Server 连接
#  与日常 Chrome 独立运行，互不影响
#
#  用法: ./scripts/chrome-debug.sh
#  或复制到: ~/bin/chrome-debug
# ============================================

CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
DATA_DIR="$HOME/Library/Application Support/Google/ChromeDebug"
DEBUG_PORT="${CHROME_DEBUG_PORT:-9222}"

if [ ! -f "$CHROME" ]; then
    echo "❌ 未找到 Chrome，请确认安装路径: $CHROME"
    exit 1
fi

mkdir -p "$DATA_DIR"

"$CHROME" \
    --remote-debugging-port="$DEBUG_PORT" \
    --user-data-dir="$DATA_DIR" \
    > /dev/null 2>&1 &

sleep 1

if curl -s http://localhost:$DEBUG_PORT/json > /dev/null 2>&1; then
    echo "✅ Chrome 调试模式已启动"
    echo "   调试端口: $DEBUG_PORT"
    echo "   数据目录: $DATA_DIR"
    echo "   验证: curl http://localhost:$DEBUG_PORT/json"
else
    echo "❌ 启动失败，请检查端口 $DEBUG_PORT 是否被占用"
fi
