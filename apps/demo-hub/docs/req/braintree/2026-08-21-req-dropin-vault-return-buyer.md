# 需求：Braintree Drop-in Vault（回头买家 / Return Buyer）

- **日期**：2026-08-21
- **Provider / SDK**：braintree / server-sdk
- **product_key**：`dropin-vault-return-buyer`
- **路由**：`GET /braintree/server-sdk/dropin-vault-return-buyer`
- **API**：`POST /braintree/server-sdk/api/dropin-vault-return-buyer/transaction`

---

## 1. 背景与目标

Vault 系列现有两个 demo：
- `dropin-vault-with-purchase`：新客户下单同时把支付方式存入 Vault（`transaction.sale` + `storeInVaultOnSuccess`）。
- `dropin-vault-without-purchase`：新客户不下单，仅入库 + 卡验证（`paymentMethod.create` + `verifyCard`）。

本次新增 `dropin-vault-return-buyer`，演示**回头买家用已存的支付方式再次购买**：`clientToken.generate` 带 `customerId`，Drop-in 直接显示该客户已 vault 的支付方式，买家选一个（或新增）→ 真实 `transaction.sale` 扣款。

参考：`braintree-web-drop-in-customization-v3.md` §"Display a saved payment method"——
> If you pass a `customer_id` when generating a client token, Drop-in will display that customer's saved payment methods and automatically add any newly-entered payment methods to their Vault record.

**完成标准（可验证）：**
- 首页 Braintree → server-sdk 分组出现 "Drop-in Vault (Return Buyer)" 卡片。
- 客户存在时：Drop-in 显示其已 vault 方式，选中 → `transaction.sale` 扣款成功，结果文案标「used saved method」。
- 客户不存在时：不报 500，显示空状态提示条 + 全新录入；新增方式下单后创建客户并 vault，文案标「new method (now saved)」。
- 自举闭环：新增方式后用同一 Customer ID reload → 出现在已存方式列表。

---

## 2. 范围内（In Scope）

- **回头买家核心机制**：`clientToken.generate({ merchantAccountId, customerId })` → Drop-in 显示已存方式（用户第 1 题确认：核心动作是 `transaction.sale`）。
- **支付方式：全 5 种** —— Card、PayPal、Venmo、Apple Pay、Google Pay（用户确认）。
- **客户来源：可编辑 Customer ID + 优雅降级**（用户第 2 题确认）：
  - GET find-first：`customer.find(customerId)`；存在 → token 带 customerId；不存在 → token 不带 + 提示条。
  - 默认 `demo-cust-00001`（与另两个 vault demo 一致，天然串联）。
- **新增方式入库**（用户第 3 题确认）：买家新增方式时 `storeInVaultOnSuccess: true`，下次回访即为已存方式。
- **自举闭环**：客户不存在时新增方式下单 → 创建客户 + vault → 下次可复用。
- **币种选择器**：保留（USD / EUR，决定 `merchantAccountId`）。
- **金额输入框**：保留（下单需要金额）。
- **废弃横幅**：保留（与 with-purchase 一致，用户确认）。
- **结果展示**：区分 saved / new 方式（据 `payload.vaulted`）。

## 3. 范围外（Out of Scope，用户明确延后）

- **3DS**：v1 不含（用户："3ds 后续可能还要加上，先留空"）。后续加时参考 with-purchase 的 threeDSecure 组装。
- **Vault Manager（删除已存方式）**：v1 不含（用户："vault manager 也是"）。后续加 `vaultManager: true`（`customization` 文档），注意 recurring 场景警告。
- 生产环境 Google Pay `merchantId`（sandbox 不需要）。

---

## 4. 关键约束与规则

- **find-first 必须**：`clientToken.generate({ customerId })` 若 customerId 不存在会抛错 *"Customer specified by customer_id does not exist"*（`simple-server.md`），导致整页 500。find-first 降级避免此问题。
- **Customer ID / 币种变更 → reload**：token 需带新 customerId / mid 重生成，不能只在 POST 用（与 with-purchase 的最大差异）。
- **不复用 `_factory.js`**：工厂的 `clientTokenOptions` 是同步回调，无法 async find-first + 降级。用自定义路由（同 without-purchase）。
- **BT-2**：`clientToken.generate` 与 `transaction.sale` 的 `merchantAccountId` 必须一致（按币种）。
- **BT-4 / BT-5**：Apple Pay `applePaySessionVersion: 4`；billingContact 从 `payload.details.rawPaymentData.billingContact` 提取。
- **BT-6**：PayPal 买家联系方式从 `payload.details` 提取。
- **BT-7**：`payload.type` 对应表沿用。
- **BT-3 例外**：v1 无 3DS，故 `card.vaultCard:false`（3DS+CVV 规则）不适用；`vaultCard` 恢复默认允许客户端自动 vault，服务端 `storeInVaultOnSuccess` 兜底。→ **探针确认是否重复入库**。
- **Capture 成功判断**：`transaction.sale` 结果按 `result.success` + transaction status 判断。
- **Inspect/Probe**：JS 必须含 `inspect()` 及关键探针（instance / payload 含 `vaulted` / transaction 结果）。
- **凭证**：`merchantAccountId` 等从 `.env` 读取，不 hardcode。

---

## 5. 参考文档

- `docs/reference/braintree/braintree-web-drop-in-customization-v3.md` —— **Display a saved payment method**（核心机制）、De-select、Vault Manager、events
- `docs/reference/braintree/braintree-drop-in-setup-integration-v3.md` —— Drop-in 前端集成
- `docs/reference/braintree/simple-server.md` —— clientToken 生成（含 customerId、不存在报错）
- `docs/reference/braintree/braintree-transaction-sale-node.md` —— `transaction.sale` + storeInVaultOnSuccess
- `docs/reference/braintree/braintree-customers-node.md` —— `customer.find` / create
- 现有实现参照：`dropin-vault-with-purchase`（路由 / JS / EJS，第 6 条 UI 参考）
