# 需求 — Braintree Web SDK + PayPal JS v5 Returning Customer Experience（回头买家）

> 日期：2026-10-20 · 路由：`/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer`
> 参考文档：`docs/reference/braintree/braintree-paypal-vaulted-payments-v3.md`（Returning customer experience 主）、`docs/reference/braintree/braintree-paypal-checkout-with-vault-flow-v3.md`（Returning customer）、`docs/reference/braintree/braintree-paypal-client-side-javascript-v3.md`、`docs/reference/braintree/braintree-web-PayPalCheckout.md`

## 1. 目标

在 demo-hub 中新增一个 Braintree `server-sdk` 产品 demo：

- 用 **Braintree Web SDK v3**（`braintree.paypalCheckout` 组件，`paypal-checkout.min.js`）+ **PayPal JS SDK v5**（`loadPayPalSDK()` 动态加载 + `paypal.Buttons()`）实现 **Vault Returning customer experience（回头买家体验）**
- 买家是已完成 vault 的老客户（固定 `demo-cust-00008`）：clientToken 带 customerId，`paypalCheckout.create` 设 `autoSetDataUserIdToken: true`，PayPal 弹窗内识别回头买家，并允许通过 **Change payment method** 更换资金来源
- 买家确认后走 **One-time Payments flow** 完成一次真实扣款：`createOrder` → `createPayment({ flow: 'checkout', ... })` → `tokenizePayment` → 服务端 `transaction.sale`
- UI 结构参考 `websdk-jsv5-paypal-onetime`（sandbox-card、金额/币种控件、结果面板），并增加一张**回头买家状态卡**展示 Customer ID / vaulted PayPal email / payer ID

## 2. 硬性约束（用户明确要求）

| # | 约束 | 说明 |
|---|------|------|
| 1 | 集成路径必须是 **v3 组件路径**（`paypal-checkout.min.js`） | 不是 v6（`paypal-checkout-v6.min.js` + `createOneTimePaymentSession`） |
| 2 | 实现按官方 **Returning customer experience** | ① 用 One-time Payments flow（`flow: 'checkout'`），**不是** `flow: 'vault'`；② clientToken 带 customerId；③ `paypalCheckout.create({ autoSetDataUserIdToken: true })`；④ 可选 `dataAttributes` |
| 3 | `product_key = 'websdk-jsv5-paypal-vault-return-buyer'` | 用户指定；URL 为 `/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer` |
| 4 | **Customer ID 固定为 `demo-cust-00008`** | 页面只读展示，不提供输入框；该客户已在 Braintree 沙盒存在并有 vaulted PayPal 账户 |
| 5 | **终点是真实扣款** | `onApprove` → tokenize → 服务端 `transaction.sale`；结果展示 transactionId / status（与 onetime 一致） |
| 6 | UI 参考 `websdk-jsv5-paypal-onetime` | 保留 Currency(USD/EUR) + Amount 控件、sandbox-card 布局、结果面板、New Payment 复位 |
| 7 | **显示回头买家状态卡** | 展示 Customer ID、vaulted PayPal email、payer ID；无 vaulted PayPal 时显示警告 + 引导去 `websdk-jsv5-paypal-vault-without-purchase` |
| 8 | **只做 PayPal 钱包** | 不集成 Pay Later / Venmo / 卡；按钮显式 `fundingSource: paypal.FUNDING.PAYPAL`，SDK 层 disable 其他资金来源 |
| 9 | **不加 `storeInVaultOnSuccess`** | 账号已经在 Vault 中；本 demo 是回头买家再次付款，不应重复入库 |
| 10 | sdk_version 为 `server-sdk` | 路由挂载 `app.use('/braintree/server-sdk', ...)` |
| 11 | **不改动任何既有文件**（`app.js` 加一行除外） | 精准修改原则 |
| 12 | **不做任何自动测试** | 用户人手测试；代码只做 `node --check` 语法校验 |
| 13 | **数据库已由用户写入** | 已核验：`display_name = 'PayPal Vault (Returning Buyer)'`、`sort_order = 13`、`enabled = true`；本次**不需要 SQL** |
| 14 | 文档格式参考 onetime 家族 | req / design（fe + be 分开）/ plan 四份文档，目录 `apps/demo-hub/docs/{req,design,plans}/braintree/` |

