# 后端设计 — Braintree Web SDK + PayPal JS v5 Checkout with Vault（购买 + 入库）

> 日期：2026-09-11 · 文件：`src/routes/braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase.js`
> 路由：`GET /braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase` · `POST /braintree/server-sdk/api/websdk-jsv5-paypal-vault-with-purchase/transaction`
> 参考：`docs/design/braintree/2026-08-25-design-be-braintree-websdk-jsv5-paypal-onetime.md`（主模板）+ `2026-07-23-design-be-dropin-vault-with-purchase.md`（customer 归属）

## 1. 路由文件形态

**复用 `_factory.js` 的 `createBraintreeRoute`**，与 `websdk-jsv5-paypal-onetime` 完全同构，只改三处业务参数：

```js
const { createBraintreeRoute } = require("./_factory");
const C = require("../../../config/bt-constants");

module.exports = createBraintreeRoute({
  productKey: "websdk-jsv5-paypal-vault-with-purchase",
  view: "braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase",
  clientTokenOptions: ...,
  buildTransaction: ...,
});
```

工厂提供的骨架（**不改动**）：

| 环节 | 工厂行为 |
|------|---------|
| GET | `getGateway('us')` → `clientToken.generate(tokenOpts)` → `res.render(view, { title, provider, sdkVersion, currentProductKey, currentSdkVersion, sidebarProducts, showSidebar, clientToken, defaultAmount, currency })` |
| GET 错误 | `res.status(500).send('Failed to load demo: ' + err.message)` |
| POST body 解构 | `const { nonce, amount, ...extra } = req.body` → `extra` 含 `paymentType` / `currency` / `customerId` / `payerEmail` / `payerPhone` / `payerCountry` |
| 金额规范化 | `parseFloat(amount) > 0 ? parseFloat(amount).toFixed(2) : '10.00'` |
| `buildTransaction` 调用 | `await buildTransaction(nonce, amt, extra)` — **支持 async** |
| 调网关 | `gateway.transaction.sale(params)` |
| 失败 | `res.status(400).json({ error: result.message })` |
| 成功 | `res.json({ transactionId, status, paymentInstrumentType, transaction })` |

> **关键**：`buildTransaction` 需先 `await getGateway().customer.find(customerId)`，所以必须声明为 `async function`。工厂第 62 行是 `await buildTransaction(...)`，天然支持。

## 2. `clientTokenOptions`（BT-2 第一处）

```js
clientTokenOptions: function (req) {
  var currency = req.query.currency || "USD";
  var mid =
    currency === "EUR"
      ? process.env.BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
      : process.env.BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID;
  return mid ? { merchantAccountId: mid } : {};
},
```

- 空值时返回 `{}`，退化为默认 merchant account（`.env` 未配 EUR 时页面仍能打开）
- **不传 `customerId`**：本 demo 的 vault 归属由 `transaction.sale` 决定，clientToken 无需绑定 customer（与 `dropin-vault-return-buyer` 不同）

## 3. `buildTransaction`（核心）

```js
buildTransaction: async function (nonce, amount, extra) {
  var paymentType = extra.paymentType || "";
  var currency    = extra.currency    || "USD";

  // ── 1. find-first：先查 customer 是否存在 ──────────────────────────
  //    debug-log 2026-07-24：无条件用 customer:{id} 会报
  //    "Customer ID has already been taken"
  var customerId = extra.customerId || "demo-cust-" + Date.now();
  var customerExists = false;
  try {
    await getGateway().customer.find(customerId);
    customerExists = true;
  } catch (e) {
    customerExists = false;
  }

  // ── 2. transaction.sale 参数：与 onetime 完全一致 ──────────────────
  var params = {
    amount, paymentMethodNonce: nonce, deviceData: extra.deviceData,
    merchantAccountId: currency === "EUR"
      ? process.env.BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
      : process.env.BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID,
    orderId: "DEMO-BT-VAULTPUR-" + Date.now(),
    customer: {
      firstName: C.BILLING_FIRST_NAME, lastName: C.BILLING_LAST_NAME,
      email: C.BILLING_EMAIL,
      internationalPhone: {
        countryCode: C.COUNTRY_DIAL_MAP[C.BILLING_COUNTRY_CODE] || "1",
        nationalNumber: C.BILLING_PHONE,
      },
    },
    billing:  { /* C.BILLING_* + countryCodeAlpha2 */ },
    shipping: { /* C.SHIPPING_* + shippingMethod + internationalPhone */ },
    taxAmount: C.TAX_AMOUNT, purchaseOrderNumber: C.PURCHASE_ORDER_NUMBER,
    lineItems: [{ name: C.LINE_ITEM_NAME, kind: C.LINE_ITEM_KIND,
                  quantity: C.LINE_ITEM_QUANTITY, unitAmount: amount,
                  totalAmount: amount, description: C.LINE_ITEM_DESCRIPTION,
                  productCode: C.LINE_ITEM_PRODUCT_CODE,
                  commodityCode: C.LINE_ITEM_COMMODITY_CODE,
                  unitOfMeasure: C.LINE_ITEM_UNIT_OF_MEASURE, url: C.LINE_ITEM_URL }],
    descriptor: { name: C.DESCRIPTOR_NAME, phone: C.DESCRIPTOR_PHONE, url: C.DESCRIPTOR_URL },

    // ── 3. 与 onetime 的唯一服务端差异 ────────────────────────────────
    options: {
      submitForSettlement:   true,
      storeInVaultOnSuccess: true,   // ★ Checkout with Vault 服务端开关
    },
  };

  // ── 4. customer 归属分流（★ 与 onetime 的第二处差异）────────────────
  if (customerExists) {
    params.customerId = customerId;      // 老客户：只挂新支付方式
  } else {
    params.customer.id = customerId;     // 新客户：建客户 + 挂支付方式
  }

  // ── 5. PayPal 分支（BT-6）──────────────────────────────────────────
  if (paymentType === "PayPalAccount") {
    params.options.paypal = { description: C.PAYPAL_DESC, customField: C.PAYPAL_FIELD };
    if (extra.payerEmail) params.customer.email = extra.payerEmail;

    var payerPhoneDigits = extra.payerPhone ? String(extra.payerPhone).replace(/\D/g, "") : "";
    if (payerPhoneDigits) {
      var dialCode  = C.COUNTRY_DIAL_MAP[extra.payerCountry] || "1";
      var intlPhone = { countryCode: dialCode, nationalNumber: payerPhoneDigits };
      params.customer.internationalPhone = intlPhone;
      params.shipping.internationalPhone = intlPhone;
    }
  }

  console.log("[websdk-jsv5-paypal-vault-with-purchase] customer exists:", customerExists,
              "customerId:", customerId);
  console.log("[websdk-jsv5-paypal-vault-with-purchase] buildTransaction params:",
              JSON.stringify(params, null, 2));
  return params;
}
```

