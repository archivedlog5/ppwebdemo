# 实现计划 — Braintree Web SDK + PayPal JS v5 Checkout with Vault（购买 + 入库）v1

> 日期：2026-09-11 · 路由：`/braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase`
> 参考文档：`docs/req/braintree/2026-09-11-req-braintree-websdk-jsv5-paypal-vault-with-purchase.md`、`docs/design/braintree/2026-09-11-design-fe-braintree-websdk-jsv5-paypal-vault-with-purchase.md`、`docs/design/braintree/2026-09-11-design-be-braintree-websdk-jsv5-paypal-vault-with-purchase.md`

## 目标（Definition of Done）

- `/braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase` 页面可用：sandbox-card 布局、金额/币种控件 + Customer ID 输入、PayPal 按钮自动渲染
- 完整 Checkout with Vault 闭环：PayPal 弹窗（**含 Billing Agreement 授权文案**）→ tokenize → 服务端 `transaction.sale` 扣款 + `storeInVaultOnSuccess` 入库 → 结果展示
- **一次流程同时完成扣款与入库** —— 与 `dropin-vault-with-purchase` 同业务、不同 SDK 路径
- 取消 / 错误路径有明确 UI 反馈
- 同一 customer 二次支付不报 `"Customer ID has already been taken"`；新后缀自动建新 customer
- Supabase 产品行插入成功（**用户自行执行 SQL**），首页出现新卡片
- req / design（fe+be）/ plan / handover 五份文档齐备

## 改动文件清单

| 操作 | 文件 |
|------|------|
| 🆕 | `apps/demo-hub/src/routes/braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase.js` |
| 🆕 | `apps/demo-hub/src/views/braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase.ejs` |
| 🆕 | `apps/demo-hub/src/public/js/braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase.js` |
| ✏️ | `apps/demo-hub/src/app.js`（**加一行**挂载新路由，唯一改动的既有文件） |
| 📄 | Supabase `demohub.products` INSERT（SQL 由用户执行） |
| 📝 | `docs/todos.md` / `docs/progress.md` / `docs/test-cases.md` 登记 |

## Step 1 — 后端路由 `websdk-jsv5-paypal-vault-with-purchase.js`

**复用 `_factory.js`**（与 `websdk-jsv5-paypal-onetime.js` 同构）—— 因为有金额、有 `transaction.sale`，工厂骨架完全适用。

```js
const { createBraintreeRoute } = require("./_factory");
const { getGateway } = require("./_config");
const C = require("../../../config/bt-constants");

module.exports = createBraintreeRoute({
  productKey: "websdk-jsv5-paypal-vault-with-purchase",
  view: "braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase",
  clientTokenOptions: ...,   // BT-2 第一处：按 currency 选 merchantAccountId
  buildTransaction: ...,     // async；find-first customer + storeInVaultOnSuccess
});
```

服务端相对 onetime 版**只有 5 处差异**（详见 design-be §3.1）：

1. `buildTransaction` 改 `async function`（需 `await customer.find`）
2. `options` 增加 `storeInVaultOnSuccess: true`
3. customer 归属改 find-first 分流（`params.customer.id` / `params.customerId`）
4. `orderId` 前缀改 `DEMO-BT-VAULTPUR-`
5. 读取 `extra.customerId`

**为什么不用自定义 Router**：`vault-without-purchase` 走自定义是因为它的 POST 是 `/vault` + `paymentMethod.create`（无金额）；本 demo 有金额、走 `transaction.sale`，工厂的 `/transaction` 端点与 `buildTransaction` 钩子正好对上。

**验收**：`require` 无误（Step 5 `node --check`）；GET 渲染、POST `/api/.../transaction` 端点存在。

## Step 2 — EJS 视图 `websdk-jsv5-paypal-vault-with-purchase.ejs`

参考 `views/braintree/server-sdk/websdk-jsv5-paypal-onetime.ejs`（主）+ `websdk-jsv5-paypal-vault-without-purchase.ejs`（Customer ID 控件）：

1. `include('../../partials/header', {...})` 标准参数
2. `sandbox-page` + `sandbox-header`（badge `Braintree · server-sdk · PayPal Vault (With Purchase)` + 标题 + 描述）
3. `sandbox-card`：
   - **amount-row**（复用 onetime：`currency-group` + `select#demo-currency` USD/EUR、`amount-group` + `input#demo-amount`）
   - **customer-id-group**（复用 vault-without-purchase：`customer-id-input-wrapper` / `customer-id-prefix` `demo-cust-` / `#demo-customer-id-suffix` 默认 `00003`）
   - ⚡ Sandbox Mode badge
   - 静态集成说明（**双语义**：一次流程 = 扣款 + 入库）
   - `<div id="paypal-button-container"></div>`
   - `#reset-btn`（默认 display:none，文案 "New Payment"）
   - `#result` + `#response-data`
   - test-hint：PayPal 沙盒测试提示（**强调同意 Billing Agreement**）
