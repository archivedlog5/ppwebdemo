# 实现计划 — Braintree Web SDK + PayPal JS v5 Vaulted Payments(纯 Vault,无扣款)v1

> 日期：2026-09-04 · 路由：`/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase`
> 参考文档：`docs/req/braintree/2026-09-04-req-braintree-websdk-jsv5-paypal-vault-without-purchase.md`、`docs/design/braintree/2026-09-04-design-be/fe-braintree-websdk-jsv5-paypal-vault-without-purchase.md`

## 目标（Definition of Done）

- `/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase` 页面可用：sandbox-card 布局、**无金额/币种控件**、Customer ID 输入、PayPal 按钮自动渲染（仅 PayPal 主按钮）
- 完整纯 Vault 闭环：PayPal 弹窗 Billing Agreement 授权 → tokenize → 服务端 `paymentMethod.create` 存 Vault → 结果展示（token + customer + PayPal email）
- **全程不发生任何扣款**（无 transaction 端点、无 amount 逻辑）
- 取消 / 错误路径有明确 UI 反馈
- 同一 customer 可重复 vault 追加账号；新后缀自动建新 customer
- Supabase 产品行插入成功（**用户自行执行 SQL**），首页出现新卡片
- req / design（fe+be）/ plan 文档齐备 + 官方指南抓取至 `docs/reference/braintree/`

## 改动文件清单

| 操作 | 文件 |
|------|------|
| 🆕 | `apps/demo-hub/src/routes/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase.js` |
| 🆕 | `apps/demo-hub/src/views/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase.ejs` |
| 🆕 | `apps/demo-hub/src/public/js/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase.js` |
| ✏️ | `apps/demo-hub/src/app.js`（server-sdk 块挂载新路由） |
| 📄 | Supabase `demohub.products` INSERT（SQL 由用户执行） |

## Step 1 — 后端路由 `websdk-jsv5-paypal-vault-without-purchase.js`

**自定义路由（不用 `_factory.js`）**——factory 的 POST 是 `/transaction` + 强制 amount，本 demo 是 `/vault` + `paymentMethod.create`。

参考 `routes/braintree/server-sdk/dropin-vault-without-purchase.js`（201 行,vault 存储骨架）+ `websdk-jsv5-paypal-onetime.js`（命名/GET 渲染风格）,结构：

```js
const { Router } = require("express");
const { getGateway } = require("./_config");
const { getProduct, getProviderProducts } = require("../../../config/products");
const C = require("../../../config/bt-constants");

const PROVIDER = "braintree";
const SDK_VERSION = "server-sdk";
const PRODUCT_KEY = "websdk-jsv5-paypal-vault-without-purchase";

const router = Router();

// GET /{key} → clientToken.generate({}) → render（无 amount/currency 变量）
// POST /api/{key}/vault → 校验 nonce/customerId → find-first customer（BT-6 覆盖）
//   → paymentMethod.create({ customerId, paymentMethodNonce, options:{ makeDefault:true } })
//   → res.json({ token, customerId, paymentType, paymentMethod })
```

详细结构见 `docs/design/braintree/2026-09-04-design-be-braintree-websdk-jsv5-paypal-vault-without-purchase.md` 第 5-6 节。

**验收**：`require` 无误;GET 渲染、POST `/vault` 端点存在（Step 4 后整体验证）。

## Step 2 — EJS 视图 `websdk-jsv5-paypal-vault-without-purchase.ejs`

参考 `views/braintree/server-sdk/websdk-jsv5-paypal-onetime.ejs` 结构,按 vault 差异裁剪：

1. `include('../../partials/header', {...})` 标准参数
2. `sandbox-page` + `sandbox-header`（badge `Braintree · server-sdk · PayPal Vault (No Purchase)` + 标题 + 描述）
3. `sandbox-card`：
   - **customer-id-row**（复用 dropin-vault-without-purchase 的 `customer-id-group` / `customer-id-input-wrapper` / `customer-id-prefix` / `customer-id-suffix-input` 样式）：label + 固定前缀 `demo-cust-` + input（默认 `00002`）
   - ⚡ Sandbox Mode badge
   - 静态集成说明（v3 组件 + PayPal JS v5 纯 Vault flow + "不产生扣款"）
   - `<div id="paypal-button-container"></div>`
   - `#reset-btn`（默认 display:none,文案 "New Vault"）
   - `#result` + `#response-data`
   - test-hint：PayPal 沙盒测试提示（强调同意 Billing Agreement）
   - **无 amount-row（金额/币种控件彻底去掉）**
4. `<style>` 块：仅本页特有样式
5. `window.DEMO` 注入（见 design-fe 第 2 节：clientToken + urls.vault,无 amount/currency）
6. 脚本顺序：`client.min.js` → `paypal-checkout.min.js`（均 3.144.0）→ 本地 JS
7. `include('../../partials/footer', { showSidebar })`

**验收**：页面结构完整、无金额控件、视觉与 onetime 系列一致。

## Step 3 — 客户端 JS `websdk-jsv5-paypal-vault-without-purchase.js`

参考 design-fe 文档第 4-8 节,结构：

```
IIFE + "use strict"
├── 常量块（CUSTOMER_ID_PREFIX / DEFAULT_CUSTOMER_SUFFIX / BA_DESCRIPTION / SHIPPING_* / BILLING_PHONE）
├── paypalCheckoutInstance
├── inspect() 探针
├── showResult / showResponseData / clearResponseData
├── init()           → client.create → paypalCheckout.create → loadPayPalSDK({ vault: true }) → renderButtons
├── renderButtons()  → paypal.Buttons({ style, fundingSource: FUNDING.PAYPAL,
│                        createBillingAgreement, onApprove, onCancel, onError }).render('#paypal-button-container')
│                       └─ createBillingAgreement → createPayment({ flow: 'vault',
│                            billingAgreementDetails: { description: BA_DESCRIPTION },
│                            enableShippingAddress: true, shippingAddressEditable: false,
│                            shippingAddressOverride: {...} })
├── submitVault(payload) → POST /api/<key>/vault → 结果展示（✓ Vaulted · token · customer）
└── wireControls()   → customerId change log / reset
init() + wireControls()
```

