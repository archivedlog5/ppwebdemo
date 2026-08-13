# 需求 — Braintree Drop-in UI Vault with Purchase Demo

> 日期：2026-07-23 · 范围：demo-hub · provider=braintree · sdk_version=server-sdk · product_key=dropin-vault-with-purchase

## 1. 目标

在 demo-hub 新增 Braintree Drop-in UI **Vault with Purchase** 集成 demo，路由 `/braintree/server-sdk/dropin-vault-with-purchase`。展示 Drop-in UI 完成一次购买的同时，把买家新建为 Braintree **Customer** 并将其支付方式存入 Vault（`transaction.sale` 的 "New customer with new payment method" 模式）。区别于现有 `dropin-ui` demo（每次都是匿名一次性扣款，不建 Customer、不存 Vault），本 demo 演示"首单即建档 + 存卡/存账户"的电商常见场景。

## 2. 硬性约束（用户明确要求）

1. **参考文档**：位于 `docs/reference/braintree/`。
2. **产品范围**：本次做 vault 相关 demo（Drop-in 层面的 vault，覆盖 Drop-in 支持的全部支付方式，非仅信用卡）。
3. **client token 生成**：参考 `simple-server.md`（`gateway.clientToken.generate()`）。
4. **前端 Drop-in 集成**：参考 `braintree-drop-in-setup-integration-v3.md`。
5. **server side create sale**：参考 `simple-server.md`。
6. **`transaction.sale` 方法**：参考 `braintree-transaction-sale-node.md` 的 "Storing in Vault" 一节 —— 必须走 **new customer with new payment method** 模式（`customer: { id }` + `options.storeInVaultOnSuccess: true`），且 customer ID 需要一个**默认值**，同时**用户可编辑**。
7. **流程用 brainstorm 讨论后确认**（已完成，结论见第 3 节）。

## 3. 关键设计决策（brainstorm 已确认）

### 3.1 Vault 范围 —— Drop-in 全支付方式通用 Vault

- 不限定信用卡，Drop-in 支持的所有支付方式（card / PayPal / Venmo / Apple Pay / Google Pay）走同一条 vault 逻辑：`customer.id` + `options.storeInVaultOnSuccess: true`。
- 与现有 `dropin-ui` demo 的区别仅在于：多一个 Customer ID 输入框 + `buildTransaction` 里多传 `customer.id` 与 `storeInVaultOnSuccess`。

### 3.2 product_key 命名 —— `dropin-vault-with-purchase`

- 遵循项目 Vault 命名规范中的 `-with-purchase` 后缀（首次购买同时完成 Vault 签约）。
- 母架构设计文档（`2026-06-11-design-be-braintree.md`）中曾规划的 `vault-card-with-purchase` / `vault-paypal-with-purchase` 等品牌专属 key 已废弃（Supabase 中已删除，未实现），本 demo 是它们的替代品，覆盖全部支付方式。

### 3.3 Customer ID 默认值与编辑方式 —— 固定前缀 + 可编辑后缀输入框

- 页面提供一个输入框，视觉上分两段：固定不可编辑的前缀 `demo-cust-`（`<span>`）+ 可编辑的后缀 `<input>`，后缀默认值固定为 `00001`（非时间戳，每次刷新一致），用户可在支付前修改后缀。
- 提交时前端拼接完整 `customerId = 'demo-cust-' + 后缀输入值`，随 nonce 一起 POST 给后端，后端 `buildTransaction` 用 `extra.customerId` 填入 `customer.id`（无值时兜底生成一个）。
- 每次 Pay 会为新的 Customer ID 建一个新的 Braintree Customer（对应需求"必须是新用户"）；若用户不改后缀重复提交，命中同一个已存在的 Customer ID 时**不会**重复建 Customer / 也不会报错——后端会先查该 Customer 是否已存在，存在则改为"给已有 Customer 挂新支付方式"模式（`customerId` 而非 `customer:{id}`）。**2026-07-24 修正**：最初假设 Braintree 对 `customer:{id}` 按 upsert 处理、重复提交不会有问题，实测并非如此——`customer:{id}` 撞到已存在 ID 会报 `Customer ID has already been taken`，因此改为先探测再分流，详见 BE 设计文档 §10 与 `docs/debug-log.md`。

### 3.4 代码组织 —— 全新 3 个文件

