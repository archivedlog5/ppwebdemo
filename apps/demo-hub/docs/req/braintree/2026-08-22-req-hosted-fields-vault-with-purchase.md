# 需求 — Braintree Hosted Fields Vault with Purchase Demo

> 日期：2026-08-22 · 范围：demo-hub · provider=braintree · sdk_version=server-sdk · product_key=hosted-fields-vault-with-purchase

## 1. 目标

在 demo-hub 新增 Braintree **Hosted Fields Vault with Purchase** 集成 demo，路由 `/braintree/server-sdk/hosted-fields-vault-with-purchase`。展示自定义卡片字段（Hosted Fields，PCI SAQ A）在完成一次卡片购买的同时，把买家新建为 Braintree **Customer** 并将其卡片存入 Vault（`transaction.sale` 的 "New customer with new payment method" 模式 + `options.storeInVaultOnSuccess: true`）。

与现有两个 demo 的关系：
- 相对 `hosted-fields`（每次匿名一次性扣款，不建 Customer、不存 Vault）：本 demo 多一个 **Save card 复选框** + **Customer ID 输入框**，勾选时首单即建档并存卡。
- 相对 `dropin-vault-with-purchase`（Drop-in 层、覆盖全部支付方式）：本 demo 用 **Hosted Fields 自定义卡片字段**，仅覆盖信用卡一种支付方式。

## 2. 硬性约束（用户明确要求）

1. **参考文档**：位于 `docs/reference/braintree/`。
2. **产品范围**：本次做 vault 相关 demo（Hosted Fields 信用卡的 vault）。
3. **前端所有 demo 内容参考 `hosted-fields` demo**，只像其他 PayPal ACDC vault demo 一样**加一个默认勾选的 Save card 复选框**。
4. **`transaction.sale` 方法**：参考 `braintree-transaction-sale-node.md` 的 "Storing in Vault" 一节 —— 走 **new customer with new payment method** 模式（`customer: { id }` + `options.storeInVaultOnSuccess: true`），且 customer ID 需要一个**默认值**、同时**用户可编辑**，参考 `dropin-vault-with-purchase` demo 的实现。
5. **流程用 brainstorm 讨论后确认**（已完成，结论见第 3 节）。

## 3. 关键设计决策（brainstorm 已确认）

### 3.1 前端 = Hosted Fields demo + 2 处新增

以 `hosted-fields.ejs` / `hosted-fields.js`（public/js）三件套为基础**逐字复制**，只做两处新增：

1. **Save card 复选框**（`#save-card`，**默认勾选**）：文案与视觉对齐 PayPal ACDC vault demo —— "Save card for future purchases (`store_in_vault: ON_SUCCESS`)"。
2. **Customer ID 输入框**：直接搬用 `dropin-vault-with-purchase.ejs` 的写法 —— 固定前缀 `demo-cust-`（`<span>`）+ 可编辑后缀 `<input>`，后缀默认 `00001`。

其余（卡种图标、8 个 Hosted Fields 事件、`liabilityOk` 3DS 门、inspect 探针、reset 按钮、币种切换 reload）全部保留不变。

### 3.2 Save card 未勾选时的行为（brainstorm Q1 确认：Plain sale, no vault, no customer）

- **未勾选** → `transaction.sale` **不加** `storeInVaultOnSuccess`、**不传** `customer` / `customerId`，等同现有 `hosted-fields` 的普通一次性扣款；同时前端把 Customer ID 输入框**置灰/禁用**。
- **勾选（默认）** → 加 `options.storeInVaultOnSuccess: true` + 建档 / 存卡逻辑（见 3.4）。

### 3.3 3DS 开关保留（brainstorm Q2 确认：Keep 3DS toggle）

- 保留 `hosted-fields` demo 的 3DS toggle（`#threeds-toggle`）与 `verifyWith3DS` / `liabilityOk`（规则 BT-8）。
- Hosted Fields 下 vault 完全在服务端（`storeInVaultOnSuccess`），与 3DS **正交**：`tokenize` → 可选 `verifyWith3DS` → `sendSale(nonce, 3dsInfo)`，vault 由后端根据 `saveCard` 决定。**规则 BT-3 的 `vaultCard:false` 冲突是 Drop-in 专属，不适用于 Hosted Fields。**

### 3.4 Customer ID 默认值、编辑方式与"新客户"模式

