# 后端设计：Braintree Drop-in Vault（不下单）+ 卡验证

- **日期**：2026-08-20
- **product_key**：`dropin-vault-without-purchase`
- **文件**：`apps/demo-hub/src/routes/braintree/server-sdk/dropin-vault-without-purchase.js`（自定义路由，不用工厂）

---

## 1. 为什么不用 `_factory.js`

`createBraintreeRoute` 的 POST handler 硬编码调用 `gateway.transaction.sale(params)`。本 demo **不下单**，走 `customer.create` + `paymentMethod.create`，语义完全不同。为一个非下单流程给共享工厂加分支会污染工厂（违反简单优先 / 精准修改）。因此本 demo 用自定义路由，自带 GET + POST，手动复用 `getGateway` / `getProduct` / `getProviderProducts`。

---

## 2. 路由结构

```
GET  /braintree/server-sdk/dropin-vault-without-purchase
POST /braintree/server-sdk/api/dropin-vault-without-purchase/vault
```

### 2.1 GET handler

同工厂 GET 逻辑：
1. `mid = pickMerchantAccountId(currency)`（`req.query.currency`，默认 USD）。
2. `clientToken = await gateway.clientToken.generate(mid ? { merchantAccountId: mid } : {})`（BT-2）。
3. `res.render('braintree/server-sdk/dropin-vault-without-purchase', { title, provider, sdkVersion, currentProductKey, currentSdkVersion, sidebarProducts, showSidebar:true, clientToken, currency })`。
   - **注意**：不再注入 `defaultAmount`（无金额 UI）。

> **F5 取舍（clientToken 不带 customerId）**：`clientToken.generate` **不传** `customerId`。因此 Drop-in 始终是「全新录入」界面，**不会显示该客户已 vault 的支付方式**——这正是本 demo（新录入 + vault）想要的。已存客户「看到并复用已 vault 方式」属于 `-return` 类 demo，不在本次范围。实现者勿因「已存客户第二次进来看不到卡」而困惑。

### 2.2 POST `/vault` handler

**入参（req.body）：**

| 字段 | 说明 |
|---|---|
| `nonce` | Drop-in `requestPaymentMethod` 返回的 nonce（必填） |
| `deviceData` | 设备数据（风控） |
| `paymentType` | `payload.type`（CreditCard / PayPalAccount / VenmoAccount / ApplePayCard / AndroidPayCard） |
| `currency` | USD / EUR（决定 mid） |
| `customerId` | `demo-cust-` + 后缀 |
| `payerEmail` / `payerPhone` / `payerCountry` | PayPal 买家联系方式（BT-6） |
| `apBillingContact` | Apple Pay billingContact（BT-5） |

**处理流程：**

```js
const mid = pickMerchantAccountId(currency)

// 1. find-first
let customerExists = false
try { await getGateway().customer.find(customerId); customerExists = true }
catch (e) { customerExists = false }

// 2. 新客户 → 只建客户资料（不带 nonce，verifyCard 统一放到 paymentMethod.create）
if (!customerExists) {
  const customerParams = {
    id: customerId,
    firstName: C.BILLING_FIRST_NAME,
    lastName:  C.BILLING_LAST_NAME,
    email:     C.BILLING_EMAIL,
    internationalPhone: {
      countryCode:    C.COUNTRY_DIAL_MAP[C.BILLING_COUNTRY_CODE] || '1',
      nationalNumber: C.BILLING_PHONE,
    },
  }
  // PayPal / Apple Pay 联系方式覆盖（BT-5 / BT-6）在此应用到 customerParams
  const cr = await getGateway().customer.create(customerParams)
  if (!cr.success) return res.status(400).json({ error: cr.message })
}

// 3. verifyCard 仅对卡类支付方式
const CARD_BACKED = ['CreditCard', 'ApplePayCard', 'AndroidPayCard']
const verifyCard = CARD_BACKED.indexOf(paymentType) !== -1

// 4. 入库（两条路径统一走 paymentMethod.create）
const pmParams = {
  customerId,
  paymentMethodNonce: nonce,
  deviceData,
  options: {
    verifyCard,                                 // 仅卡类为 true
    verificationMerchantAccountId: mid,         // BT-2 一致性
    makeDefault: true,
  },
  billingAddress: { /* C.BILLING_* + Apple Pay billingContact 覆盖 */ },
}
const result = await getGateway().paymentMethod.create(pmParams)

// 5. 结果
if (!result.success) {
  return res.status(400).json({
    error: result.message,
    verification: result.verification || (result.paymentMethod && result.paymentMethod.verification),
  })
}
const pm = result.paymentMethod
res.json({
  token:         pm.token,
  paymentType,
  customerId,
  imageUrl:      pm.imageUrl,
  cardType:      pm.cardType,      // 卡类才有
  last4:         pm.last4,
  verification:  pm.verification,  // status / processorResponseCode / processorResponseText / cvvResponseCode / avs*
  paymentMethod: pm,               // 完整对象，前端 inspect + showResponseData
})
```

