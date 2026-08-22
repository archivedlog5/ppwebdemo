# 后端设计 — Braintree Hosted Fields Vault without Purchase（+ 卡验证）

> 日期：2026-08-22 · demo-hub · provider=braintree · sdk_version=server-sdk · product_key=hosted-fields-vault-without-purchase
> 上游需求：`docs/req/braintree/2026-08-22-req-hosted-fields-vault-without-purchase.md`
> 文件：`apps/demo-hub/src/routes/braintree/server-sdk/hosted-fields-vault-without-purchase.js`（自定义路由，不用工厂）

## 0. 一句话

后端 = `dropin-vault-without-purchase.js` 的 find-first + `paymentMethod.create` + `verifyCard` 段，**砍掉所有钱包分支**（Hosted Fields 只有信用卡，`paymentType` 恒 `'CreditCard'`），GET 端不注入金额。

## 1. 为什么不用 `_factory.js`

`createBraintreeRoute` 的 POST handler 硬编码 `gateway.transaction.sale(params)`。本 demo **不下单**，走 `customer.create` + `paymentMethod.create`，语义完全不同（同 `dropin-vault-without-purchase` 的判断）。因此用自定义 Router，自带 GET + POST，手动复用 `getGateway`（`./_config`）/ `getProduct` / `getProviderProducts` / `C = bt-constants`。

## 2. 路由结构

```
GET  /braintree/server-sdk/hosted-fields-vault-without-purchase
POST /braintree/server-sdk/api/hosted-fields-vault-without-purchase/vault
```

### 2.1 GET handler

```js
const PRODUCT_KEY = 'hosted-fields-vault-without-purchase'
function pickMerchantAccountId(currency) {
  return currency === 'EUR'
    ? process.env.BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
    : process.env.BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID
}

// GET
const currency = SUPPORTED.indexOf(req.query.currency) !== -1 ? req.query.currency : 'USD'
const mid = pickMerchantAccountId(currency)
const clientToken = (await getGateway().clientToken.generate(mid ? { merchantAccountId: mid } : {})).clientToken
res.render('braintree/server-sdk/hosted-fields-vault-without-purchase', {
  title, provider: 'braintree', sdkVersion: 'server-sdk',
  currentProductKey: PRODUCT_KEY, currentSdkVersion: 'server-sdk',
  sidebarProducts, showSidebar: true,
  clientToken, currency,
  // 注意：不注入 defaultAmount（无金额 UI）
})
```

> **F5 取舍（clientToken 不带 customerId）**：沿用 dropin 版——`clientToken.generate` 不传 `customerId`，Hosted Fields 始终是「全新录入」界面。已存客户「看到并复用已 vault 方式」属 `-return` 类 demo，不在本次范围。

### 2.2 POST `/vault` handler

**入参（req.body）：**

| 字段 | 说明 |
|---|---|
| `nonce` | Hosted Fields `tokenize`（或 3DS 后）返回的 nonce（必填） |
| `deviceData` | dataCollector 设备数据（风控） |
| `currency` | USD / EUR（决定 mid） |
| `customerId` | `demo-cust-` + 后缀 |
| `paymentType` | 恒 `'CreditCard'`（前端固定发送；后端仍校验，非卡不 verify） |
| `threeDSecure` | 3DS 结果对象（开启时），仅探针/日志用；nonce 已是 3DS nonce |

**处理流程（相较 dropin 版删掉 PayPal/ApplePay 联系方式覆盖）：**

