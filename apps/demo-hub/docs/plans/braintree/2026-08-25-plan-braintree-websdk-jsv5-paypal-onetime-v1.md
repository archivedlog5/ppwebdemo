# 实现计划 — Braintree Web SDK + PayPal JS v5 一次性支付 v1

> 日期：2026-08-25 · 路由：`/braintree/server-sdk/websdk-jsv5-paypal-onetime`
> 参考文档：`docs/req/braintree/2026-08-25-req-braintree-websdk-jsv5-paypal-onetime.md`、`docs/design/braintree/2026-08-25-design-be/fe-braintree-websdk-jsv5-paypal-onetime.md`

## 目标（Definition of Done）

- `/braintree/server-sdk/websdk-jsv5-paypal-onetime` 页面可用：sandbox-card 布局、USD/EUR + 金额控件、PayPal 按钮自动渲染（不传 fundingSource）
- 完整一次性支付闭环：PayPal 弹窗授权 → tokenize → transaction.sale → 结果展示
- 取消 / 错误路径有明确 UI 反馈
- `dropin-ui.ejs` 废弃横幅 PayPal 链接更新为新 URL（死链复活）
- Supabase 产品行插入成功，首页出现新卡片
- req / design（fe+be）/ plan 文档齐备

## 改动文件清单

| 操作 | 文件 |
|------|------|
| 🆕 | `apps/demo-hub/src/routes/braintree/server-sdk/websdk-jsv5-paypal-onetime.js` |
| 🆕 | `apps/demo-hub/src/views/braintree/server-sdk/websdk-jsv5-paypal-onetime.ejs` |
| 🆕 | `apps/demo-hub/src/public/js/braintree/server-sdk/websdk-jsv5-paypal-onetime.js` |
| ✏️ | `apps/demo-hub/src/app.js`（server-sdk 块挂载新路由） |
| ✏️ | `apps/demo-hub/src/views/braintree/server-sdk/dropin-ui.ejs`（banner 链接更新） |
| 📄 | Supabase `demohub.products` INSERT（sort_order 8） |

## Step 1 — 后端路由 `websdk-jsv5-paypal-onetime.js`

参考 `routes/braintree/server-sdk/dropin-ui.js`（143 行），工厂模式：

```js
const { createBraintreeRoute } = require("./_factory");
const C = require("../../../config/bt-constants");

module.exports = createBraintreeRoute({
  productKey: "websdk-jsv5-paypal-onetime",
  view: "braintree/server-sdk/websdk-jsv5-paypal-onetime",

  clientTokenOptions: function (req) {
    var currency = req.query.currency || "USD";
    var mid =
      currency === "EUR"
        ? process.env.BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
        : process.env.BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID;
    return mid ? { merchantAccountId: mid } : {};
  },

  buildTransaction: function (nonce, amount, extra) {
    // 见 design-be 文档第 6 节完整结构：
    // - customer/billing/shipping = bt-constants 常量
    // - merchantAccountId 按 extra.currency 选择（BT-2）
    // - options.submitForSettlement = true
    // - paymentType === "PayPalAccount" → options.paypal = { description, customField }
    // - payerEmail/payerPhone/payerCountry 覆盖 customer（BT-6）
    // - 结尾 console.log("[websdk-jsv5-paypal-onetime] buildTransaction params:", ...)
  },
});
```

**验收**：`require` 无误；GET 渲染、POST 端点存在（可在 Step 4 后整体验证）。

## Step 2 — EJS 视图 `websdk-jsv5-paypal-onetime.ejs`

参考 `views/braintree/server-sdk/dropin-ui.ejs`（188 行）结构：

1. `include('../../partials/header', {...})` 标准参数
2. `sandbox-page` + `sandbox-header`（badge `Braintree · server-sdk · PayPal One-Time` + 标题 + 描述）
3. `sandbox-card`：
   - amount-row（currency select USD/EUR + amount input，**复用 dropin-ui 的样式类** `amount-row/currency-group/amount-group/currency-select/amount-input/field-label`）
   - ⚡ Sandbox Mode badge
   - 静态集成说明（v3 组件 + PayPal JS v5 一次性支付）
   - `<div id="paypal-button-container"></div>`
   - `#reset-btn`（默认 display:none）
   - `#result` + `#response-data`
   - test-hint：PayPal 沙盒测试提示
4. `<style>` 块：仅本页特有样式（无 3DS toggle、无 deprecation banner；金额控件样式依赖全局 sandbox.css，无需重复）
5. `window.DEMO` 注入（见 design-fe 第 2 节）
6. 脚本顺序：`client.min.js` → `paypal-checkout.min.js`（均 3.144.0）→ 本地 JS
7. `include('../../partials/footer', { showSidebar })`

**验收**：页面结构完整、无冗余 CSS、控件样式与 dropin-ui 视觉一致。

## Step 3 — 客户端 JS `websdk-jsv5-paypal-onetime.js`

参考 design-fe 文档第 4-8 节，结构：

