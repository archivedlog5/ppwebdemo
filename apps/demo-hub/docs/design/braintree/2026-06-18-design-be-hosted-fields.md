# 设计文档（后端/API）— Braintree server-sdk / Hosted Fields

**日期：** 2026-06-18
**状态：** 设计完成，待实现（实现需切换到非 Opus 模型）
**Provider / SDK / product_key：** `braintree` / `server-sdk` / `hosted-fields`
**路由：** `/braintree/server-sdk/hosted-fields`
**关联：**
- 需求来源：用户口述（见 `src/routes/braintree/server-sdk/prompts/hostedfieldsprompts.md`）
- 架构母文档：`docs/design/braintree/2026-06-11-design-be-braintree.md`
- 前端设计：`docs/design/braintree/2026-06-18-design-fe-hosted-fields.md`
- 参考：`docs/reference/braintree/simple-server.md`、`braintree-transaction-sale-node.md`、`braintree-web-HostedFields.md`、`braintree-web-hosted-fields-module.md`

---

## 1. 目标与范围

实现一个 Braintree Hosted Fields demo：自定义卡片字段（卡号 / 有效期 / CVV）→ `tokenize()` 得到 nonce →（可选 3DS `verifyCard()`）→ 后端 `transaction.sale` 扣款。

**成功标准（可验证）：**
- 普通卡 `4111 1111 1111 1111` 完成 → 返回 `transaction.status` 为成功状态，页面显示 TX id。
- 3DS 开关开启 + 3DS 卡（如 `5200 0000 0000 2151`）→ 走 challenge → 后端用 verified nonce 扣款成功。
- 后端对非成功结果返回明确 error，前端显示。
- 复用现有 `_factory.js` + `_config.js`，不新增抽象层。

**不在本次范围：** Vault、PayPal/Venmo/ApplePay/GooglePay（Hosted Fields 只产 `CreditCard` nonce）、GraphQL。

---

## 2. 请求流程（沿用 Braintree 通用流程）

```
1. GET /braintree/server-sdk/hosted-fields[?currency=USD&amount=10.00]
   后端：gateway.clientToken.generate({ merchantAccountId })   ← simple-server.md
   → 注入 window.DEMO = { clientToken, amount, currency, urls:{ transaction } }
   → 渲染 EJS

2. 前端：client.create → hostedFields.create →（可选 threeDSecure.create / dataCollector.create）
   → tokenize() → nonce →（可选 verifyCard → verified nonce）

3. POST /braintree/server-sdk/api/hosted-fields/transaction
   body: { nonce, deviceData, amount, currency, threeDSecure? }
   后端：gateway.transaction.sale(buildTransaction(nonce, amount, extra))  ← transaction-sale-node.md
   → 返回 { transactionId, status, paymentInstrumentType, transaction }
```

工厂 `_factory.js` 已实现 GET / POST 两个 handler，本产品只提供 `clientTokenOptions` + `buildTransaction` 两个回调。**不改工厂。**

---

## 3. 路由文件 `src/routes/braintree/server-sdk/hosted-fields.js`

经 `createBraintreeRoute` 创建，结构对标 `dropin-ui.js`，但 **更简单**——只有 CreditCard 一种 nonce，无 paymentType 分支。

```js
const { createBraintreeRoute } = require('./_factory')
const C = require('../../../config/bt-constants')   // 规则 BT-1：整体引入

module.exports = createBraintreeRoute({
  productKey: 'hosted-fields',
  view: 'braintree/server-sdk/hosted-fields',

  // 规则 BT-2：clientToken 与 transaction.sale 的 merchantAccountId 必须一致
  clientTokenOptions: function (req) {
    var currency = req.query.currency || 'USD'
    var mid = currency === 'EUR'
      ? process.env.BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
      : process.env.BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID
    return mid ? { merchantAccountId: mid } : {}
  },

  buildTransaction: function (nonce, amount, extra) {
    var currency = extra.currency || 'USD'
    var params = {
      amount: amount,
      paymentMethodNonce: nonce,
      deviceData: extra.deviceData,
      merchantAccountId: currency === 'EUR'
        ? process.env.BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
        : process.env.BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID,
      orderId: 'DEMO-BT-HF-' + Date.now(),
      customer: { /* C.BILLING_* + internationalPhone（同 dropin） */ },
      billing:  { /* C.BILLING_* + countryCodeAlpha2 */ },
      shipping: { /* C.SHIPPING_* + shippingMethod */ },
      taxAmount:           C.TAX_AMOUNT,
      purchaseOrderNumber: C.PURCHASE_ORDER_NUMBER,
      lineItems: [{ /* C.LINE_ITEM_*，unitAmount/totalAmount = amount */ }],
      descriptor: { name: C.DESCRIPTOR_NAME, phone: C.DESCRIPTOR_PHONE, url: C.DESCRIPTOR_URL },
      options: { submitForSettlement: true },
    }
    console.log('[hosted-fields] buildTransaction params:', JSON.stringify(params, null, 2))
    return params
  },
})
```

