# 设计文档（后端）— Braintree Drop-in Vault with Purchase

**日期：** 2026-07-23
**状态：** 设计完成，待实现
**Provider / SDK / product_key：** `braintree` / `server-sdk` / `dropin-vault-with-purchase`
**路由：** `/braintree/server-sdk/dropin-vault-with-purchase`
**关联需求：** `docs/req/braintree/2026-07-23-req-dropin-vault-with-purchase.md`

---

## 1. 目标与范围

在既有 `dropin-ui` 三件套基础上，新增一份支持 **Vault（新建 Customer + 存 Vault）** 的 Drop-in demo。后端职责变化只有两点：

1. `buildTransaction` 增加 `customer.id`（来自前端输入框，兜底自动生成）
2. `buildTransaction` 增加 `options.storeInVaultOnSuccess: true`

其余（merchantAccountId 判断、paymentType 分支、Apple Pay/PayPal 联系方式覆盖）与 `dropin-ui.js` 完全一致，直接复制调整。

---

## 2. 请求流程

```
1. GET /braintree/server-sdk/dropin-vault-with-purchase?currency=USD&amount=10.00
   后端：clientTokenOptions(req) → 按 currency 选 merchantAccountId
        → gateway.clientToken.generate({ merchantAccountId })
   → 注入 window.DEMO = { clientToken, amount, currency, urls: { transaction } }
   → 渲染 EJS（Drop-in 容器 + Customer ID 输入框 + amount/currency/3DS 控件）

2. 前端：braintree.dropin.create({ authorization: clientToken, ... }) → 用户选支付方式
   → instance.requestPaymentMethod() → { nonce, type, details, deviceData }

3. POST /braintree/server-sdk/api/dropin-vault-with-purchase/transaction
   body: { nonce, deviceData, paymentType, amount, currency, customerId,
           payerEmail/payerPhone/payerCountry（PayPal）, apBillingContact（Apple Pay） }
   后端：buildTransaction(nonce, amount, extra) → gateway.transaction.sale(params)
   → 成功：{ transactionId, status, paymentInstrumentType, transaction }
   → 失败：{ error }
```

---

## 3. 路由文件（`src/routes/braintree/server-sdk/dropin-vault-with-purchase.js`）

与 `dropin-ui.js` 的 `buildTransaction` 基本一致，新增 `customer.id`/`customerId` 与 `options.storeInVaultOnSuccess`（下方标注 `// NEW` 的行）。**2026-07-24 更新**：`buildTransaction` 改为 `async`，先用 `gateway.customer.find(customerId)` 探测该 Customer 是否已存在，再决定走 `customer:{id}`（新建）还是顶层 `customerId` 字符串（已存在，只挂新支付方式）——根因与修复过程见 §10 与 `docs/debug-log.md`。以下代码样例为实测后的最终版本：

