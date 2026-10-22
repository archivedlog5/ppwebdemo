# 后端设计 — Braintree Web SDK + PayPal JS v5 Returning Customer Experience（回头买家）

> 日期：2026-10-20 · 文件：`src/routes/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer.js`
> 路由：`GET /braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer` · `POST /braintree/server-sdk/api/websdk-jsv5-paypal-vault-return-buyer/transaction`
> 参考：`docs/design/braintree/2026-08-25-design-be-braintree-websdk-jsv5-paypal-onetime.md`（主模板）+ `2026-08-21-design-be-dropin-vault-return-buyer.md`（find-first / customer 状态）

## 1. 路由清单

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer` | `customer.find('demo-cust-00008')` → 判断 vaulted PayPal → 生成 clientToken（带 customerId）→ 渲染 EJS |
| POST | `/braintree/server-sdk/api/websdk-jsv5-paypal-vault-return-buyer/transaction` | nonce + amount + currency → `transaction.sale` → 返回结果 JSON |

挂载方式（`app.js` server-sdk 块，`websdk-jsv5-paypal-vault-with-purchase` 之后）：

```js
app.use(btSdk, require('./routes/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer'))
```

## 2. 为什么不用工厂（`createBraintreeRoute`）

`_factory.js` 的 `clientTokenOptions(req)` 是**同步**回调，无法在 GET 里 `await customer.find()` 判断客户是否存在 / 是否有 vaulted PayPal。本 demo 的 clientToken **必须按条件带 customerId**（只有 returning buyer 才带），因此用**自定义路由**，结构与 `dropin-vault-return-buyer.js` 同构：

| 项 | 工厂（onetime） | 本 demo（自定义） |
|----|----------------|-------------------|
| GET clientToken | 固定 `clientTokenOptions` | 先 `customer.find` → 条件带 `customerId` |
| GET 渲染变量 | 固定字段 | 额外 `customerId / customerExists / returningBuyer / vaultedPaypalEmail / vaultedPayerId` |
| POST | 工厂 `transaction` | 手写 `transaction`（与工厂语义相同） |
| 业务调用 | `transaction.sale` | `transaction.sale`（不传 customer / customerId / storeInVaultOnSuccess） |

## 3. 常量与配置

### 3.1 路由文件常量

```js
const PROVIDER = 'braintree'
const SDK_VERSION = 'server-sdk'
const PRODUCT_KEY = 'websdk-jsv5-paypal-vault-return-buyer'
const DEMO_CUSTOMER_ID = 'demo-cust-00008'   // 用户指定，固定只读
const DEFAULT_AMOUNT = '10.00'
```

### 3.2 `src/config/bt-constants.js`（BT-1，整体引入）

```js
const C = require('../../../config/bt-constants')
```

| 常量 | 用途 |
|------|------|
| `BILLING_*` | `billing` 默认账单信息 |
| `SHIPPING_*` | `shipping` 默认收货信息 |
| `COUNTRY_DIAL_MAP` | 国家 → 国际区号（payerPhone 转换） |
| `TAX_AMOUNT` / `PURCHASE_ORDER_NUMBER` | Level 2 数据 |
| `LINE_ITEM_*` | lineItems（unitAmount/totalAmount 动态取 amount） |
| `DESCRIPTOR_*` | descriptor |
| `PAYPAL_DESC` / `PAYPAL_FIELD` | `options.paypal.description` / `customField` |
| `SHIPPING_METHOD` | `shipping.shippingMethod` |

### 3.3 环境变量

| 变量 | 用途 |
|------|------|
| `BRAINTREE_US_MERCHANT_ID` / `BRAINTREE_US_PUBLIC_KEY` / `BRAINTREE_US_PRIVATE_KEY` | US 区域网关凭据（`_config.js` 懒加载） |
| `BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID` | USD merchantAccountId |
| `BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID` | EUR merchantAccountId |

无需新增 env。

## 4. GET handler

### 4.1 逻辑

```js
router.get(`/${PRODUCT_KEY}`, async (req, res) => {
  try {
    const gateway = getGateway()
    const currency = req.query.currency === 'EUR' ? 'EUR' : 'USD'
    const mid = currency === 'EUR'
      ? process.env.BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
      : process.env.BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID

    // ── 1. find-first：客户 + vaulted PayPal 状态 ──────────────────────
    let customer = null
    try {
      customer = await gateway.customer.find(DEMO_CUSTOMER_ID)
    } catch (e) {
      // customer.find 不存在时抛异常（不是 success:false），降级为「无客户」
      console.log(`[${PRODUCT_KEY}] customer.find failed:`, e.message)
    }

    const paypalAccounts = (customer && customer.paypalAccounts) || []
    const activePaypal = paypalAccounts.filter(function (pm) {
      return !pm.revokedAt && pm.billingAgreementId
    })
    // 优先 default；否则取第一个 active 的 PayPalAccount
    const vaultedPaypal = activePaypal.find(function (pm) { return pm.default }) || activePaypal[0] || null
    const returningBuyer = !!(customer && vaultedPaypal)

    // ── 2. clientToken：只有 returningBuyer 才带 customerId ────────────
    const tokenOpts = mid ? { merchantAccountId: mid } : {}
    if (returningBuyer) tokenOpts.customerId = DEMO_CUSTOMER_ID

    const { clientToken } = await gateway.clientToken.generate(tokenOpts)
    const product = getProduct(PROVIDER, SDK_VERSION, PRODUCT_KEY)

    console.log(`[${PRODUCT_KEY}] customerExists:`, !!customer, 'returningBuyer:', returningBuyer)
    console.log(`[${PRODUCT_KEY}] clientToken opts:`, JSON.stringify({
      merchantAccountId: tokenOpts.merchantAccountId,
      customerId: tokenOpts.customerId,
    }))
    if (vaultedPaypal) {
      console.log(`[${PRODUCT_KEY}] vaultedPaypal:`, vaultedPaypal.email, vaultedPaypal.payerId)
    }

    // GET amount 也做正数校验；非法值回落默认金额
    const amountQuery = parseFloat(req.query.amount)
    const defaultAmount = isFinite(amountQuery) && amountQuery > 0
      ? amountQuery.toFixed(2)
      : DEFAULT_AMOUNT

    res.render('braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer', {
      title: product?.displayName ?? PRODUCT_KEY,
      provider: PROVIDER,
      sdkVersion: SDK_VERSION,
      currentProductKey: PRODUCT_KEY,
      currentSdkVersion: SDK_VERSION,
      sidebarProducts: getProviderProducts(PROVIDER),
      showSidebar: true,
      clientToken,
      defaultAmount,
      currency,
      customerId: DEMO_CUSTOMER_ID,
      customerExists: !!customer,
      returningBuyer,
      vaultedPaypalEmail: (vaultedPaypal && vaultedPaypal.email) || '',
      vaultedPayerId: (vaultedPaypal && vaultedPaypal.payerId) || '',
    })
  } catch (err) {
    console.error(`[braintree/${PRODUCT_KEY}] GET error:`, err.message)
    res.status(500).send('Failed to load demo: ' + err.message)
  }
})
```

### 4.2 渲染变量

| 变量 | 类型 | 说明 |
|------|------|------|
| `title` | string | Supabase `display_name`（`PayPal Vault (Returning Buyer)`） |
| `provider` / `sdkVersion` / `currentProductKey` / `currentSdkVersion` | string | 布局/侧栏用 |
| `sidebarProducts` / `showSidebar` | array / bool | 侧栏 |
| `clientToken` | string | 条件带 `customerId` |
| `defaultAmount` | string | `req.query.amount` 正数校验后 `toFixed(2)`；非法/缺失回落 `10.00` |
| `currency` | `'USD' \| 'EUR'` | 视图控件选中项 |
| `customerId` | string | 固定 `demo-cust-00008`，状态卡展示 |
| `customerExists` | bool | EJS 警告文案分支 |
| `returningBuyer` | bool | 状态卡 vs 警告；`window.DEMO.returningBuyer` |
| `vaultedPaypalEmail` | string | 状态卡展示，空字符串表示无 |
| `vaultedPayerId` | string | 状态卡展示，空字符串表示无 |

### 4.3 降级行为

| 情况 | `returningBuyer` | clientToken | 页面 |
|------|------------------|-------------|------|
| 客户存在 + 有 active PayPal BA | `true` | 带 `customerId` | 状态卡 + 正常返回买手体验 |
| 客户存在 + 无 PayPal BA | `false` | 不带 `customerId` | 警告 + 按钮仍走普通 one-time |
| 客户不存在 | `false` | 不带 `customerId` | 警告（含 customer not found）+ 按钮仍走普通 one-time |

> 页面永远不因为 customer 不存在而 500；只有 `clientToken.generate` / `customer.find` 之外的网关异常才 500。

## 5. POST handler

### 5.1 请求体

```json
{
  "nonce":        "tokenize 返回的 payment method nonce（必填）",
  "paymentType":  "payload.type（恒为 PayPalAccount）",
  "amount":       "字符串金额",
  "currency":     "USD | EUR",
  "payerEmail":   "payload.details.email（可选，仅日志）",
  "payerPhone":   "payload.details.phone（可选，带格式）",
  "payerCountry": "payload.details.countryCode（可选，ISO alpha-2）"
}
```

**不传 `customerId`**：本 demo 的客户是服务端固定常量 `DEMO_CUSTOMER_ID`，GET 阶段已决定 clientToken；POST 无需客户端再传。

### 5.2 handler

```js
router.post(`/api/${PRODUCT_KEY}/transaction`, async (req, res) => {
  try {
    const { nonce, amount, ...extra } = req.body
    if (!nonce) return res.status(400).json({ error: 'nonce required' })

    // 真实扣款 demo：非法金额直接 400，不静默回落（避免与 PayPal 批准金额不一致）
    const parsedAmount = parseFloat(amount)
    if (!isFinite(parsedAmount) || parsedAmount <= 0) {
      return res.status(400).json({ error: 'invalid amount' })
    }
    const amt = parsedAmount.toFixed(2)

    console.log(`[${PRODUCT_KEY}] POST input:`, JSON.stringify({
      paymentType: extra.paymentType,
      currency: extra.currency,
      amount: amt,
      payerPhoneProvided: !!extra.payerPhone,
    }))

    const gateway = getGateway()
    const params = buildTransaction(nonce, amt, extra)

    const result = await gateway.transaction.sale(params)
    if (!result.success) {
      console.log(`[${PRODUCT_KEY}] sale failed:`, result.success, result.message)
      return res.status(400).json({ error: result.message })
    }

    const tx = result.transaction
    res.json({
      transactionId: tx.id,
      status: tx.status,
      paymentInstrumentType: tx.paymentInstrumentType,
      transaction: tx,
    })
  } catch (err) {
    console.error(`[braintree/${PRODUCT_KEY}] transaction error:`, err.message)
    res.status(500).json({ error: err.message })
  }
})
```

## 6. `buildTransaction(nonce, amount, extra)`

```js
function buildTransaction(nonce, amount, extra) {
  var paymentType = extra.paymentType || ''
  var currency    = extra.currency    || 'USD'

  var params = {
    amount:             amount,
    paymentMethodNonce: nonce,
    merchantAccountId:
      currency === 'EUR'
        ? process.env.BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
        : process.env.BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID,
    orderId: 'DEMO-BT-VAULTRET-' + Date.now(),
    billing: {
      firstName:         C.BILLING_FIRST_NAME,
      lastName:          C.BILLING_LAST_NAME,
      streetAddress:     C.BILLING_STREET_ADDRESS,
      extendedAddress:   C.BILLING_EXTENDED_ADDRESS,
      locality:          C.BILLING_LOCALITY,
      region:            C.BILLING_REGION,
      postalCode:        C.BILLING_POSTAL_CODE,
      countryCodeAlpha2: C.BILLING_COUNTRY_CODE,
    },
    shipping: {
      firstName:         C.SHIPPING_FIRST_NAME,
      lastName:          C.SHIPPING_LAST_NAME,
      streetAddress:     C.SHIPPING_STREET_ADDRESS,
      extendedAddress:   C.SHIPPING_EXTENDED_ADDRESS,
      locality:          C.SHIPPING_LOCALITY,
      region:            C.SHIPPING_REGION,
      postalCode:        C.SHIPPING_POSTAL_CODE,
      countryCodeAlpha2: C.SHIPPING_COUNTRY_CODE,
      shippingMethod:    C.SHIPPING_METHOD,
    },
    taxAmount:           C.TAX_AMOUNT,
    purchaseOrderNumber: C.PURCHASE_ORDER_NUMBER,
    lineItems: [{
      name:          C.LINE_ITEM_NAME,
      kind:          C.LINE_ITEM_KIND,
      quantity:      C.LINE_ITEM_QUANTITY,
      unitAmount:    amount,
      totalAmount:   amount,
      description:   C.LINE_ITEM_DESCRIPTION,
      productCode:   C.LINE_ITEM_PRODUCT_CODE,
      commodityCode: C.LINE_ITEM_COMMODITY_CODE,
      unitOfMeasure: C.LINE_ITEM_UNIT_OF_MEASURE,
      url:           C.LINE_ITEM_URL,
    }],
    descriptor: {
      name:  C.DESCRIPTOR_NAME,
      phone: C.DESCRIPTOR_PHONE,
      url:   C.DESCRIPTOR_URL,
    },
    options: {
      submitForSettlement: true,
      // ❌ 不设 storeInVaultOnSuccess：账号已在 Vault，repeat purchase 不应重复入库
    },
  }

  // ── PayPalAccount 分支（BT-6）────────────────────────────────────────
  if (paymentType === 'PayPalAccount') {
    params.options.paypal = {
      description: C.PAYPAL_DESC,
      customField: C.PAYPAL_FIELD,
    }

    // payerPhone 是带格式字符串（如 "408-904-7016"），必须剥非数字，否则报 91626
    var payerPhoneDigits = extra.payerPhone
      ? String(extra.payerPhone).replace(/\D/g, '')
      : ''
    if (payerPhoneDigits) {
      var dialCode = C.COUNTRY_DIAL_MAP[extra.payerCountry] || '1'
      params.shipping.internationalPhone = {
        countryCode:    dialCode,
        nationalNumber: payerPhoneDigits,
      }
    }

    // payerEmail 仅用于日志（不覆盖 customer —— 本 demo 不传 customer/customerId）
    if (extra.payerEmail) {
      console.log(`[${PRODUCT_KEY}] payerEmail:`, extra.payerEmail)
    }
  }

  console.log(`[${PRODUCT_KEY}] buildTransaction params:`, JSON.stringify(params, null, 2))
  return params
}
```

### 6.1 与 onetime 服务端的精确差异

| # | onetime | 本 demo |
|---|---------|---------|
| 1 | `customer: { firstName, lastName, email, internationalPhone }` | **不传 `customer`**（避免创建/更新客户） |
| 2 | 无 `customerId` | **也不传 `customerId`**（避免 nonce 再次挂客户/重复入库） |
| 3 | `options` 只有 `submitForSettlement` | 相同（**不加** `storeInVaultOnSuccess`） |
| 4 | `orderId` 前缀 `DEMO-BT-` | `DEMO-BT-VAULTRET-` |
| 5 | `shipping.internationalPhone` 来自 `C.BILLING_PHONE` | 若 `payerPhone` 存在则用买家真实电话（剥非数字） |
| 6 | `payerEmail` 覆盖 `customer.email` | 仅日志；交易中的 `transaction.paypal` 自带 payerEmail |
| 7 | 工厂路由 | 自定义路由（GET 需要 find-first + 条件 customerId） |

### 6.2 为什么 billing / shipping / lineItems 仍然保留

即使交易不绑定 customer，Level 2/3 数据（billing/shipping/lineItems/descriptor/taxAmount/purchaseOrderNumber）仍然有效，并与 onetime 的交易结构保持一致，便于对照和后台查看。PayPal 弹窗里的买家地址不强制覆盖这些字段（与 onetime 相同）。

## 7. POST 响应

成功（200）：

```json
{
  "transactionId": "tx-id",
  "status": "settled | settling | authorized | ...",
  "paymentInstrumentType": "paypal_account",
  "transaction": { "...完整 transaction 对象..." }
}
```

失败：

| 情况 | 状态码 | Body |
|------|--------|------|
| 缺 `nonce` | 400 | `{ "error": "nonce required" }` |
| 网关拒绝（`result.success === false`） | 400 | `{ "error": "<result.message>" }` |
| 服务端异常 | 500 | `{ "error": "<err.message>" }` |

前端据 `data.error` 展示错误并复位。

## 8. 错误路径清单

| # | 场景 | 表现 | 处理 |
|---|------|------|------|
| 1 | `customer.find` 客户不存在 | 抛异常 | 降级 `customerExists=false`；页面警告；clientToken 不带 customerId；按钮走普通 one-time |
| 2 | `customer.find` 网络异常 | 抛异常 | 同 1；日志记录 |
| 3 | 客户存在但无 active PayPal BA | 正常返回 | `returningBuyer=false`；警告；clientToken 不带 customerId |
| 4 | `clientToken.generate` 失败 | 抛异常 | GET 500 `Failed to load demo: ...` |
| 5 | PayPal 弹窗取消 | 前端 `onCancel` | info 提示；**不发 POST** |
| 6 | `tokenizePayment` 失败 | 前端回调 error | error 提示；不发 POST |
| 7 | `transaction.sale` 网关拒绝 | `result.success=false` | 400 + `result.message` |
| 8 | `payerPhone` 带格式 | 已剥非数字 | 不触发 91626 |
| 9 | 非法/缺失 amount | `parseFloat <= 0` / NaN | **400 `invalid amount`**（不静默回落；真实扣款必须与 PayPal 批准金额一致） |
| 10 | 返回买家未登录正确 PayPal 账号 | PayPal 不显示 Change payment method | 页面状态卡显示应有 email；测试提示引导 |

## 9. 探针 / 日志

| 时机 | 日志内容 |
|------|---------|
| GET customer.find 后 | `customerExists`、`returningBuyer`、active PayPal 数量、vaulted email/payerId（**不要打印 private key / clientToken 全文**） |
| GET clientToken 生成后 | `merchantAccountId`、`customerId` 是否存在（不打印完整 token） |
| POST 入口 | `paymentType`、`amount`、`currency`、`payerPhoneProvided`（不打印电话原文） |
| POST transaction.sale 前 | 完整 `params`（JSON；含 nonce，仅 sandbox 调试用） |
| POST transaction.sale 后 | `result.success`、`transaction.id`、`status`、`paypal.payerId`、`paypal.paymentStatus`；失败时额外打印 `result.success` + `result.message` |

## 10. Supabase

**不需要 SQL。** 用户已写入并已核验：

```sql
-- 仅作核对（不执行写入）
SELECT provider, sdk_version, product_key, display_name, enabled, sort_order
FROM demohub.products
WHERE product_key = 'websdk-jsv5-paypal-vault-return-buyer';
```

预期：`braintree / server-sdk / websdk-jsv5-paypal-vault-return-buyer / PayPal Vault (Returning Buyer) / true / 13`。

`braintree / server-sdk` 的 `DESIGN.md` 颜色已登记，无需改 `DESIGN.md`。

## 11. 成功标准（后端）

- [ ] GET 返回 200；`customer.find('demo-cust-00008')` 成功且识别出 1 个 active vaulted PayPal
- [ ] GET 生成的 clientToken **带 customerId**（returning buyer 成立时）；用探针/日志核对
- [ ] GET 无 vaulted PayPal / 客户不存在时降级，不 500；clientToken 不带 customerId
- [ ] POST 用沙盒 PayPal returning-buyer nonce → `transaction.sale` 成功 → 返回 transactionId / status / 完整 transaction
- [ ] `transaction.paypal.payerId` 与 vaulted `DFKK3Z9G7P8D4` 一致（R5）
- [ ] 扣款后 customer 名下 PayPal 支付方式数量仍为 1（R6）
- [ ] `options.paypal.description/customField` 出现在 transaction 中
- [ ] 金额/币种正确路由到对应 merchantAccountId（BT-2）
- [ ] 无 nonce → 400；非法金额 → 400 `invalid amount`（不静默回落）
- [ ] 扣款金额 = 前端 `createOrder` 捕获的批准金额（前端 pin；服务端只接受正数）
- [ ] 不写 Vault（无 `storeInVaultOnSuccess` / 无 `paymentMethod.create`）
- [ ] 无 SQL 写入；无自动测试文件