### 3.1 与 onetime 版的精确 diff（服务端只有 3 处）

| # | 位置 | onetime | 本 demo |
|---|------|---------|---------|
| 1 | 函数签名 | `function (nonce, amount, extra)` | **`async function`**（要 await `customer.find`） |
| 2 | `options` | `{ submitForSettlement: true }` | `{ submitForSettlement: true, storeInVaultOnSuccess: true }` |
| 3 | `customer` 归属 | 恒为 `params.customer = { ... }` | find-first 分流：新客户 `params.customer.id = customerId` / 老客户 `params.customerId = customerId` |
| 4 | `orderId` 前缀 | `DEMO-BT-` | `DEMO-BT-VAULTPUR-` |
| 5 | 入参使用 | 无 `extra.customerId` | 读取 `extra.customerId` |

其余（`billing` / `shipping` / `lineItems` / `descriptor` / `taxAmount` / PayPal 分支）**逐字不变**。

### 3.2 为什么用 `params.customer.id = customerId` 而不是重新赋值整个对象

`params.customer` 已包含 `firstName/lastName/email/internationalPhone`，只需补一个 `id`。**不重新构造对象**，避免漏字段。这与 `dropin-vault-with-purchase` 的写法（构造时就带 `id`）等价但更省 diff。

### 3.3 与 `dropin-vault-with-purchase` 的差异

| 维度 | dropin-vault-with-purchase | 本 demo |
|------|---------------------------|---------|
| `options.storeInVaultOnSuccess` | ✅ | ✅ |
| find-first customer | ✅（`fallbackCustomerId()` 时间戳兜底） | ✅（同思路，默认后缀 `00003`） |
| `deviceData` | ✅（Drop-in dataCollector） | ❌ 无（前端不采集） |
| 客户端 SDK | Drop-in（`dropin.min.js`，自带 PayPal 配置） | v3 组件 + `paypal.Buttons()` |
| Checkout with Vault 触发点 | Drop-in 的 `paypal: { flow: 'checkout', billingAgreementDescription }` 配置 | 前端 `createPayment({ requestBillingAgreement: true })` |

> **共同点（本 demo 存在的意义）**：两条 SDK 路径走**同一个服务端归属逻辑**，因此服务端代码是从 `dropin-vault-with-purchase` 直接搬过来的 —— 这也是为什么 §5 的 R3/R4 待确认项对两个 demo 同时成立。

## 4. API 契约

### `GET /braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase`

| Query | 类型 | 默认 | 说明 |
|-------|------|------|------|
| `currency` | `USD` \| `EUR` | `USD` | 决定 clientToken 的 merchantAccountId |
| `amount` | string | `10.00` | 注入 `window.DEMO.amount` |

渲染变量：`title`（Supabase `display_name`）、`provider='braintree'`、`sdkVersion='server-sdk'`、`currentProductKey`、`currentSdkVersion`、`sidebarProducts`、`showSidebar=true`、`clientToken`、`defaultAmount`、`currency`。

### `POST /braintree/server-sdk/api/websdk-jsv5-paypal-vault-with-purchase/transaction`

**请求：**