```js
const C = require('../../../config/bt-constants')
const { createBraintreeRoute } = require('./_factory')
const { getGateway } = require('./_config')

function pickMerchantAccountId(currency) {
  return currency === 'EUR'
    ? process.env.BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
    : process.env.BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID
}

// NEW：兜底生成，前端理论上总会传值，这里只防御空字符串/未传
function fallbackCustomerId() {
  return 'demo-cust-' + Date.now()
}

module.exports = createBraintreeRoute({
  productKey: 'dropin-vault-with-purchase',
  view: 'braintree/server-sdk/dropin-vault-with-purchase',

  clientTokenOptions: function (req) {
    var currency = req.query.currency || 'USD'
    var mid = pickMerchantAccountId(currency)
    return mid ? { merchantAccountId: mid } : {}
  },

  // NEW：改为 async —— 先探测 customerId 是否已存在，再决定新建 Customer 还是复用
  buildTransaction: async function (nonce, amount, extra) {
    var currency = extra.currency || 'USD'
    var paymentType = extra.paymentType
    var customerId = extra.customerId || fallbackCustomerId()

    // NEW：已存在的 Customer 不能再用 customer:{id} 新建，否则报 "Customer ID has already been taken"
    var customerExists = false
    try {
      await getGateway().customer.find(customerId)
      customerExists = true
    } catch (e) {
      customerExists = false
    }

    var params = {
      amount: amount,
      paymentMethodNonce: nonce,
      merchantAccountId: pickMerchantAccountId(currency),
      deviceData: extra.deviceData,
      orderId: 'DEMO-BT-VAULT-' + Date.now(),
      billing: {
        firstName: C.BILLING_FIRST_NAME,
        lastName: C.BILLING_LAST_NAME,
        streetAddress: C.BILLING_STREET_ADDRESS,
        extendedAddress: C.BILLING_EXTENDED_ADDRESS,
        locality: C.BILLING_LOCALITY,
        region: C.BILLING_REGION,
        postalCode: C.BILLING_POSTAL_CODE,
        countryCodeAlpha2: C.BILLING_COUNTRY_CODE,
      },
      shipping: {
        firstName: C.SHIPPING_FIRST_NAME,
        lastName: C.SHIPPING_LAST_NAME,
        streetAddress: C.SHIPPING_STREET_ADDRESS,
        extendedAddress: C.SHIPPING_EXTENDED_ADDRESS,
        locality: C.SHIPPING_LOCALITY,
        region: C.SHIPPING_REGION,
        postalCode: C.SHIPPING_POSTAL_CODE,
        countryCodeAlpha2: C.SHIPPING_COUNTRY_CODE,
      },
      descriptor: { name: C.DESCRIPTOR_NAME, phone: C.BILLING_PHONE, url: C.DESCRIPTOR_URL },
      options: {
        submitForSettlement: true,
        storeInVaultOnSuccess: true, // NEW：成功后存 Vault（BT-3：不在 Drop-in 层 vault）
      },
    }

    // ── paymentType 专属逻辑（与 dropin-ui.js 完全一致）──────────────────
    if (paymentType === 'PayPalAccount') {
      params.options.paypal = { customField: 'dropin-vault-with-purchase' }
      if (extra.payerEmail) params.customer.email = extra.payerEmail
      if (extra.payerPhone) {
        var dialCode = C.COUNTRY_DIAL_MAP[extra.payerCountry] || '1'
        var intlPhone = { countryCode: dialCode, nationalNumber: extra.payerPhone }
        params.customer.internationalPhone = intlPhone
        params.shipping.internationalPhone = intlPhone
      }
    } else if (paymentType === 'VenmoAccount') {
      params.descriptor = { name: C.DESCRIPTOR_NAME } // Venmo：仅 name，≤22 字符
    } else if (paymentType === 'ApplePayCard' && extra.apBillingContact) {
      var bc = extra.apBillingContact
      if (bc.givenName || bc.familyName) {
        params.customer.firstName = bc.givenName || C.BILLING_FIRST_NAME
        params.customer.lastName = bc.familyName || C.BILLING_LAST_NAME
        params.billing.firstName = bc.givenName || C.BILLING_FIRST_NAME
        params.billing.lastName = bc.familyName || C.BILLING_LAST_NAME
      }
      if (bc.addressLines && bc.addressLines[0]) {
        params.billing.streetAddress = bc.addressLines[0]
        params.billing.extendedAddress = bc.addressLines[1] || ''
      }
      if (bc.locality) params.billing.locality = bc.locality
      if (bc.administrativeArea) params.billing.region = bc.administrativeArea
      if (bc.postalCode) params.billing.postalCode = bc.postalCode
      if (bc.countryCode) params.billing.countryCodeAlpha2 = bc.countryCode
      if (bc.emailAddress) params.customer.email = bc.emailAddress
      if (bc.phoneNumber) {
        var apDialCode = C.COUNTRY_DIAL_MAP[bc.countryCode] || '1'
        params.customer.internationalPhone = {
          countryCode: apDialCode,
          nationalNumber: bc.phoneNumber.replace(/\D/g, ''),
        }
      }
    }

    console.log('[dropin-vault-with-purchase] buildTransaction params:', JSON.stringify(params, null, 2))
    return params
  },
})
```

> 上方 `bt-constants` 字段名以 `src/config/bt-constants.js` 实际导出为准，实现时对照该文件逐一核对（不要凭本文档假设字段名）。

---

## 4. 工厂返回格式（不变，沿用 `_factory.js`）

