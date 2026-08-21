# 后端设计：Braintree Drop-in Vault（回头买家 / Return Buyer）

- **日期**：2026-08-21
- **product_key**：`dropin-vault-return-buyer`
- **文件**：`apps/demo-hub/src/routes/braintree/server-sdk/dropin-vault-return-buyer.js`（自定义路由，不用工厂）
- **基线**：`dropin-vault-with-purchase`（下单 + vault），本 demo 在其之上把「客户」从**新客户**变为**回头买家**。

---

## 0. 一句话定义

回头买家 demo 的核心：**`clientToken.generate` 带 `customerId`**，于是 Drop-in 直接渲染该客户已 vault 的支付方式（卡 / PayPal），买家选一个（或新增一个）→ 真实 `transaction.sale` 扣款。

参考：`braintree-web-drop-in-customization-v3.md` §"Display a saved payment method"——
> If you pass a `customer_id` when generating a client token, Drop-in will display that customer's saved payment methods and automatically add any newly-entered payment methods to their Vault record.

---

## 1. 为什么不用 `_factory.js`

`createBraintreeRoute` 的 `clientTokenOptions(req)` 是**同步**回调，无法在 GET 里做 `await customer.find()` 的 find-first 判断，也无法在 `clientToken.generate` 抛错（customerId 不存在）后**降级重试**。因此本 demo 用自定义路由（与 `dropin-vault-without-purchase.js` 同构），自带 GET + POST，手动复用 `getGateway` / `getProduct` / `getProviderProducts` / `C = bt-constants`。

POST 的 `transaction.sale` 逻辑与 with-purchase 几乎相同，但因 GET 必须自定义，POST 也一并手写在同一路由文件（保持一个产品一个文件）。

---

## 2. 路由结构

```
GET  /braintree/server-sdk/dropin-vault-return-buyer
POST /braintree/server-sdk/api/dropin-vault-return-buyer/transaction
```

### 2.1 GET handler —— find-first + 降级（本 demo 唯一新逻辑）

```js
const currency = req.query.currency || 'USD'
const mid      = pickMerchantAccountId(currency)
const customerId = req.query.customerId || (CUSTOMER_ID_PREFIX + DEFAULT_SUFFIX) // demo-cust-00001

// find-first：客户存在 → token 带 customerId（显示已存方式）；不存在 → token 不带（全新录入）
let savedMethodsAvailable = false
try {
  await getGateway().customer.find(customerId)
  savedMethodsAvailable = true
} catch (e) {
  savedMethodsAvailable = false
}

const tokenOpts = mid ? { merchantAccountId: mid } : {}
if (savedMethodsAvailable) tokenOpts.customerId = customerId
const { clientToken } = await getGateway().clientToken.generate(tokenOpts)

res.render('braintree/server-sdk/dropin-vault-return-buyer', {
  title, provider, sdkVersion, currentProductKey, currentSdkVersion,
  sidebarProducts, showSidebar: true,
  clientToken, currency,
  defaultAmount: req.query.amount || '10.00',
  customerId,
  savedMethodsAvailable,   // 前端据此显示「已有 N 个已存方式」或「暂无已存方式」提示条
})
```

> **关键差异（vs with-purchase）**：customerId 现在**在 GET 阶段就起作用**（决定 token 是否带 customerId）。因此**切换 Customer ID 必须 reload 页面**重新生成 token——不能只在 POST 用。币种切换同理（BT-2，mid 变）。

> **为什么必须 find-first**：`clientToken.generate({ customerId })` 若 customerId 不存在会抛错
> *"Customer specified by customer_id does not exist"*（见 `simple-server.md`），导致整页 500。
> find-first 把「不存在」降级为「全新录入 + 提示条」，页面永远可用。

### 2.2 POST `/transaction` handler —— 复用 with-purchase 语义

入参（req.body）与 with-purchase 完全一致：

| 字段 | 说明 |
|---|---|
| `nonce` | Drop-in `requestPaymentMethod` 返回（必填） |
| `deviceData` | 风控设备数据 |
| `paymentType` | `payload.type`（CreditCard / PayPalAccount / VenmoAccount / ApplePayCard / AndroidPayCard） |
| `amount` / `currency` | 金额与币种（决定 mid） |
| `customerId` | `demo-cust-` + 后缀 |
| `payerEmail` / `payerPhone` / `payerCountry` | PayPal 买家联系方式（BT-6） |
| `apBillingContact` | Apple Pay billingContact（BT-5） |

处理流程 = with-purchase 的 `buildTransaction` **原样复用**（它已含 customerExists 分支）：

```js
// 1. find-first 决定 customer 挂载方式
let customerExists = false
try { await getGateway().customer.find(customerId); customerExists = true } catch (e) {}

// 2. transaction.sale 参数
const params = {
  amount, paymentMethodNonce: nonce, deviceData,
  merchantAccountId: mid,
  orderId: 'DEMO-BT-RETURN-' + Date.now(),
  billing: { /* C.BILLING_* */ },
  shipping: { /* C.SHIPPING_* */ },
  taxAmount, purchaseOrderNumber, lineItems, descriptor,
  options: {
    submitForSettlement:   true,
    storeInVaultOnSuccess: true,   // 新增方式也入库 → 下次回访即为「已存方式」（用户选定的 F3）
  },
}
if (customerExists) params.customerId = customerId          // 已存客户：只挂新方式
else                params.customer   = { id: customerId, ... }  // 新客户：建资料 + 挂方式

// 3. PayPal（BT-6）/ Apple Pay（BT-5）/ Venmo 分支覆盖，同 with-purchase
// 4. gateway.transaction.sale(params) → 校验 result.success → 返回完整 transaction
```

