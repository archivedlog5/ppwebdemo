# 需求 — Braintree Web SDK + PayPal JS v5 Checkout with Vault（购买 + 入库）

> 日期：2026-09-11 · 路由：`/braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase`
> 参考文档：`docs/reference/braintree/braintree-paypal-checkout-with-vault-flow-v3.md`（主）、`docs/reference/braintree/braintree-paypal-client-side-javascript-v3.md`、`docs/reference/braintree/braintree-web-PayPalCheckout.md`、`docs/reference/braintree/braintree-paypal-vaulted-payments-v3.md`

## 1. 目标

在 demo-hub 中新增一个 Braintree `server-sdk` 产品 demo：

- 用 **Braintree Web SDK v3**（`braintree.paypalCheckout` 组件，`paypal-checkout.min.js`）+ **PayPal JS SDK v5**（`loadPayPalSDK()` 动态加载 + `paypal.Buttons()`）实现 **Checkout with Vault**
- 一次 PayPal 结账流程**同时**完成两件事：① 向买家扣款；② 把该买家的 PayPal 账号存入 Braintree Vault（建立 Billing Agreement），使日后可在他不重新登录 PayPal 的情况下扣款
- UI 风格与交互模式参考 `websdk-jsv5-paypal-onetime`（sandbox-card、金额/币种控件、结果展示），并叠加 `websdk-jsv5-paypal-vault-without-purchase` 的 Customer ID 输入控件
- 与既有 `dropin-vault-with-purchase`（Drop-in 路径）构成**同一业务流程、不同 SDK 路径**的对照

## 2. 硬性约束（用户明确要求）

| # | 约束 | 说明 |
|---|------|------|
| 1 | 集成路径必须是 **v3 组件路径**（`paypal-checkout.min.js`） | 不是 v6（`paypal-checkout-v6.min.js`） |
| 2 | 实现按 **Checkout with Vault** 指南 | 保持 `flow: 'checkout'`，新增 `requestBillingAgreement: true` + `billingAgreementDetails.description`；**不是** `flow: 'vault'`（那是纯签约不扣款） |
| 3 | `product_key = 'websdk-jsv5-paypal-vault-with-purchase'` | 用户指定（brainstorm 问题 4 确认）；URL 为 `/braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase` |
| 4 | **SDK 由 Braintree 托管加载** | `loadPayPalSDK({ currency, intent })`，**不**手动写 PayPal script tag。依据：官方文档原句 "The value of currency must match the value passed into loadPayPalSDK"（brainstorm 问题 3 确认） |
| 5 | **Vault 与 Customer 的关联照搬 `dropin-vault-with-purchase`** | 前端带 Customer ID → 服务端 `customer.find` find-first → 新客户 `customer: { id }` / 老客户 `customerId` + `options.storeInVaultOnSuccess: true`（brainstorm 问题 1 确认） |
| 6 | 控件范围 **Currency(USD/EUR) + Amount + Customer ID** | 对齐 onetime 的金额币种 + vault 系列的 Customer ID（brainstorm 问题 2 确认） |
| 7 | sdk_version 为 `server-sdk` | 项目实际名称，路由挂载 `app.use('/braintree/server-sdk', ...)` |
| 8 | **不改动任何既有文件**（`app.js` 加一行除外） | 精准修改原则；尤其**不**处理 `dropin-ui.ejs` 废弃横幅等无关内容（brainstorm 问题 3 确认） |
| 9 | **不做任何自动测试** | 用户人手测试；代码只做 `node --check` 语法校验 |
| 10 | Supabase SQL 交用户执行 | 含 `SELECT MAX(sort_order)` 查询，用户自行跑 |
| 11 | 文档格式参考 onetime 家族 | req / design（fe + be 分开）/ plan / handover 五份文档，目录 `apps/demo-hub/docs/{req,design,plans,handover}/braintree/` |

## 3. 关键设计决策（brainstorm 已确认）

### 3.1 核心：与一次性支付的唯一差别

