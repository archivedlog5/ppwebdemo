# CLAUDE.md — Braintree

> 通用规则见 `apps/demo-hub/CLAUDE.md`。
>
> **Symlinks:** `src/public/js/braintree/server-sdk/CLAUDE.md` 和 `src/views/braintree/server-sdk/CLAUDE.md` 均指向本文件，编辑任何 Braintree 文件时都会自动加载。

## ⚠️ Opus 模型限制

**当前 model 为 Opus 时，只允许写 markdown，禁止写任何代码，禁止执行任何代码改动。**

- 允许：创建/编辑 `.md` 文件（需求、设计、计划、todo、进度等文档）
- 禁止：编写或修改任何代码文件（`.js`、`.ejs`、`.ts`、`.css`、`.json`、`.sql` 等）
- 禁止：执行任何代码生成、重构或 bug 修复的代码写入操作
- 需要写代码时：提示用户切换到非 Opus 模型（如 Sonnet）

---

## 核心开发原则（Karpathy）

**1. 先思考，再编码（Think Before Coding）**
不要默默地做假设，不要掩盖困惑。如果需求存在多种解读，应列出来让用户确认，而不是随机选一种就跑。

**2. 简单优先（Simplicity First）**
不写没人要求的抽象层，50行能解决的问题不写200行。避免过度设计。

**3. 精准修改（Surgical Changes）**
只碰需要改的地方，每一行diff都要能追溯到用户的具体需求。不去"顺手"优化不相关的代码，不重构没坏的东西，不动没被要求改的文件。

**4. 目标驱动执行（Goal-Driven Execution）**
在开始写代码之前，先定义"完成"长什么样。要有可验证的成功标准，而不是模糊地开工。

---

## Braintree 专属规则

### 规则 BT-1 — 常量引入方式

路由文件整体引入常量文件，不逐个解构：

```js
const C = require('../../../config/bt-constants')
// 使用：C.BILLING_FIRST_NAME / C.DESCRIPTOR_NAME / C.COUNTRY_DIAL_MAP 等
```

前端 JS（`public/js/`）运行在浏览器，无法 `require()`，同类常量以 `var` 声明在 IIFE 顶部的「常量块」中，与服务端各自维护一份。

---

### 规则 BT-2 — merchantAccountId 必须在两处同时传入

Braintree 3DS 要求：`clientToken.generate` 与 `transaction.sale` 使用的 `merchantAccountId` 必须一致，否则 3DS eligibility 判断会出错。

```js
// GET handler：clientTokenOptions 回调
clientTokenOptions: function (req) {
  var currency = req.query.currency || 'USD'
  var mid = currency === 'EUR'
    ? process.env.BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
    : process.env.BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID
  return mid ? { merchantAccountId: mid } : {}
},

// POST handler：buildTransaction
buildTransaction: function (nonce, amount, extra) {
  var currency = extra.currency || 'USD'
  var params = {
    merchantAccountId: currency === 'EUR'
      ? process.env.BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
      : process.env.BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID,
    ...
  }
}
```

**切换币种必须重新 reload 页面**（GET 重新生成 clientToken），不能只用 `updateConfiguration`。

---

### 规则 BT-3 — Drop-in 卡片：vaultCard: false + CVV 显式声明

Drop-in 配合 3DS 时，`card.vaultCard: false` 是必须的。默认 vault 行为在 3DS + CVV rules 组合下会导致 processor CVV 错误（来源：Braintree 3DS 文档）。

```js
card: {
  vaultCard: false,
  overrides: { fields: { cvv: { placeholder: '•••' } } },
},
```

如需 vault，应在后端 `transaction.sale` 的 `options.storeInVaultOnSuccess: true` 处理，不在 Drop-in 层做。

---

### 规则 BT-4 — Apple Pay：applePaySessionVersion 必须 ≥ 4

要使用 `requiredBillingContactFields`，`applePaySessionVersion` 必须设为 4（Braintree Drop-in 默认是 2）。

