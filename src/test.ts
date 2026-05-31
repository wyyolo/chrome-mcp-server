/**
 * 集成测试 —— 需要浏览器以调试模式运行
 *
 * 运行前请确保：
 * 1. Chrome 已启动: chrome --remote-debugging-port=9222
 * 2. Chrome 中至少有一个打开的标签页
 *
 * 运行方式：npm test
 */
import { BrowserPool, BrowserConnection } from './browser.js';
import { screenshot } from './tools/screenshot.js';
import { getConsoleLogs, clearConsoleLogs } from './tools/console.js';
import { getNetworkRequests, clearNetworkRequests } from './tools/network.js';
import { navigate, getPageInfo, reload, scroll, waitForSelector } from './tools/navigation.js';
import { click, type } from './tools/interaction.js';
import { getDom } from './tools/dom.js';
import { evaluate } from './tools/evaluate.js';
import type { ServerConfig } from './types.js';

// ========== 配置 ==========

const TEST_CONFIG: ServerConfig = {
  browsers: [
    { name: 'Chrome', type: 'chrome', port: 9222, host: 'localhost', default: true },
  ],
  timeout: 15000,
};

// ========== 测试框架 ==========

let passed = 0;
let failed = 0;
const failures: string[] = [];

async function test(name: string, fn: () => Promise<void>): Promise<void> {
  process.stderr.write(`\n📋 ${name}... `);
  try {
    await fn();
    passed++;
    process.stderr.write('✅ 通过\n');
  } catch (err) {
    failed++;
    const msg = `${name}: ${(err as Error).message}`;
    failures.push(msg);
    process.stderr.write(`❌ 失败\n    ${msg}\n`);
  }
}

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

// ========== 测试用例 ==========