Checkout with Vault 相对一次性支付（`websdk-jsv5-paypal-onetime`）的**全部差异集中在三处**：

```js
// createPayment opts 内
{
  flow: 'checkout',                                            // ← 保持不变
  requestBillingAgreement: true,                               // ← 新增：Checkout with Vault 的唯一开关
  billingAgreementDetails: { description: BA_DESCRIPTION },    // ← 新增：弹窗内向买家展示的协议描述
  // amount / currency / intent / userAction / lineItems / amountBreakdown / shippingAddressOverride 全部不变
}
```

服务端 `transaction.sale` 增加：

```js
options: {
  submitForSettlement:   true,
  storeInVaultOnSuccess: true,   // ← 新增：交易成功即把支付方式存入 Vault
}
// + customer 归属（find-first：新客户 customer:{id} / 老客户 customerId）
```

**依据（不是推断，是 repo 既有实测先例）：** `dropin-vault-with-purchase` 于 2026-07-24 实测发现，Drop-in 的 PayPal 配置必须走 Checkout with Vault 模式，否则即使服务端传了 `storeInVaultOnSuccess: true`，PayPal 账户也不会真正建立 Billing Agreement / 存入 Vault（`docs/design/braintree/2026-07-23-design-fe-dropin-vault-with-purchase.md` §5a）。

### 3.2 完整链路

```
1. GET /braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase?currency=&amount=
   → clientToken.generate({ merchantAccountId })（按币种选，BT-2）→ render EJS
2. CDN 加载 client.min.js + paypal-checkout.min.js（3.144.0）
3. braintree.client.create({ authorization: clientToken })
4. braintree.paypalCheckout.create({ client })
5. loadPayPalSDK({ currency, intent: 'capture', components, buyer-country, commit,
                    enable-funding, disable-funding })   → 动态加载 PayPal JS SDK v5
6. paypal.Buttons({ style, createOrder, onApprove, onCancel, onError }).render('#paypal-button-container')
   - createOrder: 从 DOM 读当前金额 → inst.createPayment({ flow:'checkout',
                    requestBillingAgreement: true, billingAgreementDetails:{description}, ... })
   - onApprove:   inst.tokenizePayment(data, cb) → payload.nonce
7. 前端 POST nonce + amount + currency + customerId + paymentType + payerEmail/Phone/Country
8. 服务端 buildTransaction：
     customer.find(customerId) 先查 →
       新客户 → params.customer = { id, firstName, lastName, email, internationalPhone }
       老客户 → params.customerId = customerId
     + paymentMethodNonce / amount / merchantAccountId / lineItems / descriptor / billing / shipping
     + options.storeInVaultOnSuccess: true
   → gateway.transaction.sale(params)
9. 响应展示 transaction 全文 + 单独高亮 transaction.paypal.implicitlyVaultedPaymentMethodToken
```

### 3.3 与两个兄弟 demo 的对照

| 维度 | `onetime` | `vault-without-purchase` | **本 demo** |
|------|-----------|--------------------------|-------------|
| 按钮回调 | `createOrder` | `createBillingAgreement` | `createOrder`（同 onetime） |
| `flow` | `checkout` | `vault` | `checkout` + `requestBillingAgreement: true` |
| `loadPayPalSDK` | `currency` + `intent` | `vault: true` | `currency` + `intent` |
| 金额 / 币种 | ✅ USD + EUR | ❌ 无 | ✅ USD + EUR |
| Customer ID 输入 | ❌ | ✅ | ✅ |
| 服务端业务调用 | `transaction.sale` | `paymentMethod.create` | `transaction.sale` + `storeInVaultOnSuccess` |
| 是否扣款 | ✅ | ❌ | ✅（扣款 + 入库一次完成） |
| 路由工厂 | `_factory.js` | 自定义 Router | `_factory.js`（同 onetime） |

### 3.4 前端 → 后端 POST 字段