```js
applePay: {
  buttonStyle:            'black',  // 'black' | 'white' | 'white-outline'
  applePaySessionVersion: 4,        // v4 才支持 requiredBillingContactFields
  displayName:            MERCHANT_NAME,
  paymentRequest: {
    // countryCode / merchantCapabilities / supportedNetworks 由 Braintree 从 gateway 自动注入，无需手动设置
    currencyCode:                 currentCurrency,
    total: { label: MERCHANT_NAME, amount: currentAmount, type: 'final' },
    requiredBillingContactFields: ['name', 'phone', 'email', 'postalAddress'],
    lineItems: [{ label: PP_ITEM_NAME, amount: currentAmount, type: 'final' }],
  },
},
```

---

### 规则 BT-5 — Apple Pay billingContact 提取与映射

`requestPaymentMethod` 返回的 payload 中，Apple Pay 账单联系方式位于：

```
payload.details.rawPaymentData.billingContact
```

结构：

```js
{
  givenName:          'Cross',
  familyName:         'Wen',
  addressLines:       ['113 street'],   // [0] = streetAddress，[1] = extendedAddress
  locality:           'New York',
  administrativeArea: 'NY',
  postalCode:         '10013',
  countryCode:        'US',
  emailAddress:       '...',            // 若 requiredBillingContactFields 含 email
  phoneNumber:        '...',            // 若 requiredBillingContactFields 含 phone（E.164 格式）
}
```

**前端提取方式：**

```js
var apBillingContact =
  payload.type === 'ApplePayCard' &&
  payload.details &&
  payload.details.rawPaymentData &&
  payload.details.rawPaymentData.billingContact
    ? payload.details.rawPaymentData.billingContact
    : undefined
// 传入 fetch POST body: { ..., apBillingContact }
```

**后端映射规则（`buildTransaction`）：**

```js
if (paymentType === 'ApplePayCard' && extra.apBillingContact) {
  var bc = extra.apBillingContact
  if (bc.givenName || bc.familyName) {
    params.customer.firstName = bc.givenName  || C.BILLING_FIRST_NAME
    params.customer.lastName  = bc.familyName || C.BILLING_LAST_NAME
    params.billing.firstName  = bc.givenName  || C.BILLING_FIRST_NAME
    params.billing.lastName   = bc.familyName || C.BILLING_LAST_NAME
  }
  if (bc.addressLines && bc.addressLines[0]) {
    params.billing.streetAddress   = bc.addressLines[0]
    params.billing.extendedAddress = bc.addressLines[1] || ''
  }
  if (bc.locality)           params.billing.locality           = bc.locality
  if (bc.administrativeArea) params.billing.region             = bc.administrativeArea
  if (bc.postalCode)         params.billing.postalCode         = bc.postalCode
  if (bc.countryCode)        params.billing.countryCodeAlpha2  = bc.countryCode
  if (bc.emailAddress)       params.customer.email             = bc.emailAddress
  if (bc.phoneNumber) {
    var apDialCode = C.COUNTRY_DIAL_MAP[bc.countryCode] || '1'
    params.customer.internationalPhone = {
      countryCode:    apDialCode,
      nationalNumber: bc.phoneNumber.replace(/\D/g, ''),  // 剥非数字；Apple Pay 返回 E.164
    }
  }
}
```

**守卫原则：** 每个字段用 `if (bc.xxx)` 守卫，sandbox 环境 email/phone 可能为空，无值时保持常量默认值。

---

### 规则 BT-6 — PayPal 买家联系方式提取

PayPal `payload.details` 包含：`email`、`phone`、`countryCode`（ISO 3166-1 alpha-2）。

⚠️ `phone` 是**带格式**字符串（实测沙盒返回 `"408-904-7016"`，官方文档示例 `555-867-5309`），**不是**纯数字。Braintree `internationalPhone.nationalNumber` 要求 4-12 位纯数字，直接传原值报 `International phone national number is invalid.`（错误码 91626），必须先剥非数字（与 BT-5 Apple Pay 分支同理）。