> **自举闭环（self-bootstrapping）**：即使首次访问客户不存在（token 不带 customerId、Drop-in 全新录入），买家新增方式后走 `transaction.sale` + `customer:{id}` + `storeInVaultOnSuccess` 会**创建客户并 vault**；下次用同一 id reload → find-first 命中 → Drop-in 显示已存方式。demo 从空状态也能端到端跑通，并与 with-purchase / without-purchase 天然串联。

---

## 3. 已存 vs 新增方式的判定（探针确认）

`requestPaymentMethod` 返回的 payload 需确认以下字段（记入 debug-log）：

| 字段 | 预期 | 用途 |
|---|---|---|
| `payload.type` | CreditCard / PayPalAccount / … | 后端分支（BT-7） |
| `payload.vaulted` | 选中**已存方式**时为 `true` | 结果区展示「used saved method」vs「new method (now saved)」 |
| `payload.nonce` | 每次都是**一次性 nonce**（即便选已存方式） | 传后端 `transaction.sale` |

> 无论已存/新增，后端流程一致（都用 nonce 下单）。`vaulted` 仅用于 UI 文案，不影响后端逻辑。

**✅ 已确认（2026-08-21 实测）**：`payload.vaulted` 字段存在，已存 PayPal 方式付款时值为 `true`。「used saved method / new method (now saved)」文案区分逻辑成立，无需改动。详见 `docs/debug-log.md`。

---

## 4. Vault 语义要点（vaultCard / 客户端自动 vault）

- token 带 customerId 时，Drop-in **客户端会自动把新录入的卡 vault 到该客户**（customization 文档明述）。
- v1 **不含 3DS**，故 BT-3 的 `card.vaultCard:false`（3DS+CVV 规则要求）**不适用**——`card.vaultCard` 恢复默认，允许客户端自动 vault；服务端 `storeInVaultOnSuccess:true` 作为兜底。
- **探针确认**：同一卡是否会因「客户端 vault + 服务端 vault」产生重复支付方式；若重复，改为服务端单一 vault（设 `vaultCard:false`）。结论记 debug-log。

**✅ 已确认（2026-08-21 实测）**：不重复。`card.vaultCard` 保持默认值与服务端 `storeInVaultOnSuccess:true` 未产生冲突，无需改 `vaultCard:false`。同时确认 Apple Pay / Google Pay **已存**方式不会在 Drop-in 回显（推测因钱包类 vault 仅供 recurring/MIT），Card / PayPal 正常回显。Venmo 无测试条件，Apple Pay 新增方式待线上补测。详见 `docs/debug-log.md`。

> Venmo / Apple Pay / Google Pay：客户端不自动 vault（customization 文档 NOTE），依赖服务端 `storeInVaultOnSuccess`。

---

## 5. 探针（Inspect/Probe，记入 debug-log）

| 探针 | 目的 |
|---|---|
| GET `customer.find` 结果 / 异常 | 确认 find-first 降级分支 |
| GET `clientToken.generate` opts | 确认带/不带 customerId 两种 token |
| Drop-in 渲染后已存方式列表 | 确认带 customerId 的 token 是否真的显示已 vault 卡 |
| `requestPaymentMethod` payload | **重点**：确认 `vaulted` 字段、已存方式的 nonce 形态 |
| `transaction.sale` result | 确认 customerExists 两分支都成功、`storeInVaultOnSuccess` 生效 |
| 重复 vault | 客户端+服务端是否重复入库（见 §4） |

---

## 6. 环境变量

沿用现有：`BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID` / `BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID`；gateway 凭证由 `_config.js` 的 `getGateway()` 提供。

---

## 7. Supabase 产品行（SQL，第 1.5 条）

```sql
INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES ('braintree', 'server-sdk', 'dropin-vault-return-buyer', 'Drop-in Vault (Return Buyer)', 'Returning customer pays again using a saved payment method (client token with customerId)', true, 5);
```

> `sort_order = 5`（with-purchase=3、without-purchase=4）。执行后需重启 demo-hub（启动时读一次缓存）。
> `sdk_version='server-sdk'` 在 `DESIGN.md`「SDK 深浅色表」已存在 → 无需登记颜色。

---

## 8. 完成标准（DoD）

- 首页 Braintree → server-sdk 出现 "Drop-in Vault (Return Buyer)" 卡片。
- 客户存在时：Drop-in 显示其已 vault 方式，选中后 `transaction.sale` 扣款成功（`captures`/`status` = settling/submitted_for_settlement）。
- 客户不存在时：不报 500，显示提示条 + 全新录入；新增方式下单后创建客户并 vault。
- 切换 Customer ID / 币种触发 reload，token 正确重生成。
- 新增方式于下次回访显示为已存方式（自举闭环验证）。
