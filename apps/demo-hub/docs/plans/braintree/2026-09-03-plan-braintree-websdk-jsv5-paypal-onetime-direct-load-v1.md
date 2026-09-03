# 实现计划 — Braintree Web SDK + PayPal JS v5 一次性支付 · Direct Script Tag Load v1

> 日期：2026-09-03 · 路由：`/braintree/server-sdk/websdk-jsv5-paypal-onetime-direct-load`
> 参考文档：`docs/req/braintree/2026-09-03-req-braintree-websdk-jsv5-paypal-onetime-direct-load.md`、`docs/design/braintree/2026-09-03-design-be/fe-braintree-websdk-jsv5-paypal-onetime-direct-load.md`
> 兄弟 demo（复制来源）：`src/routes|views|public/js/braintree/server-sdk/websdk-jsv5-paypal-onetime.*` + 其 2026-08-25 文档

## 目标（Definition of Done）

- `/braintree/server-sdk/websdk-jsv5-paypal-onetime-direct-load` 页面可用：sandbox-card 布局、USD/EUR + 金额控件、**script tag 手动加载 PayPal JS SDK v5**（URL 参数齐全、client-id 来自 env）
- 完整一次性支付闭环：PayPal 弹窗授权 → tokenize → transaction.sale → 结果展示（与兄弟 demo 行为一致）
- `_factory.js` extraVars 函数化改动后既有 demo 无回归
- `.env.example` 补 `BRAINTREE_US_PAYPAL_CLIENT_ID` 说明行
- Supabase 产品行插入成功，首页出现新卡片
- req / design（fe+be）/ plan 文档齐备

## 改动文件清单

| 操作 | 文件 |
|------|------|
| ✏️ | `apps/demo-hub/src/routes/braintree/server-sdk/_factory.js`（extraVars 支持函数形式，向后兼容） |
| 🆕 | `apps/demo-hub/src/routes/braintree/server-sdk/websdk-jsv5-paypal-onetime-direct-load.js` |
| 🆕 | `apps/demo-hub/src/views/braintree/server-sdk/websdk-jsv5-paypal-onetime-direct-load.ejs` |
| 🆕 | `apps/demo-hub/src/public/js/braintree/server-sdk/websdk-jsv5-paypal-onetime-direct-load.js` |
| ✏️ | `apps/demo-hub/src/app.js`（server-sdk 块末尾挂载新路由） |
| ✏️ | `apps/demo-hub/.env.example`（新增 `BRAINTREE_US_PAYPAL_CLIENT_ID` 行 + 取值说明注释） |
| 📄 | Supabase `demohub.products` INSERT（用户自行执行，见 Step 6） |

## Step 1 — `_factory.js`：extraVars 支持函数形式

```js
// GET handler 内，改动前：
res.render(view, {
  ...
  ...extraVars,
})

// 改动后：
const extraVarsValue = typeof extraVars === 'function' ? extraVars(req) : extraVars
res.render(view, {
  ...
  ...extraVarsValue,
})
```

**验收**：`npm run dev:demo-hub` 启动无报错；既有 9 个 server-sdk demo GET 均 200（回归）；新增 demo GET 时 extraVars 函数被调用。

## Step 2 — 后端路由 `websdk-jsv5-paypal-onetime-direct-load.js`

复制兄弟 `routes/braintree/server-sdk/websdk-jsv5-paypal-onetime.js`（112 行），工厂模式，改动点：