关键点：

- `loadPayPalSDK({ vault: true })`——无 currency/intent/components（vault 无金额语义）
- **`createBillingAgreement`** 回调（不是 createOrder）→ `createPayment({ flow: 'vault', ... })`
- `fundingSource: paypal.FUNDING.PAYPAL`（只渲染 PayPal 主按钮）
- `onApprove` → `tokenizePayment(data, cb)` → `submitVault(payload)`（body 含 customerId）
- `onCancel` → info 样式提示；`onError` → error 样式提示
- 探针前缀 `[websdk-jsv5-paypal-vault-without-purchase-PROBE]`

**验收**：无 JS 语法错误;控制台探针输出关键对象（含 createPayment opts 的 billingAgreementDetails 参数名核对）。

## Step 4 — 挂载路由（`app.js`）

在 server-sdk 块 onetime 两行之后添加：

```js
app.use(btSdk, require('./routes/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase'))
```

**验收**：`npm run dev:demo-hub` 启动无报错;`GET /braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase` 200。

## Step 5 — Supabase 数据（用户执行）

> SQL 由本任务单独交付,用户自行在 Supabase 执行,本步骤不操作数据库。

执行 INSERT 后重启 demo-hub（启动时读一次配置,内存缓存）。SQL 见 req 文档 §5 关联说明 / 会话交付。display_name 如需调整,执行 UPDATE（onetime 先例：用户随后 UPDATE 定名）。

**验收**：首页 Braintree 分组出现新卡片,点击进入 demo。

## Step 6 — 测试验证

按 `docs/test-cases.md` 追加测试用例并执行（沙盒）：

| # | 用例 | 预期 |
|---|------|------|
| 1 | 完整 vault（PayPal 沙盒买家账号） | ✓ Vaulted + paymentMethodToken + customerId;paymentMethod 含 PayPal email |
| 2 | 弹窗内取消 | 「PayPal vault cancelled」info 提示,无错误 |
| 3 | 同 customer 二次 vault | 同一 customer 追加第二个 PayPal 支付方式（makeDefault 切换） |
| 4 | 新 customer 后缀 | 服务端自动建客户并挂载,响应 customerId 可复现 |
| 5 | 按钮渲染 | 仅 PayPal 金色主按钮;页面无金额/币种控件 |
| 6 | 买家邮箱回传 | 新建 customer 的 email = 沙盒买家邮箱（非默认常量） |
| 7 | 探针 | createPayment opts（billingAgreementDetails 参数名坑）、tokenizePayload、paymentMethod 结构齐全 |

结果记入 `apps/demo-hub/docs/test-cases.md`。

## 风险 / 待确认

| # | 风险 | 缓解 |
|---|------|------|
| 1 | **`billingAgreementDescription` vs `billingAgreementDetails.description` 参数名坑** | 官方指南用前者、braintree-web 3.144 API 用后者;先按 API 写法,探针打印 opts 核对,报错则切换并把结论记入 debug-log |
| 2 | `createBillingAgreement` 回调在当前加载的 PayPal JS SDK（v5/v6?）中是否仍受支持 | loadPayPalSDK({ vault: true }) 由 Braintree 决定加载版本;探针检查 window.paypal 后实测按钮;若 SDK 不支持该回调则回退 `createOrder` + `createPayment({ flow: 'vault' })`（部分版本等价）,结论记 debug-log |
| 3 | vault flow 沙盒需要 PayPal 沙盒账户 + Billing Agreement 同意流程 | 与 dropin-ui PayPal 流程共用测试账号;弹窗里协议同意页文案由 PayPal 账户设置决定 |
| 4 | `paymentMethod.create` 的 PayPalAccount 响应字段结构（email/imageUrl/paypal 子对象）与文档出入 | 探针 + response-data 实测为准,结论记 debug-log |
| 5 | 同一 PayPal nonce 重复提交 | 网关侧应拒绝第二次;验证错误信息前端友好展示 |
| 6 | 沙盒买家已在别的 demo 存过同样账号 | 不影响（vault 按 billing agreement 维度,每个授权新建）;若报协议冲突,换一个 PayPal 沙盒买家测试 |

## NOT in scope

- ❌ 任何交易/扣款（无 transaction.sale;`-with-purchase` 类需求另开 demo,届时需 deviceData + merchantAccountId）
- ❌ 金额/币种/merchantAccountId 逻辑（用户明确彻底去掉）
- ❌ PayPal JS SDK direct-load 变体（loadPayPalSDK 为本 demo 路径;direct-load 需 env client-id,另开 demo 参照 onetime-direct-load）
- ❌ v6 组件路径（`paypal-checkout-v6` + `createBillingAgreementSession`）
- ❌ Checkout with Vault（`flow: 'checkout'` + `requestBillingAgreement`,带金额的 vault 变体）
- ❌ 返回客户 "Change payment method"（需 One-time flow + client token 带 customerId + autoSetDataUserIdToken）
- ❌ dataCollector / 高级风控（纯存储无交易,官方不要求）
- ❌ 3DS / 卡支付分支（PayPal 无;PayPalAccount 不进 CARD_BACKED_TYPES）