## 3. 关键设计决策（brainstorm 已确认）

### 3.1 已核验的前置条件

**Supabase `demohub.products`（已写入，无需 SQL）：**

| 字段 | 值 |
|------|-----|
| `provider` | `braintree` |
| `sdk_version` | `server-sdk` |
| `product_key` | `websdk-jsv5-paypal-vault-return-buyer` |
| `display_name` | `PayPal Vault (Returning Buyer)` |
| `description` | `PayPal JS v5 returning-customer experience: an already-vaulted buyer checks out again with their stored PayPal account and can change the funding source inside the PayPal popup` |
| `enabled` | `true` |
| `sort_order` | `13` |

**Braintree 沙盒 `demo-cust-00008`（已核验）：**

| 字段 | 值 |
|------|-----|
| Customer ID | `demo-cust-00008` |
| Customer email | `cwenup2025@personal.com` |
| PayPal payment methods | 1 个（`PayPalAccount`） |
| Vault token | `a4fce4yp` |
| Billing Agreement ID | `B-8UH79414KM479752B` |
| PayPal payer ID | `DFKK3Z9G7P8D4` |
| `default` | `false`（不影响 returning-customer 识别；列为探针项） |

> 该客户满足官方 returning-customer 的前置条件：**client token 带 customerId，且该 customer 有 vaulted PayPal Billing Agreement**。

### 3.2 官方 Returning customer experience 的四个要点

来自 `braintree-paypal-checkout-with-vault-flow-v3.md` §Returning customer：

1. 使用 **One-time Payments flow**，而不是 Checkout with Vault flow
2. 初始化 Braintree client 时，使用**带 customer ID** 的 client token（该客户已有 vaulted PayPal Billing Agreement）
3. 初始化 Braintree PayPal Checkout instance 时设 **`autoSetDataUserIdToken: true`**
4. 可选：`loadPayPalSDK` 的 `dataAttributes` 传入额外属性（如 `data-page-type`）

**重要边界：**

- **不要手动设置 `dataAttributes: { 'user-id-token': ... }`**。Braintree 官方文档明确：手动设置 `user-id-token` 会关闭 **view/edit FI flow**（即我们要的 Change payment method 功能）。必须让 `autoSetDataUserIdToken: true` 自行注入。
- **Change payment method 链接出现在 PayPal 弹窗内部**，不是我们页面上的元素；页面只负责渲染 PayPal 按钮。
- 如果集成 Pay Later，官方要求同时渲染 Pay Later 按钮；本 demo **不集成 Pay Later**，因此不适用。

### 3.3 与 onetime 的精确差异

| # | 位置 | `websdk-jsv5-paypal-onetime` | 本 demo |
|---|------|------------------------------|---------|
| 1 | GET clientToken | `{ merchantAccountId }` | 返回买家成立时 `{ merchantAccountId, customerId: 'demo-cust-00008' }` |
| 2 | `braintree.paypalCheckout.create` | `{ client }` | `{ client, autoSetDataUserIdToken: true }`（返回买家成立时） |
| 3 | `loadPayPalSDK` | `currency/intent/components/buyer-country/commit/disable-funding/enable-funding` | 同 onetime，但 `components: 'buttons'`、**不加 `enable-funding`**、disable 里包含 `venmo,paylater,card` |
| 4 | `paypal.Buttons` | 不传 `fundingSource` | **`fundingSource: window.paypal.FUNDING.PAYPAL`**（只渲染 PayPal 钱包按钮） |
| 5 | UI | 金额/币种 + 按钮 + 结果 | 增加**回头买家状态卡**（Customer ID / PayPal email / Payer ID） |
| 6 | POST body | `nonce + amount + currency + paymentType + payerEmail/Phone/Country` | **相同**（不传 customerId；客户是服务端固定常量） |
| 7 | 服务端 `transaction.sale` | `customer: { firstName, ... }`（会创建/关联客户） | **不传 `customer` / `customerId`**；只保留 billing/shipping/lineItems/descriptor + `options.paypal` |
| 8 | Vault 写入 | 无 | **无**（不设 `storeInVaultOnSuccess`；不重复入库） |