```
IIFE + "use strict"
├── 常量块（PAYPAL_DISPLAY_NAME / PP_ITEM_* / SHIPPING_* / BILLING_PHONE）
├── currentAmount / currentCurrency / paypalCheckoutInstance
├── inspect() 探针
├── showResult / showResponseData / clearResponseData
├── init()           → client.create → paypalCheckout.create → loadPayPalSDK → renderButtons
├── renderButtons()  → paypal.Buttons({style, createOrder, onApprove, onCancel, onError}).render(...)
├── submitTransaction(payload) → fetch POST → 结果展示
└── wireControls()   → currency reload / amount 读取 / reset
init() + wireControls()
```

关键点：

- `createOrder` 每次点击读 `#demo-amount` 值 → 金额变更无需重建
- `onApprove` → `tokenizePayment(data, cb)` → `submitTransaction(payload)`
- `onCancel` → info 样式提示；`onError` → error 样式提示
- 探针前缀 `[websdk-jsv5-paypal-onetime-PROBE]`

**验收**：无 JS 语法错误；控制台探针输出关键对象。

## Step 4 — 挂载路由（`app.js`）

在 `// ── Braintree server-sdk ──` 块末尾添加：

```js
app.use(btSdk, require('./routes/braintree/server-sdk/websdk-jsv5-paypal-onetime'))
```

**验收**：`npm run dev:demo-hub` 启动无报错；`GET /braintree/server-sdk/websdk-jsv5-paypal-onetime` 200。

## Step 5 — 更新 dropin-ui.ejs 死链

`src/views/braintree/server-sdk/dropin-ui.ejs` 废弃横幅：

```html
<a href="/braintree/server-sdk/braintree-paypal">PayPal</a>
```
改为：
```html
<a href="/braintree/server-sdk/websdk-jsv5-paypal-onetime">PayPal</a>
```

**验收**：横幅 PayPal 链接点击后到达新 demo 页面。

## Step 6 — Supabase 数据

> ✅ 状态（2026-09-03）：本行已插入（sort_order 8）；用户随后执行 UPDATE 将 display_name 定为 `PayPal One-Time (BT SDK Load)`。下面 SQL 保留为完整记录。

```sql
INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES ('braintree', 'server-sdk', 'websdk-jsv5-paypal-onetime', 'PayPal One-Time (BT SDK Load)', 'One-time checkout with Braintree PayPalCheckout component + PayPal JS SDK v5', true, 8);
```

执行后重启 demo-hub（启动时读一次配置，内存缓存）。

**验收**：首页 Braintree 分组出现新卡片「PayPal One-Time (BT SDK Load)」，点击进入 demo。

## Step 7 — 测试验证

按 `docs/test-cases.md` 追加测试用例并执行（沙盒）：

| # | 用例 | 预期 |
|---|------|------|
| 1 | 完整支付（PayPal 沙盒买家账号） | ✓ + transactionId + status settled/settling；transaction 含 paypal 字段 |
| 2 | 弹窗内取消 | 「PayPal 支付已取消」info 提示，无错误 |
| 3 | 修改金额 → 再次支付 | transaction.amount 与 lineItems.unitAmount 为新金额 |
| 4 | USD ↔ EUR 切换 | reload 后按钮正常渲染；POST 按对应 merchantAccountId |
| 5 | 按钮自动渲染 | 沙盒下至少 PayPal 主按钮出现（Venmo 视配置） |
| 6 | 买家邮箱回传 | transaction.customer.email = 沙盒买家邮箱（非默认常量） |
| 7 | dropin-ui 死链 | banner PayPal 链接 200 |

结果记入 `apps/demo-hub/docs/test-cases.md`。

## 风险 / 待确认

| # | 风险 | 缓解 |
|---|------|------|
| 1 | `paypal-checkout.min.js` 3.144.0 的 loadPayPalSDK 默认加载的 PayPal JS SDK 是否 v5 | 通过探针检查 `window.paypal` 版本；若 Braintree 默认已切 v6 SDK，按钮 API（createOrder/onApprove）仍兼容，但需记录结论 |
| 2 | 沙盒 Venmo/PayLater 按钮渲染不确定 | 不传 fundingSource 是本需求；渲染结果以实际为准并记录 |
| 3 | EUR 结算需 PayPal 沙盒账户支持 | dropin-ui 已跑通 USD/EUR 双币种，沿用 |
| 4 | 沙盒 PayPal 登录需要 PayPal 沙盒账号 | 与 dropin-ui PayPal 流程共用测试账号 |

## NOT in scope

- ❌ Vault / Checkout-with-Vault（本 demo 只做一次性支付）
- ❌ PayPal JS SDK v6 组件路径（`paypal-checkout-v6`）
- ❌ 3DS（PayPal 无）
- ❌ dataCollector / 高级风控（deviceData 不采集）
- ❌ updatePayment / shippingCallbackUrl（动态运费回调）
- ❌ Google Pay / Apple Pay / 卡支付（那些是 Drop-in 的职责，本 demo 只做 PayPal 组件）