**要点：**
- `options.verifyCard` 是顶层字段（`paymentMethod.create` 语义），五种类型统一处理，避免 `customer.create` 带 nonce 时的嵌套差异（`creditCard:{options}` vs `applePayCard:{options}`）。
- `verificationAmount`：本 demo 不显式指定，让 gateway 自动 $0/$1（见卡验证文档）。若后续要演示自定义验证金额，可加常量。
- PayPal / Venmo：`verifyCard=false`，`paymentMethod.create` 正常入库。参考文档确认 Venmo 用客户 token 时不自动 vault，必须服务端用 nonce 建支付方式——即本流程。

---

## 3. 联系方式覆盖（沿用 BT-5 / BT-6）

- **PayPal**：`payerEmail` → `customer.email`；`payerPhone` + `payerCountry` → `internationalPhone`。因本流程中 customer 已在步骤 2 建好，PayPal 覆盖应在**新建客户时**（步骤 2 的 customerParams）应用；已存在客户则可选 `customer.update`（本 demo 保持简单：仅新建时覆盖，已存在客户不改资料）。
- **Apple Pay**：`apBillingContact` → `billingAddress`（`paymentMethod.create` 的 billingAddress）+ 新建客户时的 firstName/lastName/email/phone。字段用 `if (bc.xxx)` 守卫。

---

## 4. 验证结果对象字段（用于前端展示）

来自 `result.paymentMethod.verification`（或失败时 `result.verification`）：

| 字段 | 含义 |
|---|---|
| `status` | `verified` / `processor_declined` / `gateway_rejected` 等 |
| `processorResponseCode` | 处理器响应码（如 `1000` approved / `2000` declined） |
| `processorResponseText` | 处理器响应文本（如 `Approved` / `Do Not Honor`） |
| `cvvResponseCode` | CVV 校验结果 |
| `avsPostalCodeResponseCode` / `avsStreetAddressResponseCode` | AVS 结果 |
| `gatewayRejectionReason` | status=gateway_rejected 时（如 `cvv`） |

---

## 5. 探针（Inspect/Probe，记入 debug-log）

| 探针 | 目的 |
|---|---|
| `customer.find` 结果 / 异常 | 确认 find-first 分支行为 |
| `customer.create` result | 新客户创建成功与否 |
| `paymentMethod.create` result | **重点**：确认 `verification` 结构、成功/失败对象差异 |
| `AndroidPayCard` + `verifyCard:true` | 确认 Google Pay 是否接受卡验证；若报错则从 `CARD_BACKED` 移除 |
| **`ApplePayCard` vault（F1）** | Apple Pay DPAN 官方可 vault（仅未来 MIT）；确认 sandbox 能 vault + verifyCard 生效 |
| **`AndroidPayCard` vault（F1/F2）** | 确认 Google 账户卡/设备卡均能 vault；**PayPal-via-GPay 不能 vault** → 确认失败并友好报错 |

---

## 6. 环境变量

沿用现有：
- `BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID`
- `BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID`
- gateway 凭证由 `_config.js` 的 `getGateway()` 统一提供。

---

## 7. Supabase 产品行（SQL，第 1.5 条）

```sql
INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES ('braintree', 'server-sdk', 'dropin-vault-without-purchase', 'Drop-in Vault (No Purchase)', 'Vault a new customer''s payment method with card verification — no purchase', true, 4);
```

> `sort_order = 4`（with-purchase 为 3）。执行后需重启 demo-hub（启动时读一次缓存）。