### 3.4 完整链路

```
1. GET /braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer?currency=&amount=
   → gateway.customer.find('demo-cust-00008')
       ├─ 找到且有 vaulted PayPal（billingAgreementId）→ returningBuyer = true
       ├─ 找到但无 vaulted PayPal → returningBuyer = false（警告 + 按钮仍可用）
       └─ 找不到 → customerExists = false（警告 + 按钮仍可用）
   → clientToken.generate({ merchantAccountId, customerId? })
   → render EJS（注入状态卡数据 + window.DEMO）
2. CDN 加载 client.min.js + paypal-checkout.min.js（3.144.0）
3. braintree.client.create({ authorization: clientToken })
4. braintree.paypalCheckout.create({ client, autoSetDataUserIdToken: true })
5. loadPayPalSDK({ currency, intent:'capture', components:'buttons',
                    'buyer-country':'US', commit:true, 'disable-funding': ... })
   → 动态加载 PayPal JS SDK v5；PayPal 脚本带 data-user-id-token（Braintree 自动注入）
6. paypal.Buttons({ fundingSource: paypal.FUNDING.PAYPAL, createOrder, onApprove, onCancel, onError })
   - createOrder: 从 DOM 读当前金额 → createPayment({ flow:'checkout', amount, currency,
                    intent:'capture', userAction:'COMMIT', ... })
   - onApprove:   tokenizePayment(data, cb) → payload.nonce
7. 前端 POST { nonce, paymentType, amount, currency, payerEmail, payerPhone, payerCountry }
8. 服务端 transaction.sale：
   amount / paymentMethodNonce / merchantAccountId（按币种，BT-2）/
   billing / shipping / taxAmount / purchaseOrderNumber / lineItems / descriptor /
   options.submitForSettlement:true / options.paypal（PayPalAccount 分支）
   —— 不传 customer / customerId / storeInVaultOnSuccess
9. 响应展示 transaction 全文 + `transaction.paypal`（payerEmail / payerId / paymentId / status）
```

### 3.5 为什么服务端不传 `customer` / `customerId`

- 本 demo 的回头买家身份完全由 **clientToken 的 customerId + `autoSetDataUserIdToken`** 建立；`transaction.sale` 只需要一次性的 payment method nonce。
- 不传 `customer` 可以避免 onetime 的参数语义（`customer` 用于“新建客户 + 新支付方式入库”）误创建新客户。
- 不传 `customerId` 可以避免 `transaction.sale` 把 nonce 再次挂到已有客户名下（潜在重复支付方式），也避免 `"Customer ID has already been taken"` 类错误。
- 交易仍会包含 `transaction.paypal`（payerEmail / payerId / paymentId / paymentStatus）与 billing/shipping/lineItems，足以证明扣款成功。
- 若后续希望交易在 Braintree 后台关联到 customer，可单独评估加 `customerId`（探针确认不重复入库后再加），**不在本 demo 首版范围**。

### 3.6 回头买家状态卡与降级

**状态卡（returningBuyer = true）：**

```
Returning buyer
✓ Vaulted PayPal account on file
Customer ID    demo-cust-00008
PayPal email   cwenup2025@personal.com
Payer ID       DFKK3Z9G7P8D4
```

**警告（returningBuyer = false）：**

- `customerExists = true` 但无 vaulted PayPal：
  > No vaulted PayPal account found for **demo-cust-00008**. The PayPal button will behave like a normal one-time checkout. Vault a PayPal account first with **PayPal Vault (No Purchase)** using suffix **00008**, then reload.
- `customerExists = false`：
  > Customer **demo-cust-00008** was not found. The PayPal button will behave like a normal one-time checkout. Create/vault the customer first with **PayPal Vault (No Purchase)** using suffix **00008**, then reload.

两种情况下：

