# 控制台日志工具 (get_console_logs)

## 一、需求描述

### 1.1 功能概述

获取浏览器控制台中产生的日志（console.log/warn/error 等），支持按级别过滤。

### 1.2 用户故事

- 作为开发者，我排查 Bug 时希望看到页面产生了哪些 JS 报错
- 作为开发者，我希望只看 error 级别的日志，快速定位问题
- 作为开发者，我希望获取日志后能清空缓冲区，避免重复分析

### 1.3 功能需求

| 编号 | 需求 | 优先级 |
|------|------|--------|
| F1 | 获取页面控制台日志 | P0 |
| F2 | 按级别过滤（info/warning/error） | P0 |
| F3 | 限制返回条数 | P1 |
| F4 | 读取后清空日志 | P1 |
| F5 | 同时捕获 console 日志和未处理异常 | P2 |

## 二、技术设计

### 2.1 接口定义

```typescript
interface ConsoleParams {
  browser?: string;
  level?: 'info' | 'warning' | 'error';
  limit?: number;   // 默认 50
  clear?: boolean;  // 读取后清空
}

interface ConsoleEntry {
  level: string;
  text: string;
  timestamp: number;
  url?: string;
  lineNumber?: number;
  args?: string[];
}

interface ConsoleResult {
  success: boolean;
  entries?: ConsoleEntry[];
  count?: number;
  error?: string;
}
```

### 2.2 实现原理 —— 页面注入拦截

CDP 的 Runtime/Log 域不能获取历史 console 输出，因此采用页面注入方案：

```
连接建立
  │
  ▼
Runtime.evaluate(LOG_INTERCEPTOR)
  │  注入拦截脚本:
  │  - 劫持 console.log / warn / error / info / debug
  │  - 监听 window.onerror
  │  - 监听 unhandledrejection
  │
  ▼
用户操作页面，产生日志 → 自动记录到 window.__cdp_logs__
  │
  ▼
查询时: Runtime.evaluate("window.__cdp_logs__.filter(...)")
  │
  ▼
返回日志列表
```

### 2.3 注入脚本设计

```javascript
const LOG_INTERCEPTOR = `
(() => {
  if (window.__cdp_log_collector__) return;
  window.__cdp_log_collector__ = true;
  window.__cdp_logs__ = [];
  const levels = ['log','info','warn','error','debug'];
  levels.forEach(level => {
    const orig = console[level];
    console[level] = function(...args) {
      window.__cdp_logs__.push({
        level: level === 'log' ? 'info' : level,
        text: args.map(a => {
          if (a instanceof Error) return a.stack || a.message;
          return typeof a === 'object' ? JSON.stringify(a) : String(a);
        }).join(' '),
        timestamp: Date.now()
      });
      orig.apply(console, args);
    };
  });
  // 捕获未处理异常
  window.addEventListener('error', e => { /* ... */ });
  window.addEventListener('unhandledrejection', e => { /* ... */ });
})();
```

### 2.4 技术限制

- **只能获取注入后的日志**：注入前的历史日志不可见
- **页面导航后需重新注入**：通过 `logInterceptorInjected` 标志自动处理
- **跨域 iframe 日志不可见**：只能获取主页面上下文中的日志
- **日志参数序列化**：对象类型参数会被 JSON.stringify，可能丢失细节

## 三、测试方案

### 3.1 测试用例

| 编号 | 测试场景 | 预期结果 | 验证方法 |
|------|---------|---------|---------|
| T1 | 打开有 console.log 的页面 | 返回日志列表 | entries 非空 |
| T2 | 按 error 级别过滤 | 只返回 error 级别 | entries 中所有 level 为 error |
| T3 | 限制返回条数 limit=5 | 最多返回 5 条 | entries.length ≤ 5 |
| T4 | clear=true 后再次查询 | 日志已清空 | entries 为空 |
| T5 | 页面抛出 unhandled error | 日志中包含该错误 | entries 中有 error 级别记录 |

### 3.2 手动测试

```bash
# 在 Chrome 中打开一个有 console 输出的页面
# 例如打开浏览器 DevTools(F12) → Console → 执行:
# console.log('test1'); console.error('test error');

# 然后在 Claude Code 中:
# "请查看当前页面的错误日志"
```

### 3.3 验证拦截是否生效

在浏览器 Console 中执行：
```javascript
// 检查是否存在拦截标志
console.log(window.__cdp_log_collector__);  // 应为 true
console.log(window.__cdp_logs__.length);     // 应 > 0
```