> `customer/billing/shipping/lineItems` 的具体字段与 `dropin-ui.js` 完全一致（同一套 `C.*` 常量），此处省略以免重复，实现时照搬 dropin 的非分支部分即可。

**3DS 数据如何进入 transaction：** Hosted Fields 的 3DS 是前端 `verifyCard()` 完成的，返回的 **verified nonce 已内含 3DS 认证数据**，后端只需把该 nonce 当普通 nonce 传入 `paymentMethodNonce` 即可（与早期 dropin 计划中「enriched nonce」结论一致）。后端 **无需** 额外传 3DS 参数。`extra.threeDSecure` 仅用于日志/inspect，不参与 sale 必填项。

---

## 4. 工厂返回格式（已存在，无需改）

`_factory.js` 的 POST handler：
- 成功判定：`result.success === true`（Braintree SDK 约定）。
- 成功返回：`{ transactionId, status, paymentInstrumentType, transaction }`（`transaction` 为完整对象，供前端 `inspect` + `showResponseData`）。
- 失败：`result.success === false` → `400 { error: result.message }`；异常 → `500 { error }`。

> 说明：Braintree `transaction.sale` 的 `result.success` 已等价于「扣款被网关接受」。这与 PayPal 必须深挖 `captures[0].status === 'COMPLETED'` 不同——Braintree 用 `result.success` + `transaction.status`（如 `submitted_for_settlement` / `settling`）表达。前端展示 `status` 字段即可。

---

## 5. 币种与 merchantAccountId（规则 BT-2）

| 币种 | merchantAccountId 来源 |
|---|---|
| USD（默认） | `process.env.BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID` |
| EUR | `process.env.BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID` |

- `clientTokenOptions`（GET）与 `buildTransaction`（POST）两处必须使用**同一** merchantAccountId，否则 3DS eligibility 判断出错。
- 切换币种 → 前端刷新页面（`?currency=EUR&amount=...`）重新生成 clientToken，**不可**只在前端切换。

---

## 6. 挂载（`src/app.js`）

在 Braintree server-sdk 块新增一行（dropin-ui 之后）：

```js
const btSdk = '/braintree/server-sdk'
app.use(btSdk, require('./routes/braintree/server-sdk/dropin-ui'))
app.use(btSdk, require('./routes/braintree/server-sdk/hosted-fields'))   // ← 新增
```

工厂 router 自带 `GET /hosted-fields` 与 `POST /api/hosted-fields/transaction`，挂在同一 `btSdk` 前缀下即可。

---

## 7. Supabase 数据

行已在母设计文档 SQL 中定义并（应已）插入：

```sql
-- 已存在，无需重复插入；若库中缺失则执行：
INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES ('braintree', 'server-sdk', 'hosted-fields', 'Hosted Fields', 'Custom card UI with 3D Secure', true, 2);
```

> 实现阶段先用 `SELECT` 确认该行是否存在（dropin-ui 上线时可能已批量插入），存在则跳过。

**颜色登记：** `server-sdk` 已随 dropin-ui 在 `DESIGN.md` 登记深浅色，本产品无需新增颜色行。

---

## 8. 环境变量（已存在，复用 dropin）

```
BRAINTREE_US_MERCHANT_ID
BRAINTREE_US_PUBLIC_KEY
BRAINTREE_US_PRIVATE_KEY
BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID
BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
```

`_config.js` 的 `getGateway('us')` 已读取上述变量，无需新增配置。

---

## 9. 调试探针（后端）

- `buildTransaction` 入口：`console.log('[hosted-fields] buildTransaction params:', JSON.stringify(params, null, 2))`。
- 工厂已有：`[braintree/hosted-fields] transaction error:` 错误日志。
- 前端的事件/对象 inspect 见 FE 设计文档第「调试探针」节。

---

## 10. 待确认（实现阶段实测后记入 debug-log.md）

- [ ] `transaction.sale` 成功后 `transaction.status` 的实际值（`submitted_for_settlement` 还是 `settling`），用于前端文案。
- [ ] 3DS verified nonce 传入 sale 时，`transaction` 响应里 `threeDSecureInfo` 的实际结构（inspect 确认）。
- [ ] Supabase `hosted-fields` 行是否已存在（dropin 上线时是否批量插入）。