- **按钮仍然渲染**，走普通 one-time 流程（clientToken 不带 customerId、`autoSetDataUserIdToken: false`）
- 警告里的链接指向 `/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase`
- 页面永远不因为 customer 不存在而 500

### 3.7 为什么只做 PayPal 钱包

- 官方 returning-customer 的核心是 PayPal wallet 的 Billing Agreement / Change payment method；Venmo / Pay Later / 卡不产生同类回显。
- `loadPayPalSDK` 显式 `disable-funding: venmo,paylater,card,...`，`paypal.Buttons` 显式 `fundingSource: paypal.FUNDING.PAYPAL`，确保页面只有一个确定性的 PayPal 按钮。
- Pay Later 若将来需要，官方要求“同时渲染 Pay Later 按钮”，属于另一个 demo/扩展，本 demo 不做。

## 4. 已知限制 / 不做的事

| # | 限制 | 说明 |
|---|------|------|
| 1 | Change payment method 链接在 PayPal 弹窗内 | 我们无法在页面上强制显示、改文案或改样式；由 PayPal 根据买家/BA 状态决定 |
| 2 | 必须用拥有该 vaulted BA 的 PayPal 买家登录 | 本 demo 对应 `cwenup2025@personal.com`；换成其他 PayPal 账号不会触发 returning-customer 体验 |
| 3 | vaulted PayPal 账户 `default=false` | 官方要求是“有 vaulted Billing Agreement”，未要求 default；若实测不触发，手动设为 default 后复测（探针项） |
| 4 | 不集成 Pay Later / Venmo / 卡 | 只验证 PayPal 钱包路径 |
| 5 | 不采集 deviceData | 与 onetime 一致，无 dataCollector |
| 6 | 无 3DS | PayPal 无 3DS 流程 |
| 7 | 不写 Vault | 不调用 `storeInVaultOnSuccess`、不调用 `paymentMethod.create` |
| 8 | 不做 MIT / 直接用 vault token 扣款 | 本 demo 是 returning customer 的 one-time flow，必须经过 PayPal 弹窗 |
| 9 | 不新增 / 不修改数据库行 | 用户已写入；本次无 SQL |
| 10 | 不做自动测试 | 用户人手测试；只做 `node --check` |

## 5. 待实测确认项（留白，不预填结论）

> ⚠️ Braintree PayPal 的 Returning customer experience 在本 repo 中**从未实测过**。以下各项**留白**，由用户人手测试后回填 `docs/debug-log.md`，文档中不预填假结论。

| # | 待确认 | 为什么不确定 / 影响 | 兜底 |
|---|--------|--------------------|------|
| R1 | `paypalCheckout.create({ autoSetDataUserIdToken: true })` 是否被 3.144.0 接受 | 官方指南明确要求，但本地 API reference 未列出 create options；若被忽略，PayPal 不会识别回头买家 | 探针检查 PayPal script 的 `data-user-id-token`；若无值，升级 braintree-web 3.x 到支持该选项的版本，结论记 debug-log |
| R2 | PayPal script 是否带 `data-user-id-token` | 这是 returning-customer / view-edit-FI 生效的关键 | 同上；**不要**手动设置 `user-id-token`（会关闭 view/edit FI flow） |
| R3 | 弹窗内是否真的出现 **Change payment method** 链接 | 官方文档描述，但受买家账号 / BA 状态 / 沙盒配置影响 | 确认登录的是 `cwenup2025@personal.com`；确认 BA 未 revoked；尝试把 vaulted PayPal 设为 default；仍不出现则记 debug-log 并联系 Braintree/PayPal 支持 |
| R4 | `default=false` 是否影响 returning-customer 识别 | 官方只要求“有 vaulted BA”，未提 default | 若 R3 失败，手动把该 PayPal 支付方式设为 default 后复测 |
| R5 | 真实扣款后 `transaction.paypal` 的字段结构 | 预期含 payerEmail / payerId / paymentId / paymentStatus；用于结果展示 | 探针打印完整 transaction；按实际字段调整展示 |
| R6 | 不传 `customerId` 的 `transaction.sale` 是否完全无副作用 | 我们刻意避免重复入库；需确认不会隐式 vault | 探针检查 customer 的 paymentMethods 数量是否仍为 1；若新增，记录并评估 |
| R7 | EUR 币种下 vaulted PayPal 是否能完成扣款 | PayPal BA 跨币种理论可行，但沙盒买家资金源可能限制 EUR | 先测 USD；EUR 若失败，记录具体错误并保留 USD 为默认 |