4. `<style>` 块：本页特有样式（`.integration-note` + `.customer-id-*` + `.result-msg.info`，从两个兄弟 demo 复制）
5. `window.DEMO` 注入（clientToken + amount + currency + urls.transaction）
6. 脚本顺序：`client.min.js` → `paypal-checkout.min.js`（均 3.144.0）→ 本地 JS
7. `include('../../partials/footer', { showSidebar })`

**验收**：页面结构完整、金额与 Customer ID 控件同时存在、视觉与 onetime 系列一致。

## Step 3 — 客户端 JS `websdk-jsv5-paypal-vault-with-purchase.js`

参考 `public/js/braintree/server-sdk/websdk-jsv5-paypal-onetime.js`（主）+ `websdk-jsv5-paypal-vault-without-purchase.js`（Customer ID 读取）：

```
IIFE + "use strict"
├── console.log loaded
├── 常量块（PAYPAL_DISPLAY_NAME / PP_ITEM_* / SHIPPING_* / BILLING_PHONE
│            / BA_DESCRIPTION / CUSTOMER_ID_PREFIX）
├── currentAmount / currentCurrency / paypalCheckoutInstance
├── inspect() 探针
├── showResult / showResponseData / clearResponseData
├── getCustomerId()
├── init()           → client.create → paypalCheckout.create
│                       → loadPayPalSDK({ currency, intent:'capture', components,
│                                          buyer-country, commit,
│                                          disable-funding（含 venmo/paylater/card）})
│                       → renderButtons
├── renderButtons()  → paypal.Buttons({ style, createOrder, onApprove, onCancel, onError })
│                       └─ createOrder: 从 DOM 读金额 → createPayment({
│                            flow: 'checkout',
│                            requestBillingAgreement: true,          ★ 唯一开关
│                            billingAgreementDetails: { description: BA_DESCRIPTION },  ★
│                            amount, currency, intent, userAction, displayName,
│                            enableShippingAddress, shippingAddressEditable,
│                            shippingAddressOverride, lineItems, amountBreakdown })
├── submitTransaction(payload) → POST /api/<key>/transaction
│                                body: nonce + amount + currency + customerId
│                                      + paymentType + payerEmail/Phone/Country
│                                → inspect('transaction') → showResult + showResponseData
└── wireControls()   → currency change reload / amount change / customerId change log / reset
init() + wireControls()
```

关键点：

- **`loadPayPalSDK` 不带 `vault: true`**（`vault: true` 只服务 `flow: 'vault'`；本 demo 用 `flow: 'checkout'`）—— 待 R5 实测
- `flow: 'checkout'` + `requestBillingAgreement: true` + `billingAgreementDetails.description`（嵌套写法，API reference 形式）
- **不传 `fundingSource`**（同 onetime，让 SDK 渲染所有可用按钮）
- `onApprove` → `tokenizePayment(data, cb)` → `submitTransaction(payload)`
- `onCancel` → info 样式；`onError` → error 样式
- 成功后单独 `console.log` 打印 `transaction.paypal.implicitlyVaultedPaymentMethodToken`（**R1 探针**）
- 探针前缀 `[websdk-jsv5-paypal-vault-with-purchase-PROBE]`

**验收**：无 JS 语法错误；控制台探针输出关键对象（含 createPayment opts 的 `requestBillingAgreement` 核对）。

## Step 4 — 挂载路由（`app.js`）

在 server-sdk 块末尾（`websdk-jsv5-paypal-vault-without-purchase` 之后）添加一行：

```js
app.use(btSdk, require('./routes/braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase'))
```

**验收**：`npm run dev:demo-hub` 启动无报错；`GET /braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase` 200。

## Step 5 — 语法校验（**非测试**）

```bash
node --check src/routes/braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase.js
node --check src/public/js/braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase.js
```

> 用户明确要求：**不做任何自动测试**，功能验收由用户人手完成。`node --check` 只做语法解析，不执行代码。

## Step 6 — Supabase 数据（用户执行）

> SQL 由本任务单独交付，用户自行在 Supabase 执行，本步骤不操作数据库。