```js
const { createBraintreeRoute } = require("./_factory");
const C = require("../../../config/bt-constants");

// ── PayPal JS SDK script URL（原兄弟 demo loadPayPalSDK options → query params）──
const PAYPAL_SDK_URL_BASE = "https://www.paypal.com/sdk/js";
const PAYPAL_SDK_PARAMS = [
  "intent=capture",
  "components=buttons,messages",
  "buyer-country=US",
  "commit=true",
  "disable-funding=bancontact,blik,eps,giropay,ideal,mercadopago,mybank,p24,sepa,sofort",
  "enable-funding=paylater,venmo",
];

function buildPaypalSdkUrl(currency) {
  var clientId = process.env.BRAINTREE_US_PAYPAL_CLIENT_ID;
  if (!clientId) {
    throw new Error(
      "[websdk-jsv5-paypal-onetime-direct-load] BRAINTREE_US_PAYPAL_CLIENT_ID 未配置 —— 请在 .env 填写 Braintree 控制面板 PayPal Options 的沙盒 Client ID"
    );
  }
  return (
    PAYPAL_SDK_URL_BASE + "?client-id=" + clientId +
    "&currency=" + currency + "&" + PAYPAL_SDK_PARAMS.join("&")
  );
}

module.exports = createBraintreeRoute({
  productKey: "websdk-jsv5-paypal-onetime-direct-load",
  view: "braintree/server-sdk/websdk-jsv5-paypal-onetime-direct-load",

  clientTokenOptions: /* 与兄弟 demo 相同（按币种选 merchantAccountId） */,

  extraVars: function (req) {                 // ← 新增：Step 1 工厂扩展后可用
    return { paypalSdkUrl: buildPaypalSdkUrl(req.query.currency || "USD") };
  },

  buildTransaction: function (nonce, amount, extra) {
    // 与兄弟 demo 完全相同（直接复制），仅日志前缀改为
    // [websdk-jsv5-paypal-onetime-direct-load]
  },
});
```

顺带更新 `.env.example`（Braintree 区块下）：

```
# Braintree Sandbox US — 关联 PayPal 账户的 client-id（direct-load demo 用；
# 取值：sandbox 控制面板 → Settings → Account Settings → PayPal → Options → PayPal Client ID）
BRAINTREE_US_PAYPAL_CLIENT_ID=
```

**验收**：env 缺失时 GET 500 且报错含变量名；env 就位时 GET 200 且视图含完整 paypalSdkUrl。

## Step 3 — EJS 视图 `websdk-jsv5-paypal-onetime-direct-load.ejs`

复制兄弟视图（95 行）并改动：

1. 页面头结构照搬兄弟 demo：badge / p 硬编码文案相同，**h1 不追加字样** —— h1 即 Supabase `display_name`（已定为 `PayPal One-Time (Direct Script Tag Load)`，与兄弟行 `PayPal One-Time (BT SDK Load)` 形成对照，见 design-fe §1）
2. 集成说明文案改为「手动 script tag 加载」叙述 + 与兄弟 demo 的对照关系
3. **脚本区（核心差异）**：在原有 client / paypal-checkout / 本地 JS 三行**之前**插入：

```html
<script src="<%- paypalSdkUrl %>"></script>
```

4. `window.DEMO.urls.transaction` 换成新 product_key 的端点
5. 其余（amount-row / sandbox-card / reset-btn / result / response-data / test-hint / style 块 / header-footer include）原样保留

**验收**：页面结构完整；源码中 script tag URL 参数齐全且 `&` 未被转义成 `&amp;`。

## Step 4 — 客户端 JS `websdk-jsv5-paypal-onetime-direct-load.js`

复制兄弟 JS（286 行），结构改动：

```
IIFE + "use strict"
├── 常量块（与兄弟 demo 相同）
├── currentAmount / currentCurrency / paypalCheckoutInstance
├── inspect() 探针（前缀 [websdk-jsv5-paypal-onetime-direct-load-PROBE]）
├── showResult / showResponseData / clearResponseData
├── waitForPayPal(callback, attempts)   ← 新增：轮询 window.paypal.Buttons，100ms × 150 = 15s 超时
│     （替代 loadPayPalSDK 的 loadSDKErr 回调语义；超时 → error 提示 + console 指引检查 env/网络）
├── init()           → client.create → paypalCheckout.create → waitForPayPal(renderButtons)
│     （删除 loadPayPalSDK 调用；createPayment opts 注释「与 script URL 参数一致」）
├── renderButtons()  → 与兄弟 demo 相同（style / createOrder / onApprove / onCancel / onError）
├── submitTransaction(payload) → 与兄弟 demo 相同
└── wireControls()   → 与兄弟 demo 相同（currency reload / amount / reset）
wireControls(); init();
```

**验收**：无 JS 语法错误；页面加载后控制台按序输出：文件 loaded → paypalCheckout created → PayPal JS SDK ready → PayPal buttons rendered；探针对象齐全。

## Step 5 — 挂载路由（`app.js`）

在 `// ── Braintree server-sdk ──` 块末尾（兄弟 demo 行后）添加：

```js
app.use(btSdk, require('./routes/braintree/server-sdk/websdk-jsv5-paypal-onetime-direct-load'))
```