## 6. 完成标准（可验证）

- [ ] `/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer` 页面可访问，sandbox-card 布局与 onetime 一致
- [ ] 控件区完整：Currency(USD/EUR) + Amount 输入；无 Customer ID 输入框（固定只读）
- [ ] 状态卡显示 `demo-cust-00008`、`cwenup2025@personal.com`、`DFKK3Z9G7P8D4`、`✓ Vaulted PayPal account on file`
- [ ] 页面加载后只渲染 PayPal 钱包按钮（`fundingSource: PAYPAL`；无 Venmo/Pay Later/卡）
- [ ] 点按钮 → 用 `cwenup2025@personal.com` 登录 PayPal 沙盒 → **弹窗内出现 Change payment method 链接**（R3）→ 可直接继续或更换资金来源 → 回跳
- [ ] 回跳后自动 tokenize → 自动 POST → 页面显示 ✓ + transactionId + status
- [ ] 响应面板显示完整 transaction，且 `transaction.paypal.payerId` 与 `DFKK3Z9G7P8D4` 一致（R5）
- [ ] 扣款后该 customer 名下 PayPal 支付方式仍为 1 个（无重复入库，R6）
- [ ] 弹窗内取消 → info 样式取消提示（非错误）
- [ ] 修改金额后再次支付 → transaction.amount 与 lineItems.unitAmount 为新金额
- [ ] **金额锁定**：点按钮后 amount input disabled；扣款金额 = PayPal 弹窗批准的 `createPayment` 金额（`pendingAmount`），弹窗打开后改 input 不会改变扣款金额
- [ ] 非法金额（0 / NaN / 负数）→ 服务端 400 `invalid amount`，不静默回落
- [ ] USD ↔ EUR 切换 → reload → 按钮正常渲染；交易按对应 merchantAccountId 结算
- [ ] 若 customer 不存在或无 vaulted PayPal → 显示警告，按钮仍可走普通 one-time 流程（页面不 500）
- [ ] 客户端 JS 包含 `inspect()` 探针（前缀 `[websdk-jsv5-paypal-vault-return-buyer-PROBE]`），关键对象均打印
- [ ] Supabase 行已存在（已核验），重启 demo-hub 后首页出现 `PayPal Vault (Returning Buyer)` 卡片
- [ ] 无 SQL 执行步骤；无自动测试文件

## 7. 关联文档

- 后端设计：`docs/design/braintree/2026-10-20-design-be-braintree-websdk-jsv5-paypal-vault-return-buyer.md`
- 前端设计：`docs/design/braintree/2026-10-20-design-fe-braintree-websdk-jsv5-paypal-vault-return-buyer.md`
- 实现计划：`docs/plans/braintree/2026-10-20-plan-braintree-websdk-jsv5-paypal-vault-return-buyer-v1.md`
- 参考文档：`docs/reference/braintree/braintree-paypal-vaulted-payments-v3.md`（Returning customer experience）、`braintree-paypal-checkout-with-vault-flow-v3.md`（Returning customer）、`braintree-paypal-client-side-javascript-v3.md`（v3 组件路径）、`braintree-web-PayPalCheckout.md`（createPayment / loadPayPalSDK / tokenizePayment API）
- 模板参考：`docs/req/braintree/2026-08-25-req-braintree-websdk-jsv5-paypal-onetime.md`
- 兄弟 demo：`docs/req/braintree/2026-09-11-req-braintree-websdk-jsv5-paypal-vault-with-purchase.md`、`docs/req/braintree/2026-09-04-req-braintree-websdk-jsv5-paypal-vault-without-purchase.md`
- Braintree 规则：`apps/demo-hub/src/routes/braintree/CLAUDE.md`（BT-1 ~ BT-8）