```sql
-- 1) 查当前最大 sort_order
SELECT COALESCE(MAX(sort_order), 0) AS max_sort_order
FROM demohub.products
WHERE provider = 'braintree' AND sdk_version = 'server-sdk';

-- 2) 插入（<max+1> 替换为上一步结果 + 1）
INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES ('braintree', 'server-sdk', 'websdk-jsv5-paypal-vault-with-purchase',
        'PayPal Vault (With Purchase)',
        'PayPal JS v5 checkout that charges the buyer and stores the PayPal account in the Vault in one flow (Checkout with Vault)',
        true, <max+1>);
```

执行后**重启 demo-hub**（启动时读一次配置，内存缓存）。

**验收**：首页 Braintree 分组出现 `PayPal Vault (With Purchase)` 卡片，点击进入 demo。

## Step 7 — 测试验证（**用户人手执行**）

按 `docs/test-cases.md` 追加测试用例，用户手工在沙盒执行：

| # | 用例 | 预期 |
|---|------|------|
| 1 | 完整 Checkout with Vault（PayPal 沙盒买家账号） | 弹窗出现 **Billing Agreement 授权文案** → ✓ + transactionId + status + customerId |
| 2 | Vault 是否真的生效（R1） | `transaction.paypal.implicitlyVaultedPaymentMethodToken` 有值；Braintree 后台该 customer 下有 PayPal 支付方式 |
| 3 | 弹窗内取消 | 「PayPal payment cancelled」info 提示，无错误 |
| 4 | 修改金额后再次支付 | `transaction.amount` 与 `lineItems.unitAmount` 为新金额 |
| 5 | USD ↔ EUR 切换 | reload → 按钮重新渲染 → 按对应 merchantAccountId 结算 |
| 6 | 老客户二次支付（同后缀） | 不报 `"Customer ID has already been taken"` |
| 7 | 新 customer 后缀 | 服务端自动建客户并挂载，响应 customerId 可复现 |
| 8 | 探针 | createPayment opts（`requestBillingAgreement` 是否被接受 = R2）、tokenizePayload、transaction（含 `implicitlyVaultedPaymentMethodToken`）齐全 |

结果由用户回填 `apps/demo-hub/docs/test-cases.md` + `docs/debug-log.md`。

## 风险 / 待确认

| # | 风险 | 缓解 |
|---|------|------|
| 1 | **R1：`implicitlyVaultedPaymentMethodToken` 是否出现** | repo 从未实测该路径；探针独立 log 该字段；无值则说明 Checkout with Vault 未生效，记 debug-log |
| 2 | **R2：`requestBillingAgreement` + `billingAgreementDetails` 同时传是否被拒** | API reference 中为两个独立字段；先按文档写，探针打印完整 opts，若 `createPayment` reject 则 error 提示含原始 message |
| 3 | **R5：`loadPayPalSDK` 是否需要 `vault: true`** | 理论上不需要（`vault: true` 只服务 `flow: 'vault'`）；若 `requestBillingAgreement` 无效则回退加 `vault: true` 并把结论记 debug-log |
| 4 | R3：`storeInVaultOnSuccess` 与隐式 vault 是否重复建条目 | 卡路径已确认不重复；PayPal 路径未知 → 后台人工核对 |
| 5 | R4：老客户二次支付是追加还是复用 | 决定验收标准措辞 → 后台人工核对 |
| 6 | 沙盒买家已在别的 demo 存过同样账号 | 换一个 PayPal 沙盒买家测试 |
| 7 | `.env` 缺 EUR merchant account id | `clientTokenOptions` 返回 `{}` 退化默认 account，页面不报错 |

## NOT in scope

- ❌ 从 Vault 扣款（`vault-return` 类 demo 的职责；本 demo 只到「入库成功」为止）
- ❌ returning customer / "Change payment method"（需 `autoSetDataUserIdToken` + 带 customerId 的 clientToken）
- ❌ dataCollector / deviceData 采集
- ❌ 3DS（PayPal 无 3DS 流程）
- ❌ 手动 PayPal script tag / direct-load 变体（`loadPayPalSDK` 为本 demo 路径；direct-load 参照 `onetime-direct-load`）
- ❌ v6 组件路径（`paypal-checkout-v6.min.js`）
- ❌ 纯 Vault 无扣款（`websdk-jsv5-paypal-vault-without-purchase` 已覆盖）
- ❌ 改动任何既有文件（`app.js` 一行除外）
- ❌ 任何 git 操作