不复用/分支 `dropin-ui.js`，新建：
- `src/routes/braintree/server-sdk/dropin-vault-with-purchase.js`
- `src/views/braintree/server-sdk/dropin-vault-with-purchase.ejs`
- `src/public/js/braintree/server-sdk/dropin-vault-with-purchase.js`

三个文件在 `dropin-ui.js` 三件套基础上复制并按 3.1/3.3 调整，Drop-in 配置（PayPal/Venmo/Apple Pay/Google Pay 全部字段、常量、3DS 开关等）保持与 `dropin-ui` 一致。

### 3.5 币种 / merchantAccountId（规则 BT-2，沿用 dropin-ui）

- USD → `BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID`，EUR → `BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID`。
- `clientTokenOptions`（GET）与 `buildTransaction`（POST）两处 merchantAccountId 必须一致。
- 切换币种页面 reload，切 Customer ID 不影响 clientToken，无需 reload。

### 3.6 Drop-in 配置（规则 BT-3/BT-4/BT-7，沿用 dropin-ui）

- `card.vaultCard: false` + 显式 CVV overrides（实际 vault 通过 `storeInVaultOnSuccess` 在服务端完成，不在 Drop-in 层）。
- Apple Pay `applePaySessionVersion: 4`，billingContact 提取/映射规则不变。
- PayPal 买家联系方式提取规则不变。
- `paymentOptionPriority`: card / paypal / venmo / paypalCredit / applePay / googlePay，与 dropin-ui 一致。

### 3.7 更新旧文档

母架构设计文档 `docs/design/braintree/2026-06-11-design-be-braintree.md` 中列出的 `vault-card-setup-only` / `vault-card-with-purchase` / `vault-paypal-setup-only` / `vault-paypal-with-purchase`（server-sdk + graphql 共 8 行占位）已不再规划，随本次一并更新为实际现状（`dropin-ui`、`hosted-fields` 已实现，新增 `dropin-vault-with-purchase`）。

## 4. 完成标准（可验证）

- [ ] `/braintree/server-sdk/dropin-vault-with-purchase` 渲染成功，Drop-in 容器加载全部支付方式，Customer ID 输入框显示固定前缀 `demo-cust-` 且后缀有默认值 `00001`
- [ ] 修改 Customer ID 后用测试卡支付成功 → 响应中 `transaction.customer.id` 等于用户输入的值
- [ ] 交易成功后 Braintree 后台（或响应 `transaction`）可见该笔交易关联了新建 Customer + 已存入 Vault 的 payment method（`paymentMethodToken` 存在）
- [ ] PayPal 走 Checkout with Vault（`flow: 'checkout'` + `requestBillingAgreement: true`），交易成功后 `transaction.paypal.implicitlyVaultedPaymentMethodToken` 存在（2026-07-24 新确认，见 BE/FE 设计文档）
- [ ] 不同支付方式（card / PayPal / Venmo）各测一次，均能新建 Customer 并 vault 成功
- [ ] 切 USD → EUR（reload）→ 正常支付成功（merchantAccountId 一致）
- [ ] 清空后缀输入框后提交时后端兜底生成一个，交易仍成功
- [ ] 后端日志打印完整 `buildTransaction` 参数（含 `customer.id` 与 `options.storeInVaultOnSuccess`）
- [ ] `[dropin-vault-PROBE]` inspect 覆盖 instance / payload / transaction 响应

## 5. 关联文档

- BE 设计：`docs/design/braintree/2026-07-23-design-be-dropin-vault-with-purchase.md`
- FE 设计：`docs/design/braintree/2026-07-23-design-fe-dropin-vault-with-purchase.md`
- 实现计划：`docs/plans/braintree/2026-07-23-plan-dropin-vault-with-purchase-v1.md`
- 参考文档：
  - `docs/reference/braintree/simple-server.md`
  - `docs/reference/braintree/braintree-drop-in-setup-integration-v3.md`
  - `docs/reference/braintree/braintree-transaction-sale-node.md`
  - `docs/reference/braintree/braintree-paypal-checkout-with-vault-flow-v3.md`（2026-07-24 新增：PayPal Checkout with Vault，`requestBillingAgreement` + `implicitlyVaultedPaymentMethodToken`）
- 总览：`docs/req/braintree/2026-06-11-req-braintree.md`
- 母架构设计（需同步更新）：`docs/design/braintree/2026-06-11-design-be-braintree.md`
- 参考实现（三件套模板）：`dropin-ui.js` / `dropin-ui.ejs` / `dropin-ui.js`（public/js）
