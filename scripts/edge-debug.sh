#!/bin/bash
# ============================================
#  Edge 调试模式启动脚本
#  用于 Claude Code MCP Server 连接
#
#  用法: ./scripts/edge-debug.sh
# ============================================

EDGE="/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"
DATA_DIR="$HOME/Library/Application Support/Microsoft/EdgeDebug"
DEBUG_PORT="${EDGE_DEBUG_PORT:-9223}"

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