```js
const { nonce, deviceData, currency, customerId, paymentType } = req.body
if (!nonce)      return res.status(400).json({ error: 'nonce required' })

const mid = pickMerchantAccountId(currency || 'USD')

// 1. 后缀兜底：空/纯空白 → 生成 fallback id
let custId = (customerId && customerId.trim() && customerId.trim() !== 'demo-cust-')
  ? customerId.trim()
  : ('demo-cust-' + Date.now())

// 2. find-first
let customerExists = false
try { await getGateway().customer.find(custId); customerExists = true }
catch (e) { customerExists = false }

// 3. 新客户 → 只建资料（不带 nonce，verifyCard 统一放 paymentMethod.create）
if (!customerExists) {
  const cr = await getGateway().customer.create({
    id: custId,
    firstName: C.BILLING_FIRST_NAME,
    lastName:  C.BILLING_LAST_NAME,
    email:     C.BILLING_EMAIL,
    internationalPhone: {
      countryCode:    C.COUNTRY_DIAL_MAP[C.BILLING_COUNTRY_CODE] || '1',
      nationalNumber: C.BILLING_PHONE,
    },
  })
  if (!cr.success) return res.status(400).json({ error: cr.message })
}

// 4. 卡验证：Hosted Fields 仅卡片 → 恒 true（仍保留守卫以防前端异常传值）
const CARD_BACKED = ['CreditCard', 'ApplePayCard', 'AndroidPayCard']
const verifyCard = CARD_BACKED.indexOf(paymentType || 'CreditCard') !== -1

// 5. 入库 + 验证
const result = await getGateway().paymentMethod.create({
  customerId: custId,
  paymentMethodNonce: nonce,
  deviceData,
  options: {
    verifyCard,                            // true
    verificationMerchantAccountId: mid,    // BT-2 一致性
    makeDefault: true,
  },
  billingAddress: {
    firstName: C.BILLING_FIRST_NAME, lastName: C.BILLING_LAST_NAME,
    streetAddress: C.STREET_ADDRESS, locality: C.LOCALITY,
    region: C.REGION, postalCode: C.POSTAL_CODE, countryCodeAlpha2: C.BILLING_COUNTRY_CODE,
  },
})

// 6. 结果
if (!result.success) {
  return res.status(400).json({
    error: result.message,
    verification: result.verification || (result.paymentMethod && result.paymentMethod.verification),
  })
}
const pm = result.paymentMethod
res.json({
  token:         pm.token,
  paymentType:   'CreditCard',
  customerId:    custId,
  customerCreated: !customerExists,
  imageUrl:      pm.imageUrl,
  cardType:      pm.cardType,
  last4:         pm.last4,
  verification:  pm.verification,  // status / processorResponseCode / processorResponseText / cvvResponseCode / avs*
  paymentMethod: pm,               // 完整对象，前端 inspect + showResponseData
})
```

**要点：**
- `options.verifyCard` 是 `paymentMethod.create` 顶层 `options` 字段（不是 `creditCard.options` 嵌套——那是 `customer.create` 带 nonce 时的写法）。本 demo customer 与 paymentMethod 分两步建，避免嵌套差异。
- `verificationAmount`：不显式指定，gateway 自动 $0/$1。
- **失败卡不入库**：`verifyCard: true` 时验证失败的卡不会存进 Vault（Braintree 行为），`result.success=false` 且 `result.verification` 带原因——正是本 demo 要展示的「先验证、再入库」。
- billingAddress 用于 AVS 校验；`postalCode` 建议随 tokenize 从 Hosted Fields `postalCode` 字段传入以贴近真实（本 demo 用 `C.*` 常量简化，FE 设计说明取舍）。

## 3. 相较 dropin-vault-without-purchase 删除的部分

- **无** PayPal `payerEmail/payerPhone/payerCountry` 覆盖（BT-6）。
- **无** Apple Pay `apBillingContact` 覆盖（BT-5）。
- **无** `CARD_BACKED` 的非卡分支实际触发（Hosted Fields 只发 `CreditCard`；守卫保留仅为健壮性）。
- **无** 金额相关字段。

## 4. 验证结果对象字段（前端展示用）

来自 `result.paymentMethod.verification`（成功）或 `result.verification`（失败）：

| 字段 | 含义 |
|---|---|
| `status` | `verified` / `processor_declined` / `gateway_rejected` |
| `processorResponseCode` | 处理器响应码（`1000` approved / `2000` declined 等） |
| `processorResponseText` | 处理器响应文本（`Approved` / `Do Not Honor`） |
| `cvvResponseCode` | CVV 校验结果 |
| `avsPostalCodeResponseCode` / `avsStreetAddressResponseCode` | AVS 结果 |
| `gatewayRejectionReason` | status=gateway_rejected 时（如 `cvv`） |

## 5. 探针（Inspect/Probe，记入 debug-log）

| 探针 | 目的 |
|---|---|
| `customer.find` 结果 / 异常 | 确认 find-first 分支 |
| `customer.create` result | 新客户创建成功与否 |
| `paymentMethod.create` result | **重点**：确认 `verification` 结构、成功/失败对象差异 |
| 验证失败卡的 `result.verification` | 确认 `status` / `processorResponseCode` / `gatewayRejectionReason` 取值 |
| 3DS nonce 是否被 `verifyCard` 二次验证 | 确认 3DS 与卡验证正交、均执行、无冲突 |

## 6. 环境变量

沿用现有（`_config.js` 的 `getGateway()` 提供凭证）：
- `BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID`
- `BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID`

## 7. Supabase 产品行（SQL，第 1.5 条）

```sql
INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES ('braintree', 'server-sdk', 'hosted-fields-vault-without-purchase', 'Hosted Fields Vault (No Purchase)', 'Custom card fields (PCI SAQ A) that vault a new customer''s card with card verification — no purchase', true, 8);
```

> `sort_order = 8`（**执行前确认现有行 sort_order 避免撞号**，1..7 视现状）。执行后重启 demo-hub（启动时读一次缓存）。**⏳ 待用户手动执行。**