```json
{
  "nonce":        "tokenize 返回的 payment method nonce（必填）",
  "customerId":   "demo-cust-<suffix>（必填；find-first 目标）",
  "paymentType":  "payload.type（恒为 PayPalAccount）",
  "amount":       "字符串金额",
  "currency":     "USD | EUR",
  "payerEmail":   "payload.details.email（可选）",
  "payerPhone":   "payload.details.phone（可选）",
  "payerCountry": "payload.details.countryCode（可选）"
}
```

### 3.5 `transaction.sale` 参数结构（沿用 onetime + dropin-vault-with-purchase）

- `amount`、`paymentMethodNonce`、`merchantAccountId`（按币种选；BT-2：`clientTokenOptions` 与 `buildTransaction` 两处必须一致）
- `orderId`：前缀 `DEMO-BT-VAULTPUR-` + 时间戳
- `customer` / `billing` / `shipping`：bt-constants 常量（BT-1）
- `taxAmount` / `purchaseOrderNumber` / `lineItems`（unitAmount = amount）/ `descriptor`（Level 2 字段全保留，同 onetime）
- `options.submitForSettlement: true` + `options.storeInVaultOnSuccess: true`
- `options.paypal = { description: C.PAYPAL_DESC, customField: C.PAYPAL_FIELD }`（`paymentType === 'PayPalAccount'`）
- PayPal 买家联系方式回传（BT-6）：`extra.payerEmail` / `payerPhone` / `payerCountry` 覆盖 customer；**电话必须剥非数字**（错误码 91626）

### 3.6 Customer ID 归属策略（find-first）

> 依据 `docs/debug-log.md` 2026-07-24 记录：无条件用 `customer: { id }` 会报 `"Customer ID has already been taken"`，因此必须先 `customer.find` 再分流。

| 情况 | 服务端处理 |
|------|-----------|
| customer 不存在 | `params.customer = { id, firstName, lastName, email, internationalPhone }`（新建客户 + 挂支付方式） |
| customer 已存在 | `params.customerId = customerId`（只挂新支付方式，不能再用 `customer: { id }`） |

## 4. 已知限制 / 不做的事

| # | 限制 | 说明 |
|---|------|------|
| 1 | 无 3DS | PayPal 支付没有 3DS 流程（PayPal 自行风控） |
| 2 | 不采集 deviceData | 与 dropin-ui 的 `dataCollector: true` 不同；本 demo 精简，无 dataCollector 组件 |
| 3 | 不做「从 Vault 扣款」 | 未来 `vault-return` 类 demo 的职责，本 demo 只到「入库成功」为止 |
| 4 | 不做 Returning customer / Change payment method | 官方文档中该扩展需要 `autoSetDataUserIdToken: true` + 带 customerId 的 clientToken，本 demo 不做 |
| 5 | Venmo / Pay Later / 卡一律关闭 | `loadPayPalSDK` 的 `disable-funding` 显式包含 `venmo,paylater,card`（并去掉 `enable-funding`，两者对同一资金源互斥）。理由：本 demo 只验证 PayPal 钱包路径的 Checkout with Vault，非钱包资金源不支持建立 Billing Agreement，出现在按钮区会干扰测试 |
| 6 | 不传 `fundingSource` | 同 onetime：让 PayPal SDK 自动渲染所有可用按钮 |
| 7 | 不改动任何既有文件 | 除 `app.js` 加一行挂载 |

## 5. 待实测确认项（留白，不预填结论）

> ⚠️ **重要背景：Checkout with Vault 这条 PayPal 路径在本 repo 中从未被实测过。**
> `docs/test-cases.md` 中**没有 `dropin-vault-with-purchase` 的测试章节**（已 grep 全部章节标题确认）；`dropin-vault-with-purchase` 的设计文档 §5a 结论是从官方文档推导的，`implicitlyVaultedPaymentMethodToken` 探针代码已埋但 debug-log 中无实测结论。
> 因此本 demo 是 repo 内**第一次真正验证 Checkout with Vault** 的地方。以下 5 项**留白**，待用户人手实测后回填 `docs/debug-log.md`，文档中不预填假结论。

