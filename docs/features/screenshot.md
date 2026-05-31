# 截图工具 (screenshot)

## 一、需求描述

### 1.1 功能概述

对当前浏览器页面进行截图，返回 Base64 编码的图片数据，供 Claude Code 分析和展示。

### 1.2 用户故事

- 作为开发者，我希望让 AI 看到当前页面的渲染状态，以便排查 UI 问题
- 作为开发者，我希望截取页面上特定元素区域，以便聚焦分析
- 作为开发者，我希望截取完整的长页面（含滚动区域），以便查看全部内容

### 1.3 功能需求

| 编号 | 需求 | 优先级 |
|------|------|--------|
| F1 | 对当前可视区域截图，返回 PNG Base64 | P0 |
| F2 | 支持 JPEG 格式及质量参数 | P1 |
| F3 | 支持全页面截图（包含滚动区域） | P1 |
| F4 | 支持对指定 CSS 选择器的元素区域截图 | P2 |
| F5 | 支持选择操作哪个浏览器（Chrome/Edge） | P0 |

## 二、技术设计

### 2.1 接口定义

```typescript
interface ScreenshotParams {
  browser?: string;    // 浏览器名称
  selector?: string;   // 元素 CSS 选择器
  fullPage?: boolean;  // 是否全页面截图
  quality?: number;    // JPEG 质量 0-100
  format?: 'png' | 'jpeg'; // 图片格式
}

interface ScreenshotResult {
  success: boolean;
  data?: string;       // Base64 编码
  mimeType?: string;   // MIME 类型
  error?: string;
}
```

### 2.2 实现原理

1. 通过 CDP `Page.captureScreenshot` 方法截图
2. 设置 `captureBeyondViewport: true` 实现全页面截图
3. 元素区域截图：先通过 `Runtime.evaluate` 获取元素的 `getBoundingClientRect()`，再设置 `clip` 参数裁剪
4. 返回 Base64 字符串，Claude Code 可解析渲染

### 2.3 关键代码路径

```
src/tools/screenshot.ts → BrowserConnection.screenshot() → Page.captureScreenshot()
```

### 2.4 技术限制

- 截图基于渲染结果，如果元素被其他层遮挡，仍会截取到遮挡后的画面
- 全页面截图可能产生非常大的图片（对于极长页面）
- 某些 GPU 加速场景下截图可能为黑色，需要 `--disable-gpu` 参数

## 三、测试方案

### 3.1 测试用例

| 编号 | 测试场景 | 预期结果 | 验证方法 |
|------|---------|---------|---------|
| T1 | 对空白页截图 | 返回 PNG Base64 数据 | `success: true`, `data` 非空 |
| T2 | 对百度首页截图 | 返回正常的页面截图 | `data` 开头为 `iVBORw0KG` |
| T3 | JPEG 格式截图 | 返回 JPEG 数据 | `mimeType: "image/jpeg"` |
| T4 | 全页面截图 | 包含滚动区域内容 | 图片高度 > 视口高度 |
| T5 | 元素区域截图 | 只包含指定元素 | 图片尺寸与元素尺寸匹配 |
| T6 | 选择器不存在 | 返回错误 | `success: false`, 有 error |
| T7 | 浏览器未连接 | 返回连接错误 | `success: false`, 提示端口信息 |

### 3.2 手动测试步骤

```bash
# 1. 启动 Chrome（调试模式）并打开一个网页
chrome --remote-debugging-port=9222
# 在浏览器中打开 https://www.baidu.com

# 2. 编译并运行
npm run build
node dist/index.js &
# 通过 MCP Inspector 或 Claude Code 测试

# 3. 验证截图
# 在 Claude Code 中说: "请对当前页面截图"
```

### 3.3 自动化测试

见项目根目录 `src/test.ts`，包含截图功能的自动化测试。

```typescript
// 测试截图功能
async function testScreenshot() {
  const pool = new BrowserPool({
    browsers: [{ name: 'Test', type: 'chrome', port: 9222, host: 'localhost', default: true }],
    timeout: 10000,
  });
  const result = await screenshot(pool, { format: 'png' });
  assert(result.success, '截图应该成功');
  assert(result.data?.startsWith('iVBORw0KG'), 'PNG 应以正确头开始');
}
```
