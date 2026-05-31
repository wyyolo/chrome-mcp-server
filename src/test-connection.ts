/**
 * 连接测试 —— 快速验证浏览器 CDP 连接是否正常
 *
 * 运行方式：npm run test:connection
 *
 * 不需要完整的 MCP Server，仅测试浏览器连接和基本操作。
 */
async function main(): Promise<void> {
  const port = parseInt(process.env.CHROME_DEBUG_PORT || '9222', 10);

  console.log(`🔍 测试 Chrome CDP 连接 (端口: ${port})...\n`);

  // Step 1: 测试 HTTP 连接
  console.log('1. 测试 HTTP 连接...');
  try {
    const res = await fetch(`http://localhost:${port}/json`);
    const targets = await res.json();
    console.log(`   ✅ HTTP 连接成功，发现 ${targets.length} 个 Target`);

    const pages = targets.filter((t: { type: string }) => t.type === 'page');
    console.log(`   📄 其中 ${pages.length} 个页面标签:`);
    pages.forEach((p: { title: string; url: string }, i: number) => {
      console.log(`      [${i}] ${p.title} - ${p.url}`);
    });
  } catch (err) {
    console.log(`   ❌ HTTP 连接失败: ${(err as Error).message}`);
    console.log(`   请确认浏览器已启动: chrome --remote-debugging-port=${port}`);
    process.exit(1);
  }

  // Step 2: 测试 CDP WebSocket 连接
  console.log('\n2. 测试 CDP WebSocket 连接...');
  try {
    const CDP = (await import('chrome-remote-interface')).default;
    const client = await CDP({ host: 'localhost', port });

    const { Page, Runtime } = client;

    await Page.enable();
    await Runtime.enable();

    console.log('   ✅ CDP WebSocket 连接成功');

    // Step 3: 获取页面信息
    console.log('\n3. 获取页面信息...');
    const urlResult = await Runtime.evaluate({
      expression: 'document.location.href',
      returnByValue: true,
    });
    const titleResult = await Runtime.evaluate({
      expression: 'document.title',
      returnByValue: true,
    });
    console.log(`   URL:   ${urlResult.result.value}`);
    console.log(`   Title: ${titleResult.result.value}`);

    // Step 4: 测试截图
    console.log('\n4. 测试截图...');
    const screenshot = await Page.captureScreenshot({ format: 'png' });
    console.log(`   ✅ 截图成功 (大小: ${(screenshot.data.length / 1024).toFixed(1)} KB)`);
    console.log(`   Base64 前 30 字符: ${screenshot.data.substring(0, 30)}...`);

    // Step 5: 测试 JS 执行
    console.log('\n5. 测试 JS 执行...');
    const jsResult = await Runtime.evaluate({
      expression: 'document.querySelectorAll("*").length',
      returnByValue: true,
    });
    console.log(`   ✅ 页面有 ${jsResult.result.value} 个 DOM 元素`);

    // Step 6: 测试日志注入
    console.log('\n6. 测试 Console 日志拦截...');
    await Runtime.evaluate({
      expression: `
        if (!window.__cdp_log_collector__) {
          window.__cdp_logs__ = [];
          window.__cdp_log_collector__ = true;
          const orig = console.log;
          console.log = function(...args) {
            window.__cdp_logs__.push({ level: 'info', text: args.join(' '), timestamp: Date.now() });
            orig.apply(console, args);
          };
        }
        console.log('🔥 MCP 连接测试日志');
      `,
    });
    const logsResult = await Runtime.evaluate({
      expression: 'window.__cdp_logs__ || []',
      returnByValue: true,
    });
    console.log(`   ✅ 拦截到 ${(logsResult.result.value as unknown[]).length} 条日志`);

    await client.close();
    console.log('\n═══════════════════════════');
    console.log('🎉 所有连接测试通过！');
    console.log('═══════════════════════════\n');
  } catch (err) {
    console.log(`   ❌ CDP 连接失败: ${(err as Error).message}`);
    process.exit(1);
  }
}

main();