```js
// 前端 fetch body
payerEmail:   payload.details && payload.details.email   || undefined,
payerPhone:   payload.details && payload.details.phone   || undefined,
payerCountry: payload.details && payload.details.countryCode || undefined,

// 后端 buildTransaction PayPalAccount 分支
if (extra.payerEmail) params.customer.email = extra.payerEmail
var payerPhoneDigits = extra.payerPhone ? String(extra.payerPhone).replace(/\D/g, '') : ''
if (payerPhoneDigits) {
  var dialCode = C.COUNTRY_DIAL_MAP[extra.payerCountry] || '1'
  var intlPhone = { countryCode: dialCode, nationalNumber: payerPhoneDigits }
  params.customer.internationalPhone = intlPhone
  params.shipping.internationalPhone = intlPhone
}
```

---

### 规则 BT-7 — paymentType 对应表

| `payload.type` | 支付方式 | 后端专属逻辑 |
|---|---|---|
| `CreditCard` | 信用卡 | 无 |
| `PayPalAccount` | PayPal | `options.paypal`；payerEmail/Phone/Country 覆盖 customer |
| `VenmoAccount` | Venmo | `descriptor` 只传 `name`（max 22 chars） |
| `ApplePayCard` | Apple Pay | `apBillingContact` 覆盖 billing + customer |
| `AndroidPayCard` | Google Pay | 无（Braintree 内部用 AndroidPayCard） |

---

### 规则 BT-8 — Hosted Fields 3DS liabilityOk 放行条件

Braintree sandbox 的 `challenge_required` 状态需加入放行，否则 3DS challenge 跑完后误报失败：

```js
function liabilityOk(info) {
  if (!info) return false;
  if (info.liabilityShifted === true) return true;
  var s = info.status || '';
  // challenge_required：sandbox challenge 流程跑完后的常见停留状态（不代表失败）
  if (s === 'authenticate_successful' || s === 'authenticate_attempt_successful' || s === 'challenge_required') return true;
  var e = info.enrolled || '';
  if (e === 'N' || e === 'U' || e === 'B') return true;
  return false;
}
```

**生产环境注意：** 若 `liabilityShifted === false && status === 'challenge_required'`，风险由商户自行判断；sandbox 放行是为了让 demo 跑通完整流程。

---

### 规则 BT-9 — PayPal Returning customer experience（v3 组件）

`websdk-jsv5-paypal-vault-return-buyer` 的实现约束：

- 使用 **One-time Payments flow**（`flow: 'checkout'`），不是 `flow: 'vault'` / Checkout with Vault。
- clientToken 必须带 `customerId`（该 customer 有 vaulted PayPal Billing Agreement）；只有 `returningBuyer` 成立时才带。
- `braintree.paypalCheckout.create({ client, autoSetDataUserIdToken: true })`；**不要**手动设置 `loadPayPalSDK` 的 `dataAttributes: { 'user-id-token': ... }` —— Braintree 文档明确手动设置会关闭 view/edit FI flow（Change payment method）。
- `paypal.Buttons` 只渲染 PayPal 钱包（`fundingSource: FUNDING.PAYPAL`）；Change payment method 链接出现在 PayPal 弹窗内部，不在页面上。
- 服务端 `transaction.sale` 只用一个性 nonce；**不要**加 `storeInVaultOnSuccess`，也**不要**传 `customer` / `customerId`（避免重复入库；交易不关联 Braintree customer）。
- 真实扣款必须锁定 `createOrder` 捕获的 `pendingAmount` / `pendingCurrency`；服务端非法金额返回 400，不静默回落。
- 参考实现：`src/routes/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer.js`。

---

### 文件速查（Braintree 调试）

```
Drop-in UI:
修改 Drop-in 初始化  → src/public/js/braintree/server-sdk/dropin-ui.js（buildDropInOptions）
修改 transaction 参数 → src/routes/braintree/server-sdk/dropin-ui.js（buildTransaction）
修改页面 HTML        → src/views/braintree/server-sdk/dropin-ui.ejs

Hosted Fields:
修改字段/事件/3DS    → src/public/js/braintree/server-sdk/hosted-fields.js
修改 transaction 参数 → src/routes/braintree/server-sdk/hosted-fields.js（buildTransaction）
修改页面 HTML        → src/views/braintree/server-sdk/hosted-fields.ejs

共用:
修改工厂路由逻辑     → src/routes/braintree/server-sdk/_factory.js
修改全局常量         → src/config/bt-constants.js
```