| # | 待确认 | 为什么不确定 |
|---|--------|-------------|
| R1 | `transaction.paypal.implicitlyVaultedPaymentMethodToken` 是否真的出现 | repo 从未实测该路径；这是 Checkout with Vault 是否生效的判定依据 |
| R2 | `requestBillingAgreement: true` 与 `billingAgreementDetails.description` 同时传是否冲突/报错 | API reference 中是两个独立字段（boolean + object），官方 checkout-with-vault 页要求两个都传，但无人实测过组合 |
| R3 | `storeInVaultOnSuccess: true` 与「隐式 vault」是否产生**重复**支付方式条目 | 卡路径已确认不重复（debug-log），PayPal 隐式 vault 路径未知 |
| R4 | 老客户二次支付 → Vault 里是追加一条还是复用同一条 | 决定验收标准怎么写 |
| R5 | `loadPayPalSDK` 是否需要额外 `vault: true` 才能让 `requestBillingAgreement` 生效 | 理论上不需要（`vault: true` 只是 `flow: 'vault'` 的要求），需实测确认 |

## 6. 完成标准（可验证）

- [ ] `/braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase` 页面可访问，sandbox-card 布局与 onetime 一致
- [ ] 控件区完整：Currency(USD/EUR) + Amount + Customer ID（固定前缀 `demo-cust-` + 可编辑后缀）
- [ ] 页面加载后 PayPal 按钮自动渲染（不传 fundingSource）
- [ ] 点按钮 → PayPal 沙盒登录 → **弹窗内出现 Billing Agreement 授权文案** → 回跳 → 显示 ✓ + transactionId + transaction 状态
- [ ] 响应面板出现 `implicitlyVaultedPaymentMethodToken`（R1）
- [ ] Braintree 后台：该 customer 下出现 PayPal 支付方式（R3/R4）
- [ ] 弹窗内取消 → 页面显示取消提示（非错误）
- [ ] 修改金额后再次支付 → 服务端按新金额结算（lineItems.unitAmount 同步）
- [ ] USD ↔ EUR 切换 → reload → 按钮正常渲染、transaction 按对应 merchantAccountId 结算
- [ ] 老客户（同一 customerId 二次支付）不报 `"Customer ID has already been taken"`
- [ ] 客户端 JS 包含 `inspect()` 探针（`[websdk-jsv5-paypal-vault-with-purchase-PROBE]` 前缀）
- [ ] Supabase `demohub.products` 插入成功（SQL 由用户执行），重启 demo-hub 后首页出现新卡片

## 7. 关联文档

- 前端设计：`docs/design/braintree/2026-09-11-design-fe-braintree-websdk-jsv5-paypal-vault-with-purchase.md`
- 后端设计：`docs/design/braintree/2026-09-11-design-be-braintree-websdk-jsv5-paypal-vault-with-purchase.md`
- 实现计划：`docs/plans/braintree/2026-09-11-plan-braintree-websdk-jsv5-paypal-vault-with-purchase-v1.md`
- 交接文档：`docs/handover/braintree/2026-09-11-handover-websdk-jsv5-paypal-vault-with-purchase.md`
- 参考文档：`docs/reference/braintree/braintree-paypal-checkout-with-vault-flow-v3.md`（主）、`braintree-paypal-client-side-javascript-v3.md`、`braintree-web-PayPalCheckout.md`、`braintree-paypal-vaulted-payments-v3.md`
- 模板参考：`docs/req/braintree/2026-08-25-req-braintree-websdk-jsv5-paypal-onetime.md`、`docs/req/braintree/2026-09-04-req-braintree-websdk-jsv5-paypal-vault-without-purchase.md`
- 同一业务流程的 Drop-in 路径：`docs/design/braintree/2026-07-23-design-fe-dropin-vault-with-purchase.md`（§5a Checkout with Vault 修正）