**验收**：`npm run dev:demo-hub` 启动无报错；`GET /braintree/server-sdk/websdk-jsv5-paypal-onetime-direct-load` 200。

## Step 6 — Supabase 数据（用户执行）

> ✅ 状态（2026-09-03）：本行已由用户自行插入；用户随后执行 UPDATE 将 display_name 定为 `PayPal One-Time (Direct Script Tag Load)`（见 design-fe §1）。下面 SQL 保留为完整记录。

```sql
-- 1) 查当前最大 sort_order
SELECT MAX(sort_order) FROM demohub.products WHERE provider = 'braintree' AND sdk_version = 'server-sdk';
-- 预期 8（websdk-jsv5-paypal-onetime 为 8），返回值 + 1 = 9 作为新行 sort_order

-- 2) 插入新产品（把 <max+1> 换成上一步实际返回值）
INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES ('braintree', 'server-sdk', 'websdk-jsv5-paypal-onetime-direct-load', 'PayPal One-Time (Direct Script Tag Load)', 'One-time checkout with Braintree PayPalCheckout component + PayPal JS v5 loaded via direct script tag', true, <max+1>);
```

执行后重启 demo-hub（启动时读一次配置，内存缓存）。

**验收**：首页 Braintree 分组出现新卡片，点击进入 demo。

## Step 7 — 测试验证

按 `apps/demo-hub/docs/test-cases.md` 追加用例并执行（沙盒）：

| # | 用例 | 预期 |
|---|------|------|
| 1 | 完整支付（PayPal 沙盒买家账号） | ✓ + transactionId + status settled/settling；transaction 含 paypal 字段 |
| 2 | 弹窗内取消 | 「PayPal payment cancelled」info 提示 |
| 3 | 修改金额 → 再次支付 | transaction.amount 与 lineItems.unitAmount 为新金额 |
| 4 | USD ↔ EUR 切换 | reload 后 script URL `currency` 同步；POST 按对应 merchantAccountId |
| 5 | 移除 env → GET | 500，报错含 `BRAINTREE_US_PAYPAL_CLIENT_ID` |
| 6 | `_factory.js` 回归 | 既有 9 个 server-sdk demo GET 200 |
| 7 | 买家邮箱回传 | transaction.customer.email = 沙盒买家邮箱 |
| 8 | SDK URL 对比（**direct-load 专属**） | 兄弟 demo 与本 demo Network 面板对比 `paypal.com/sdk/js` 请求参数差异，结论记入 debug-log.md |

## 风险 / 待确认

| # | 风险 | 缓解 |
|---|------|------|
| 1 | loadPayPalSDK 是否在显式 options 外追加默认参数（如 locale、intent 缺省语义） | Step 7 #8 网络对比实测；差异若影响行为（如 SDK 版本、按钮文案）按实测回填设计文档 |
| 2 | 沙盒 client-id 加载自 `www.paypal.com` 是否正常（vs `sandbox.paypal.com`） | 仓库 PayPal v5 demo 已用 `www.paypal.com/sdk/js` + sandbox client-id 跑通，沿用；仍以实测为准 |
| 3 | `waitForPayPal` 轮询 vs 官方 loadPayPalSDK 回调的时序差异 | 15s 超时兜底 + 探针观察 SDK 加载耗时；若出现 SDK 弹窗/渲染竞态，改为等待按钮渲染 Promise 后再 wireControls |
| 4 | `_factory.js` extraVars 函数化影响面 | 向后兼容（typeof 判断），Step 7 #6 回归验证 |
| 5 | EUR 结算需 PayPal 沙盒账户支持 | 兄弟 demo 已跑通 USD/EUR 双币种，沿用 |
| 6 | 沙盒 PayPal 登录需要 PayPal 沙盒账号 | 与兄弟 demo / dropin-ui 共用测试账号 |

## NOT in scope

- ❌ Vault / Checkout-with-Vault（只做一次性支付）
- ❌ PayPal JS SDK v6 组件路径（`paypal-checkout-v6`）
- ❌ 3DS（PayPal 无）
- ❌ dataCollector / 高级风控（deviceData 不采集）
- ❌ updatePayment / shippingCallbackUrl（动态运费回调）
- ❌ 修改兄弟 demo（`websdk-jsv5-paypal-onetime.*`）任何行为
- ❌ 从 Braintree API 自动获取 client-id（`getClientId()`）——本 demo 教学点即「商户显式提供 client-id」
