# 需求：Braintree Drop-in Vault（不下单）+ 卡验证

- **日期**：2026-08-20
- **Provider / SDK**：braintree / server-sdk
- **product_key**：`dropin-vault-without-purchase`
- **路由**：`GET /braintree/server-sdk/dropin-vault-without-purchase`
- **API**：`POST /braintree/server-sdk/api/dropin-vault-without-purchase/vault`

---

## 1. 背景与目标

现有 `dropin-vault-with-purchase` 演示的是"下单的同时把新客户的支付方式存入 Vault"（`transaction.sale` + `storeInVaultOnSuccess`）。

本次新增 `dropin-vault-without-purchase`，演示**在不产生任何交易的前提下，把支付方式存入 Vault，并对卡类支付方式做卡验证（card verification）**。这是 Braintree 推荐的"先验证、再入库"最佳实践的独立展示。

**完成标准（可验证）：**
- 首页 Braintree → server-sdk 分组出现 "Drop-in Vault (No Purchase)" 卡片。
- 页面用 Drop-in UI 收集支付方式，点击按钮后**不下单**，服务端把该支付方式存入指定 customer 的 Vault。
- 卡类支付方式（信用卡 / Apple Pay）走 `verifyCard`，结果区展示 **vault token + 验证结果**（status、processorResponseCode/Text、CVV/AVS 码）。
- 非卡类（PayPal / Venmo）正常入库，不做卡验证。
- 验证失败的卡**不入库**，页面显示失败原因。

---

## 2. 范围内（In Scope）

- **支付方式：全 5 种** —— Card、Apple Pay、Google Pay、PayPal、Venmo。
- **卡验证**：按 `payload.type` 决定是否传 `verifyCard`：
  - `CreditCard` / `ApplePayCard` / `AndroidPayCard` → `verifyCard: true`
  - `PayPalAccount` / `VenmoAccount` → 不传 `verifyCard`
  - `AndroidPayCard` 是否接受 `verifyCard` 需 sandbox 探针确认（参考文档只覆盖 Card + Apple Pay）。
- **⚠️ Apple Pay / Google Pay 的无购买 vault 受官方限制（见 §4「钱包 vault 限制」）**：本 demo 保留这两种支付方式，但明确标注限制、并把它们作为**探针实测项**——跑得通就留，sandbox 报错就在文档记录原因（遵循项目「先探针再定型」原则）。
- **客户处理**：find-first 分支
  - 客户不存在 → `customer.create`（只建客户资料，不带 nonce）→ `paymentMethod.create`
  - 客户已存在 → 直接 `paymentMethod.create`
- **3DS 开关**：保留（同 with-purchase）。
- **币种选择器**：保留（USD / EUR，决定 `merchantAccountId` 与钱包币种）。
- **结果展示**：突出 vault token + 验证结果字段。

## 3. 范围外（Out of Scope）

- **金额输入框**：移除（本 demo 不下单，第 6 条要求）。
- **PayPal Credit（`paypalCredit`）**：移除（Credit 仅支持 checkout 流程，不适合无下单的 vault）。
- 后续用已 vault 的 token 发起交易（属于 `-return` 类 demo，本次不做）。
- 生产环境 Google Pay `merchantId` 配置（sandbox 不需要）。

---

## 4. 关键约束与规则

### 4.0 ⚠️ 钱包 vault 限制（Apple Pay / Google Pay）

Apple/Google Pay 的「无购买 vault」不是普通支付方式，受 Braintree 明确限制：

- 参考文档 `braintree-applepay-card-verification-ruby.md`：**"Apple Pay cards can only be saved to your Vault for specific use cases"**（recurring / MIT）；vaulted 卡发起交易须为 merchant-initiated（`transaction_source: unscheduled/recurring/installment`）。
- **Apple Pay**（`braintree-payment-methods-apple-pay.md`）：Apple Pay 卡（DPAN 设备令牌）**可以 vault** 用于 recurring / split shipment；但**仅限未来 MIT**，不能用于「顾客在场」的未来交易（否则被拒）。
- **Google Pay**（`braintree-payment-methods-google-pay.md`）：按存储位置区分——
  - Google 账户卡（≈ `PAN_ONLY`）：可 vault 用于未来交易 + recurring（最宽）。
  - 设备卡（≈ `CRYPTOGRAM_3DS`）：**仅**能 vault 用于 recurring / MIT。
  - **Google Pay account（PayPal-via-GPay）：完全不能 vault**。
  - 前端 `allowedAuthMethods` 请求 `['PAN_ONLY','CRYPTOGRAM_3DS']` 让两类卡都能进流程。
- **结论**：本 demo 保留 Apple/Google Pay，但视为「best-effort + 探针实测」；Apple/Google Pay 的 vault 语义是「为未来 MIT 存卡」，sandbox 若报错（尤其 PayPal-via-GPay），记入 debug-log。


- **不调用 `transaction.sale`**：无法复用 `_factory.js`（工厂只做 sale），本 demo 用完全自定义路由。
- **BT-2**：`clientToken.generate` 与 vault 调用的 `merchantAccountId` 必须一致（按币种选取），切币种必须 reload 页面。
- **BT-3**：Drop-in `card.vaultCard: false`，真正入库在服务端 `paymentMethod.create` 完成。
- **BT-4 / BT-5**：Apple Pay `applePaySessionVersion: 4`；billingContact 从 `payload.details.rawPaymentData.billingContact` 提取。
- **BT-6**：PayPal 买家联系方式从 `payload.details` 提取。
- **BT-7**：`payload.type` 对应表沿用。
- **Inspect/Probe**：JS 文件必须含 `inspect()` 及关键探针（instance / payload / verification 结果）。
- **凭证**：`merchantAccountId` 等从 `.env` 读取，不 hardcode。

---

## 5. 参考文档

- `docs/reference/braintree/braintree-payment-methods-node.md` —— `paymentMethod.create` / update / find / delete
- `docs/reference/braintree/braintree-vault-card-verification.md` —— 卡验证工作原理（$0/$1 授权后自动 void）
- `docs/reference/braintree/braintree-credit-cards-node-card-verification.md` —— `options.verifyCard` / `verificationAmount` / 验证结果对象
- `docs/reference/braintree/braintree-applepay-card-verification-ruby.md` —— Apple Pay 卡验证（一次性请求 vs 控制台开关）
- `docs/reference/braintree/braintree-customers-node.md` —— `customer.create` / find / update
- `docs/reference/braintree/simple-server.md` —— clientToken 生成
- `docs/reference/braintree/braintree-drop-in-setup-integration-v3.md` —— Drop-in 前端集成（PayPal `flow: 'vault'`、Venmo 服务端 vault、Apple/Google Pay paymentRequest）
- 现有实现参照：`dropin-vault-with-purchase`（路由 / JS / EJS）