async function runTests(): Promise<void> {
  console.log('╔══════════════════════════════════════╗');
  console.log('║   Chrome MCP Server - 集成测试      ║');
  console.log('╚══════════════════════════════════════╝');

  // 创建连接池
  const pool = new BrowserPool(TEST_CONFIG);

  // ========== 1. 连接测试 ==========
  await test('浏览器连接', async () => {
    const conn = await pool.getConnection('Chrome');
    const client = conn.getClient();
    assert(client !== null, 'CDP Client 不应为 null');
  });

  // ========== 2. 页面信息测试 ==========
  await test('获取页面信息 (get_page_info)', async () => {
    const result = await getPageInfo(pool, {});
    assert(result.success, `getPageInfo 应成功: ${result.error}`);
    assert(typeof result.info?.url === 'string', '应返回 URL');
    assert(typeof result.info?.title === 'string', '应返回 title');
    console.log(`    URL: ${result.info?.url}`);
    console.log(`    Title: ${result.info?.title}`);
  });

  // ========== 3. 截图测试 ==========
  await test('截图 PNG 格式', async () => {
    const result = await screenshot(pool, { format: 'png' });
    assert(result.success, `截图应成功: ${result.error}`);
    assert(result.data !== undefined, '应有图片数据');
    assert(result.data!.length > 100, 'PNG 数据应足够大');
    assert(result.data!.startsWith('iVBORw0KG'), 'PNG 应以正确头开始');
    console.log(`    图片大小: ${(result.data!.length / 1024).toFixed(1)} KB`);
  });

  await test('截图 JPEG 格式', async () => {
    const result = await screenshot(pool, { format: 'jpeg', quality: 50 });
    assert(result.success, `JPEG 截图应成功: ${result.error}`);
    assert(result.mimeType === 'image/jpeg', 'MIME 应为 image/jpeg');
  });

  // ========== 4. 控制台日志测试 ==========
  await test('控制台日志拦截', async () => {
    // 先在页面中产生一些日志
    const conn = await pool.getConnection('Chrome');
    await conn.evaluate('console.log("TEST_LOG_1"); console.error("TEST_ERROR_1"); console.warn("TEST_WARN_1");');

    // 等待一下确保日志被记录
    await new Promise(r => setTimeout(r, 100));

    const result = await getConsoleLogs(pool, {});
    assert(result.success, `获取日志应成功: ${result.error}`);
    assert(result.entries !== undefined && result.entries.length > 0, '应有日志条目');
    console.log(`    日志条数: ${result.count}`);
  });

  await test('控制台日志按级别过滤 (error)', async () => {
    const result = await getConsoleLogs(pool, { level: 'error' });
    assert(result.success, '过滤应成功');
    if (result.entries && result.entries.length > 0) {
      result.entries.forEach(e => assert(e.level === 'error', `所有条目应为 error，实际: ${e.level}`));
    }
  });

  await test('清空控制台日志', async () => {
    await clearConsoleLogs(pool, {});
    const result = await getConsoleLogs(pool, {});
    assert(result.count === 0, `清空后应无日志，实际: ${result.count}`);
  });

  // ========== 5. 导航测试 ==========
  // 注意：导航会使得之前的拦截器失效，需要重新注入
  await test('导航到 URL (navigate)', async () => {
    const result = await navigate(pool, { url: 'https://example.com', waitUntil: 'load' });
    assert(result.success, `导航应成功: ${result.error}`);
    console.log(`    导航到: ${result.url}`);
    console.log(`    标题: ${result.title}`);
  });

  // ========== 6. DOM 测试 ==========
  await test('获取 DOM 结构', async () => {
    const result = await getDom(pool, { depth: 3 });
    assert(result.success, `获取 DOM 应成功: ${result.error}`);
    assert(result.node !== null, '应有 DOM 树');
    const node = result.node as { tag: string; children?: unknown[] };
    console.log(`    根节点: <${node.tag}>`);
    if (node.children) console.log(`    子节点数: ${node.children.length}`);
  });

  await test('按选择器查 DOM', async () => {
    const result = await getDom(pool, { selector: 'h1', depth: 1 });
    assert(result.success, `选择器查询应成功: ${result.error}`);
    const node = result.node as { tag: string; text?: string } | null;
    if (node) {
      assert(node.tag === 'h1', `应为 h1 标签，实际: ${node.tag}`);
      console.log(`    找到 <h1>: ${node.text || '(无文本)'}`);
    }
  });

  // ========== 7. JS 执行测试 ==========
  await test('执行 JavaScript (evaluate)', async () => {
    const result = await evaluate(pool, { expression: '1 + 1' });
    assert(result.success, `evaluate 应成功: ${result.error}`);
    assert(result.display === '2', `1+1 应为 2，实际: ${result.display}`);
  });

  await test('执行 JS 获取 DOM 信息', async () => {
    const result = await evaluate(pool, { expression: 'document.querySelectorAll("p").length' });
    assert(result.success, `evaluate 应成功: ${result.error}`);
    console.log(`    页面有 ${result.display} 个 <p> 标签`);
  });

  await test('evaluate 返回 Promise', async () => {
    const result = await evaluate(pool, { expression: 'Promise.resolve(42)' });
    assert(result.success, 'Promise evaluate 应成功');
    assert(result.display === '42', `应为 42，实际: ${result.display}`);
  });

  // ========== 8. 网络请求测试 ==========
  await test('网络请求监听', async () => {
    // 先导航到一个会发请求的页面
    await navigate(pool, { url: 'https://example.com' });
    await new Promise(r => setTimeout(r, 500));

    const result = await getNetworkRequests(pool, {});
    assert(result.success, `获取网络请求应成功: ${result.error}`);
    console.log(`    捕获请求数: ${result.count}`);
  });

  await test('清空网络请求', async () => {
    await clearNetworkRequests(pool, {});
    const result = await getNetworkRequests(pool, {});
    assert(result.count === 0, '清空后应无请求');
  });

  // ========== 9. 交互测试 ==========
  await test('页面滚动 (scroll)', async () => {
    await navigate(pool, { url: 'https://example.com' });
    const result = await scroll(pool, { y: 100 });
    assert(result.success, `滚动应成功: ${result.error}`);
  });

  // ========== 10. 等待元素测试 ==========
  await test('等待元素出现', async () => {
    await navigate(pool, { url: 'https://example.com' });
    const result = await waitForSelector(pool, { selector: 'h1', timeout: 5000, state: 'visible' });
    assert(result.success && result.found === true, `应能找到 h1: ${result.error}`);
  });

  await test('等待不存在的元素超时', async () => {
    const result = await waitForSelector(pool, { selector: '#__non_existent_xyz__', timeout: 2000, state: 'visible' });
    assert(result.success === false, '应超时失败');
  });

  // ========== 断开连接 ==========
  await pool.disconnectAll();
}

// ========== 运行 ==========

runTests()
  .then(() => {
    console.log('\n═══════════════════════════════════');
    console.log(`  总计: ${passed + failed} | ✅ 通过: ${passed} | ❌ 失败: ${failed}`);
    if (failures.length > 0) {
      console.log('\n失败详情:');
      failures.forEach(f => console.log(`  ❌ ${f}`));
    }
    console.log('═══════════════════════════════════\n');
    process.exit(failed > 0 ? 1 : 0);
  })
  .catch((err) => {
    console.error(`\n测试运行失败: ${err.message}`);
    process.exit(1);
  });