- 前端提交时拼接 `customerId = 'demo-cust-' + 后缀输入值`，随 `nonce` 一起 POST。
- 后端走 **new customer with new payment method**（`customer: { id, ... }` + `storeInVaultOnSuccess: true`）。
- **重复提交同一 Customer ID 的兜底**：沿用 `dropin-vault-with-purchase` 的「先查后分流」——`customer.find(id)` 存在则改用顶层 `customerId`（给已有 Customer 挂新卡），不存在则用 `customer:{id,...}`。否则撞到已存在 ID 会报 `Customer ID has already been taken`（见 `dropin-vault-with-purchase` 的 debug-log）。
- 后缀为空/纯空白时后端兜底生成一个 id。

### 3.5 支付方式范围 —— 仅信用卡

Hosted Fields 只处理卡片，**不含** PayPal / Apple Pay / Venmo / Google Pay 分支，`buildTransaction` 相较 `dropin-vault-with-purchase` 大幅简化（无 BT-5/BT-6/BT-7 的品牌专属映射）。

### 3.6 币种 / merchantAccountId（规则 BT-2，沿用 hosted-fields）

- USD → `BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID`，EUR → `BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID`。
- `clientTokenOptions`（GET）与 `buildTransaction`（POST）两处 merchantAccountId 必须一致。切币种 reload；切 Customer ID / Save card 不影响 clientToken，无需 reload。

### 3.7 代码组织 —— 全新 3 个文件

不复用/分支 `hosted-fields.js`，新建：
- `src/routes/braintree/server-sdk/hosted-fields-vault-with-purchase.js`
- `src/views/braintree/server-sdk/hosted-fields-vault-with-purchase.ejs`
- `src/public/js/braintree/server-sdk/hosted-fields-vault-with-purchase.js`

## 4. 完成标准（可验证）

- [ ] `/braintree/server-sdk/hosted-fields-vault-with-purchase` 渲染成功，Hosted Fields 三字段加载，Save card 复选框默认勾选，Customer ID 输入框显示固定前缀 `demo-cust-` + 默认后缀 `00001`
- [ ] **Save card 勾选**：修改 Customer ID 后用测试卡支付成功 → 响应 `transaction.customer.id` 等于用户输入值，且卡片已存入 Vault（`transaction.creditCard.token` 存在）
- [ ] **Save card 未勾选**：Customer ID 输入框置灰，支付成功但**不建 Customer、不存 Vault**（响应无 customer.id / 无 token）
- [ ] 3DS 开关打开时用 3DS 测试卡（MC `5200000000002151` / Amex `340000000002534`）完成 challenge → 支付成功且（勾选时）存卡
- [ ] 切 USD → EUR（reload）→ 正常支付成功（merchantAccountId 一致）
- [ ] 重复用同一 Customer ID 勾选提交 → 不报 "Customer ID has already been taken"，改为给已有 Customer 挂新卡
- [ ] 清空后缀输入框后提交时后端兜底生成一个，交易仍成功
- [ ] 后端日志打印完整 `buildTransaction` 参数（含条件性 `customer.id` 与 `options.storeInVaultOnSuccess`）
- [ ] `[hf-PROBE]` inspect 覆盖 client / hostedFields / tokenizePayload / 3DS / transaction 响应

## 5. 关联文档

- BE 设计：`docs/design/braintree/2026-08-22-design-be-hosted-fields-vault-with-purchase.md`
- FE 设计：`docs/design/braintree/2026-08-22-design-fe-hosted-fields-vault-with-purchase.md`
- 实现计划：`docs/plans/braintree/2026-08-22-plan-hosted-fields-vault-with-purchase-v1.md`
- 参考文档：
  - `docs/reference/braintree/braintree-transaction-sale-node.md`（"Storing in Vault" 一节）
  - `docs/reference/braintree/braintree-hosted-fields-setup-integration-v3.md`
  - `docs/reference/braintree/braintree-web-hosted-fields-module.md`
- 参考实现（三件套模板）：
  - `hosted-fields.js` / `hosted-fields.ejs` / `public/js/.../hosted-fields.js`（前端主模板）
  - `dropin-vault-with-purchase.js`（后端 vault + Customer ID 先查后分流模板）
  - `paypal/jssdk-v6/vault-acdc-with-purchase.ejs`（Save card 复选框模板）
- 总览：`docs/req/braintree/2026-06-11-req-braintree.md`
