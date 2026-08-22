# 需求 — Braintree Hosted Fields Vault without Purchase（+ 卡验证）

> 日期：2026-08-22 · 范围：demo-hub · provider=braintree · sdk_version=server-sdk · product_key=hosted-fields-vault-without-purchase

## 1. 目标

在 demo-hub 新增 Braintree **Hosted Fields Vault without Purchase** 集成 demo：

- 页面路由：`GET /braintree/server-sdk/hosted-fields-vault-without-purchase`
- API 路由：`POST /braintree/server-sdk/api/hosted-fields-vault-without-purchase/vault`

用 Hosted Fields 自定义卡片字段（PCI SAQ A）收集信用卡，**不下单（no sale）**，服务端把该卡存入一个（可能是全新的）Braintree **Customer** 的 Vault，并在入库时做**卡验证（card verification，`options.verifyCard: true`）**。这是 Braintree 推荐的「先验证、再入库」最佳实践在 Hosted Fields（仅信用卡）场景下的独立展示。

与现有两个 demo 的关系：
- 相对 `hosted-fields-vault-with-purchase`（下单同时 `storeInVaultOnSuccess` 存卡）：本 demo **不下单**，走 `customer.create` + `paymentMethod.create`，卡验证由 `verifyCard` 显式触发，而非依赖 `transaction.sale`。
- 相对 `dropin-vault-without-purchase`（Drop-in 层、覆盖全 5 种支付方式）：本 demo 用 **Hosted Fields 自定义卡片字段**，**仅信用卡一种**，无 PayPal / Apple Pay / Google Pay / Venmo 分支（无 BT-5/BT-6/BT-7 品牌映射）。

## 2. 硬性约束（用户明确要求）

1. **参考文档**（位于 `docs/reference/braintree/`）：
   - Hosted Fields 前端集成：`braintree-hosted-fields-setup-integration-v3.md`
   - 支付方式服务端 API：`braintree-payment-methods-node.md`
   - 卡验证工作原理：`braintree-vault-card-verification.md`
   - 卡验证服务端 API（`options.verifyCard` / 验证结果对象）：`braintree-credit-cards-node-card-verification.md`
2. **前端所有 demo 内容参考 `hosted-fields` demo**（三件套逐字复制为基线）。
3. **本次做 vault 卡验证**：入库走 `paymentMethod.create` 的 `options.verifyCard: true`。
4. **不 create sale**：无 `transaction.sale`，无法复用 `_factory.js`（工厂只做 sale），本 demo 用自定义路由。
5. **新客户处理参考 `dropin-vault-without-purchase`**：find-first 分支（不存在 → `customer.create`；存在 → 直接挂卡）。
6. **不要金额 UI**（because "without"）：移除 amount 输入框，`clientToken` 与 vault 调用不涉及金额。
7. **无 Save card 复选框**（brainstorm 确认）：without-purchase 场景下「存卡」就是唯一目的，不需要开关；**主按钮从 "Pay Now" 改为 "Save Card"**。
8. **流程用 brainstorm 讨论后确认**（已完成，结论见第 3 节）。

## 3. 关键设计决策（brainstorm 已确认）

### 3.1 前端 = Hosted Fields demo 基线 + Customer ID 输入框，去掉金额与复选框

以 `hosted-fields`（`.ejs` / `public/js` / route）三件套为基础复制，改动：

- **移除**：金额输入框（`amount-input`）、金额相关 currency×amount 拼接（保留 currency 选择器，仅用于选 merchantAccountId）。
- **移除**：任何 Save card 复选框（本 demo 无此控件）。
- **新增**：Customer ID 输入框（搬 `dropin-vault-without-purchase.ejs` / `hosted-fields-vault-with-purchase.ejs` 写法）—— 固定前缀 `demo-cust-`（`<span>`）+ 可编辑后缀 `<input>`，后缀**默认 `00005`**，**始终启用**（无复选框联动禁用）。
- **改按钮**：主按钮文案 `Pay Now` → **`Save Card`**；reset 按钮 `Save Another`。
- **保留**：卡种图标、Hosted Fields 三字段、8 个 Hosted Fields 事件、3DS toggle（见 3.3）、inspect 探针、币种切换 reload。

### 3.2 后端 = dropin-vault-without-purchase 的 paymentMethod.create 段（仅信用卡）

- GET：`clientToken.generate({ merchantAccountId })`（BT-2，按币种），**不注入 `defaultAmount`**。clientToken **不带 customerId**（始终全新录入，见 dropin 版 F5 取舍）。
- POST `/vault`：find-first 客户处理 + `paymentMethod.create`（`verifyCard: true`）。
- `paymentType` 恒为 `'CreditCard'`（Hosted Fields 只处理卡），因此 `verifyCard` 恒 true，无卡类/非卡类分流。