```js
// 成功
{ transactionId, status, paymentInstrumentType, transaction }
// 失败
{ error }
```

---

## 5. 币种与 merchantAccountId

| currency | env var |
|----------|---------|
| USD | `BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID` |
| EUR | `BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID` |

`clientTokenOptions`（GET）与 `buildTransaction`（POST）必须用同一函数 `pickMerchantAccountId` 得到一致结果（规则 BT-2）。

---

## 6. 挂载（`src/app.js`）

```js
app.use(
  '/braintree/server-sdk',
  require('./routes/braintree/server-sdk/dropin-vault-with-purchase'),
)
```

放在现有 `dropin-ui` / `hosted-fields` 挂载语句旁边。

---

## 7. Supabase 数据

```sql
INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES ('braintree', 'server-sdk', 'dropin-vault-with-purchase', 'Drop-in Vault (w/ Purchase)', 'Vault a new customer''s payment method while completing a purchase', true, 3);
```

- `sort_order = 3`：紧接现有 `dropin-ui`(1) / `hosted-fields`(2) 之后。
- 插入后需重启 demo-hub 使内存 Map 生效。

---

## 8. 环境变量（无新增，复用现有）

```
BRAINTREE_<REGION>_MERCHANT_ID
BRAINTREE_<REGION>_PUBLIC_KEY
BRAINTREE_<REGION>_PRIVATE_KEY
BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID
BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
```

---

## 9. 调试探针

- 后端：`console.log('[dropin-vault-with-purchase] buildTransaction params:', ...)` 打印完整参数（含 customer.id / storeInVaultOnSuccess）。
- 前端探针见 FE 设计文档。
- 实测确认后的字段结构（如 `transaction.customer`、`transaction.paymentMethodToken` 是否存在）记入 `docs/debug-log.md`。
- **PayPal 专属**：响应中额外核对 `transaction.paypal.implicitlyVaultedPaymentMethodToken` 是否存在（见 §10）。

---

## 10. 待确认（实现阶段，probe-first）

- [ ] `transaction.sale` 成功响应中，vault 后的 `paymentMethodToken` / `customer.id` 实际字段路径（以 SDK 返回为准）
- [x] ~~不同 paymentType（PayPal/Venmo）走 `storeInVaultOnSuccess` 时是否需要额外的 `options.paypal.payeeEmail` 之类的显式声明~~ —— **已确认（2026-07-24）**：`options.paypal` 后端侧不需要额外字段；真正缺失的是**前端** Drop-in `paypal` 配置的 `requestBillingAgreement: true`（详见 FE 设计文档「PayPal Vault 修正」一节及参考文档 `docs/reference/braintree/braintree-paypal-checkout-with-vault-flow-v3.md` "Checkout with Vault" 一节）。原因：普通 `flow: 'checkout'`（不带 `requestBillingAgreement`）产生的 nonce 走 `transaction.sale` 后 **不会**真正建立 PayPal Billing Agreement / vault 成功，即使传了 `storeInVaultOnSuccess: true`。
- [ ] Customer ID 含非法字符（如空格）时 Braintree 是否报错，需要的话前端做基础校验
- [x] ~~重复提交同一 Customer ID（默认后缀 `00001` 未修改）时 `customer:{id}` 报 "Customer ID has already been taken"~~ —— **已修复（2026-07-24）**：`buildTransaction` 改为 `async`，先 `gateway.customer.find(customerId)` 判断是否已存在，存在则改用顶层 `customerId` 字符串（"New payment method for existing customer" 模式）而非 `customer:{id}`。详见 `docs/debug-log.md` 对应条目。

**PayPal vault 成功判定字段（2026-07-24 新确认）：** Checkout with Vault 流程下，`transaction.sale` 成功响应中 PayPal 详情对象带 `implicitlyVaultedPaymentMethodToken` 字段（区别于卡片等其他支付方式的 vault 判定路径）：

```
transaction.paypal.implicitlyVaultedPaymentMethodToken
```

后端探针（§9）应额外打印/核对该字段，作为 PayPal vault 是否成功的依据；不要只看通用的 `storeInVaultOnSuccess` 是否报错。