```json
{
  "nonce":        "paypal_payer_xxx（必填）",
  "amount":       "10.00",
  "currency":     "USD | EUR",
  "paymentType":  "PayPalAccount",
  "customerId":   "demo-cust-00003",
  "payerEmail":   "buyer@example.com（可选）",
  "payerPhone":   "408-904-7016（可选，带格式）",
  "payerCountry": "US（可选，ISO alpha-2）"
}
```

**响应（成功 200）：**

```json
{
  "transactionId": "abc123",
  "status": "settled | settling | authorized | ...",
  "paymentInstrumentType": "paypal_account",
  "transaction": { "...完整 Braintree transaction 对象..." }
}
```

**响应（失败）：**

| 情况 | 状态码 | Body |
|------|--------|------|
| 缺 `nonce` | 400 | `{ "error": "nonce required" }` |
| 网关拒绝（`result.success === false`） | 400 | `{ "error": "<result.message>" }` |
| 抛异常（网络/参数非法） | 500 | `{ "error": "<err.message>" }` |

> 前端 `submitTransaction` 判断 `data.error` 决定 success / error 样式，与 onetime 一致。

## 5. 数据写入与 Supabase

### 5.1 Braintree 侧写入

| 写入对象 | 触发 | 说明 |
|---------|------|------|
| Transaction | 每次 POST | `amount` / `lineItems` / `descriptor` / `orderId` |
| Customer | `customerId` 不存在时 | `customer.id = 'demo-cust-<suffix>'` |
| PaymentMethod | 每次成功 POST | `storeInVaultOnSuccess` 决定是否入 Vault |
| Billing Agreement | PayPal 侧 | `requestBillingAgreement: true` 决定是否建立 |

**本 demo 无本地数据库写入** —— 所有状态在 Braintree 网关侧。

### 5.2 Supabase `demohub.products` 插入（用户执行）

**第一步：查当前最大 sort_order（`sdk_version = 'server-sdk'` 内）**

```sql
SELECT COALESCE(MAX(sort_order), 0) AS max_sort_order
FROM demohub.products
WHERE provider = 'braintree' AND sdk_version = 'server-sdk';
```

**第二步：插入（把 `<max+1>` 换成上一步的结果 + 1）**

```sql
INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES (
  'braintree',
  'server-sdk',
  'websdk-jsv5-paypal-vault-with-purchase',
  'PayPal Vault (With Purchase)',
  'PayPal JS v5 checkout that charges the buyer and stores the PayPal account in the Vault in one flow (Checkout with Vault)',
  true,
  <max+1>
);
```

**第三步：核对**

```sql
SELECT provider, sdk_version, product_key, display_name, enabled, sort_order
FROM demohub.products
WHERE provider = 'braintree'
ORDER BY sort_order;
```

插入后**重启 demo-hub** 生效（启动时一次性读入内存 Map）。

## 6. 挂载（`src/app.js`，唯一改动的既有文件）

```js
// 在 btSdk 块末尾追加一行
app.use(btSdk, require('./routes/braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase'))
```

## 7. 错误路径清单

| # | 场景 | 表现 | 处理 |
|---|------|------|------|
| 1 | `.env` 缺 `BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID` | `clientTokenOptions` 返回 `{}` → 用默认 account | 页面正常打开 |
| 2 | `customer.find` 抛异常（客户不存在） | `customerExists = false` | 走新客户分支，**不是错误** |
| 3 | `customer.find` 抛异常（网络问题） | 同样 `false` → 走新客户 → `sale` 时可能报 `Customer ID has already been taken` | 兜底：前端显示 error（探针可见） |
| 4 | PayPal 弹窗内取消 | 前端 `onCancel` 拦截，**不发 POST** | 无服务端日志 |
| 5 | `requestBillingAgreement` 被拒（R2） | `createPayment` reject → `onError` | 前端 error 提示 |
| 6 | 电话带格式（`408-904-7016`） | 已剥非数字（BT-6） | 不触发 91626 |
| 7 | 老客户二次支付 | `customerId` 分支 → 只挂新方式 | 不报 `already been taken` |
| 8 | `amount` 非法 | 工厂规范化 → `10.00` | 静默兜底 |

## 8. 已知限制

同 req §4：无 3DS、无 deviceData、不做「从 Vault 扣款」、不做 returning customer / Change payment method、不做 Pay Later 专项。

## 9. 成功标准（后端）

- [ ] `GET` 返回 200 且 HTML 含 `window.DEMO.clientToken`
- [ ] USD 与 EUR 两次 GET 的 `clientToken` 对应不同 merchantAccountId（BT-2）
- [ ] `POST` 成功返回 `transactionId` / `status` / `paymentInstrumentType` / `transaction`
- [ ] `transaction.paypal.implicitlyVaultedPaymentMethodToken` 在响应 JSON 中可读（R1 前端探针依赖）
- [ ] 服务端日志打印 `customer exists: <bool>` 与完整 `params`
- [ ] 老客户（同 `customerId` 二次 POST）不返回 `"Customer ID has already been taken"`
- [ ] Supabase 插入后重启，首页出现 `PayPal Vault (With Purchase)` 卡片
