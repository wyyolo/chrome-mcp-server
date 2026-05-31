#!/usr/bin/env node
/**
 * Chrome MCP Server —— 连接 Claude Code 与 Chrome/Edge 浏览器
 *
 * 技术栈：
 * - @modelcontextprotocol/sdk: MCP 协议实现，使用 stdio transport 与 Claude Code 通信
 * - chrome-remote-interface: CDP 协议的 Node.js 封装，通过 WebSocket 控制浏览器
 *
 * 架构：
 * - BrowserPool: 管理多个浏览器的 CDP 连接
 * - 工具层: 每个工具封装一个浏览器操作（截图、控制台、网络等）
 * - MCP Server: 注册工具定义，路由请求到对应工具函数
 *
 * 启动方式：
 *   直接运行:     node dist/index.js
 *   配置到 Claude: 见 README.md
 */
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

import { BrowserPool, DEFAULT_CONFIG } from './browser.js';
import type { ServerConfig } from './types.js';
import { TOOL_DEFINITIONS, executeTool } from './tools/index.js';

// ========== 配置加载 ==========

/**
 * 从环境变量加载浏览器配置
 *
 * 环境变量：
 *   CHROME_DEBUG_PORT: Chrome 调试端口，默认 9222
 *   EDGE_DEBUG_PORT:   Edge 调试端口，默认 9223
 *   BROWSER_TIMEOUT:   操作超时（毫秒），默认 10000
 *
 * 也可以通过命令行参数指定：
 *   node dist/index.js --chrome-port=9222 --edge-port=9223
 */
function loadConfig(): ServerConfig {
  const args = process.argv.slice(2);
  const getArg = (name: string): string | undefined => {
    const arg = args.find(a => a.startsWith(`--${name}=`));
    return arg?.split('=')[1];
  };

  const chromePort = parseInt(getArg('chrome-port') || process.env.CHROME_DEBUG_PORT || '9222', 10);
  const edgePort = parseInt(getArg('edge-port') || process.env.EDGE_DEBUG_PORT || '9223', 10);
  const timeout = parseInt(getArg('timeout') || process.env.BROWSER_TIMEOUT || '10000', 10);

  return {
    browsers: [
      {
        name: 'Chrome',
        type: 'chrome',
        port: chromePort,
        host: 'localhost',
        default: true,
      },
      {
        name: 'Edge',
        type: 'edge',
        port: edgePort,
        host: 'localhost',
      },
    ],
    timeout,
  };
}

// ========== 主入口 ==========

async function main(): Promise<void> {
  const config = loadConfig();

  // 日志输出到 stderr（stdout 用于 MCP 协议通信）
  const log = (msg: string) => process.stderr.write(`[chrome-mcp] ${msg}\n`);

  log('Chrome MCP Server 启动中...');
  log(`配置: Chrome 端口=${config.browsers[0].port}, Edge 端口=${config.browsers[1].port}`);

  // 创建浏览器连接池
  const pool = new BrowserPool(config);

  // 创建 MCP Server
  const server = new Server(
    {
      name: 'chrome-mcp-server',
      version: '1.0.0',
    },
    {
      capabilities: {
        tools: {},
      },
    },
  );

  // ---- 注册工具列表 ----
  server.setRequestHandler(ListToolsRequestSchema, async () => {
    return { tools: TOOL_DEFINITIONS };
  });

  // ---- 注册工具调用 ----
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;

    log(`执行工具: ${name} (参数: ${JSON.stringify(args).substring(0, 200)})`);

    try {
      const result = await executeTool(name, args as Record<string, unknown> || {}, pool);

      // MCP 要求返回 content 数组
      const resultText = JSON.stringify(result, null, 2);

      return {
        content: [
          {
            type: 'text',
            text: resultText,
          },
        ],
      };
    } catch (err) {
      const errorMsg = `工具 ${name} 执行失败: ${(err as Error).message}`;
      log(errorMsg);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ success: false, error: errorMsg }),
          },
        ],
        isError: true,
      };
    }
  });

  // ---- 启动 STDIO Transport ----
  const transport = new StdioServerTransport();
  await server.connect(transport);

  log('MCP Server 已就绪，等待 Claude Code 连接...');

  // ---- 优雅退出 ----
  const cleanup = async () => {
    log('正在断开所有浏览器连接...');
    await pool.disconnectAll();
    await server.close();
    log('已退出');
    process.exit(0);
  };

  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
  process.on('uncaughtException', (err) => {
    log(`未捕获的异常: ${err.message}`);
    cleanup().catch(() => process.exit(1));
  });
  process.on('unhandledRejection', (reason) => {
    log(`未处理的 Promise 拒绝: ${reason}`);
  });
}

main().catch((err) => {
  process.stderr.write(`[chrome-mcp] 启动失败: ${err.message}\n`);
  process.exit(1);
});