### 3.3 3DS 开关保留（brainstorm 确认：Include 3DS toggle）

- 保留 `hosted-fields` demo 的 3DS toggle（`#threeds-toggle`）与 `verifyWith3DS` / `liabilityOk`（规则 BT-8）。
- 与卡验证正交并存：`tokenize` → 可选 `verifyWith3DS`（产出 3DS nonce）→ `sendVault(nonce)`；服务端 `paymentMethod.create` 再对该 nonce 做 `verifyCard`（$0/$1 授权 + AVS/CVV）。两者独立，均执行。
- 3DS 用的内部 `VERIFICATION_AMOUNT`（如 `"1.00"`）仅喂给 `threeDSecure.verifyCard`，**不展示、不扣款**（沿用 dropin-vault-without-purchase.js 的做法）。

### 3.4 卡验证配置（brainstorm 确认：默认金额 + 丰富结果面板）

- 服务端 `paymentMethod.create` 的 `options`：`verifyCard: true` + `verificationMerchantAccountId: pickMerchantAccountId(currency)` + `makeDefault: true`。
- **不显式指定 `verificationAmount`**，让 gateway 自动 $0/$1（见卡验证文档）；后续如需演示自定义金额再加 UI（本次不做）。
- 结果面板突出：`verification.status`、`processorResponseCode` / `processorResponseText`、`cvvResponseCode`、`avsPostalCodeResponseCode` / `avsStreetAddressResponseCode`、`gatewayRejectionReason`（status=gateway_rejected 时）。

### 3.5 币种 / merchantAccountId（规则 BT-2）

- USD → `BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID`，EUR → `BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID`。
- GET 的 `clientToken.generate` 与 POST 的 `verificationMerchantAccountId` 必须一致；切币种 reload；切 Customer ID 不影响 clientToken，无需 reload。

### 3.6 代码组织 —— 全新 3 个文件（不复用/分支 hosted-fields.js）

- `src/routes/braintree/server-sdk/hosted-fields-vault-without-purchase.js`（自定义 Router，仿 dropin-vault-without-purchase）
- `src/views/braintree/server-sdk/hosted-fields-vault-without-purchase.ejs`
- `src/public/js/braintree/server-sdk/hosted-fields-vault-without-purchase.js`

## 4. 完成标准（可验证）

- [ ] 首页 Braintree → server-sdk 分组出现新卡片，可进入
- [ ] 页面渲染成功：Hosted Fields 三字段加载，**无金额输入框、无 Save card 复选框**，Customer ID 显示前缀 `demo-cust-` + 默认后缀 `00005`，主按钮显示 **"Save Card"**
- [ ] **新 id**：改后缀 → 用测试卡提交 → 服务端 `customer.create` + `paymentMethod.create`，响应含 vault `token`，且 `verification.status = verified`（成功卡）
- [ ] **已存 id**：用同一后缀再提交 → 不报 "Customer ID has already been taken"，走 find-first 已存分支，直接给已有 customer 挂新卡
- [ ] **卡验证失败卡**：用会被拒的测试卡 → 响应 `success=false`，展示 `verification.status`（processor_declined / gateway_rejected）+ 原因码，且卡**未入库**
- [ ] **3DS 开关打开** + 3DS 测试卡 → challenge 完成后仍成功入库（3DS 与卡验证正交）
- [ ] 切 USD → EUR（reload）→ 正常入库（`verificationMerchantAccountId` 与 clientToken 的 MID 一致）
- [ ] 空后缀提交 → 后端兜底生成 id，入库成功
- [ ] 后端日志打印完整 `customer.create` / `paymentMethod.create` 参数
- [ ] `[hf-PROBE]` inspect 覆盖 client / hostedFields / tokenizePayload / 3DS / vault 响应（含 verification 结构）

## 5. 关联文档

- BE 设计：`docs/design/braintree/2026-08-22-design-be-hosted-fields-vault-without-purchase.md`
- FE 设计：`docs/design/braintree/2026-08-22-design-fe-hosted-fields-vault-without-purchase.md`
- 实现计划：`docs/plans/braintree/2026-08-22-plan-hosted-fields-vault-without-purchase-v1.md`
- 参考文档：
  - `docs/reference/braintree/braintree-hosted-fields-setup-integration-v3.md`
  - `docs/reference/braintree/braintree-payment-methods-node.md`
  - `docs/reference/braintree/braintree-vault-card-verification.md`
  - `docs/reference/braintree/braintree-credit-cards-node-card-verification.md`
- 参考实现（模板）：
  - `hosted-fields`（前端三件套主模板）
  - `dropin-vault-without-purchase`（后端 find-first + `paymentMethod.create` + `verifyCard` 模板）
  - `hosted-fields-vault-with-purchase`（Customer ID 输入框 + 3DS toggle 模板）
- 总览：`docs/req/braintree/2026-06-11-req-braintree.md`
