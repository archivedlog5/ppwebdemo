# 需求：Braintree Drop-in「自动提交 vs 手动提交」对比 demo

- **日期**：2026-08-22
- **Provider / SDK**：braintree / server-sdk
- **product_key**：`dropin-auto-vs-manual`
- **路由**：`GET /braintree/server-sdk/dropin-auto-vs-manual`
- **API**：`POST /braintree/server-sdk/api/dropin-auto-vs-manual/transaction`

---

## 1. 背景与目标

现有 5 个 Braintree Drop-in demo（dropin-ui / hosted-fields / vault-with-purchase / vault-without-purchase / vault-return-buyer）在提交环节都是**同一种模式**：用户在 Drop-in 里选好支付方式后，必须**手动点一次 Pay 按钮**，前端才调用 `requestPaymentMethod` 拿 nonce 送后端。

参考文档 `braintree-web-drop-in-customization-v3.md` 的 Events 章节（尤其 §"Callback / Promise" 第 207–263 行）展示了**另一种模式**：监听 `paymentMethodRequestable` 事件，当 `event.paymentMethodIsSelected === true` 时**自动**调用 `requestPaymentMethod` 直接送后端，用户无需再点 Pay。这对**外部流程类**支付方式（PayPal / Venmo / Apple Pay / Google Pay）成立——它们的外部授权流程一走完，nonce 即可用且视为"已选中"。

本 demo 把这两种模式做成**同一页面左右两栏的并排对照**，让开发者/业务方直观看到差异，并明确标注自动提交的**风险与适用边界**。

**完成标准（可验证）：**
- 首页 Braintree → server-sdk 分组出现 "Drop-in Auto-submit vs Manual-submit" 卡片，可进入。
- 页面顶部一排**共享控件**（金额 / 币种 / 3DS）同时作用于左右两个 Drop-in。
- **左栏（Manual）**：Pay 按钮常显；任何支付方式（含 PayPal/Venmo 外部流程完成后）都**不自动送**，必须点 Pay 才提交。
- **右栏（Auto）**：
  - 选**卡** → Pay 按钮出现，`paymentMethodIsSelected=false`，**不自动送**，需手动点（演示"自动提交不适用于卡"）。
  - 选 **PayPal/Venmo/钱包**且外部流程完成 → Pay 按钮隐藏，`paymentMethodIsSelected=true`，**立即自动提交**扣款。
- 两栏各自独立展示结果 banner + 响应 JSON，互不干扰。
- 页面顶部有醒目 **⚠️ 风险横幅**，说明自动提交少一次用户确认、易误触发扣款。

---

## 2. 范围内（In Scope）

- **支付方式：全量 6 种**（与 `dropin-ui` 一致）—— Card、PayPal、Venmo、PayPal Credit、Apple Pay、Google Pay。两栏支付方式**完全对等**（唯一变量是"手动 vs 自动提交"）。
- **两个 live Drop-in 实例**并排（`#dropin-manual` / `#dropin-auto`），共用同一 clientToken。
- **右栏自动栏事件接线**（用户确认方案）：
  - `paymentOptionSelected` → 决定 Pay 按钮**显隐**（卡 → 显示；其余 → 隐藏）。
  - `paymentMethodRequestable` 的 `event.paymentMethodIsSelected` → 决定**是否自动送**（true → 自动；false → 等手动点）。
- **左栏手动栏**：只接 `paymentMethodRequestable`/`noPaymentMethodRequestable` 控按钮 enable，不接自动提交。
- **共享控件**：
  - 金额（改动同步 `updateConfiguration` 到**两个**实例）。
  - 币种（USD / EUR，切换 reload 页面，BT-2）。
  - 3DS 开关（toggle → teardown + 重建**两个**实例）。
- **后端下单**：两栏共用一个 `transaction.sale` 端点，`buildTransaction` 逻辑与 `dropin-ui` 一致（可用工厂 `createBraintreeRoute`）。
- **⚠️ 风险横幅**：显著标注自动提交风险与"卡不适用"。
- **Inspect/Probe**：JS 必须含 `inspect()` 及关键探针（两实例 / paymentOptionSelected 事件 / payload / transaction）。

## 3. 范围外（Out of Scope）

- Vault / 卡验证（属 vault 系列 demo）。
- 两栏跑不同金额/币种/3DS 参数（共享控件，刻意保持"单一变量"对比）。
- 把两栏做成不对等支付方式集（会干扰对比，明确不做）。
- 生产环境 Google Pay `merchantId` 配置（sandbox 不需要）。
- 自动提交的 hosted-fields / btjs component 版本（本 demo 仅 Drop-in）。

---

## 4. 关键约束与规则

- **BT-2**：`clientToken.generate` 与 `transaction.sale` 的 `merchantAccountId` 必须一致（按币种选取）；切币种必须 reload 页面。
- **BT-3**：Drop-in `card.vaultCard: false` + CVV placeholder。
- **BT-4 / BT-5**：Apple Pay `applePaySessionVersion: 4`；billingContact 从 `payload.details.rawPaymentData.billingContact` 提取。
- **BT-6**：PayPal 买家联系方式从 `payload.details` 提取。
- **BT-7**：`payload.type` 对应表沿用（CreditCard / PayPalAccount / VenmoAccount / ApplePayCard / AndroidPayCard）。
- **Capture/成功判断**：`transaction.sale` 走工厂现有判断逻辑（与 dropin-ui 一致）。
- **Inspect/Probe**：先探针再定型，不凭文档假设（详见 §5 探针项）。
- **凭证**：`merchantAccountId` 等从 `.env` 读取，不 hardcode。

---

## 5. 探针待确认项（写代码时实测，结论记入 debug-log）

1. **`paymentOptionSelected` 事件对象结构**：字段名（`event.paymentOption`？）与取值（`'card'` 还是 `'CreditCard'`？其余值 `'paypal'/'venmo'/'applePay'/'googlePay'/'paypalCredit'`？）。现有 `dropin-ui.js:288-290` 已埋 `inspect("paymentOptionSelected", event)`，跑一次即确认。**右栏按钮显隐判断必须以实测值为准。**
2. **🔴 一页两个 live Drop-in 实例**：Apple Pay / Google Pay 在同一页初始化两套钱包按钮是否冲突（全量方案主要风险）。冲突则按用户决定"减少支付方式"——右栏或整体降为 card + paypal + venmo，并记 debug-log。
3. **左栏 PayPal/Venmo 完成后手动提交**：外部流程完成时 `paymentMethodRequestable` 已 fire 但不自动送，之后点 Pay 能否正常 `requestPaymentMethod` 取回该 nonce（不报"no payment method"）。
4. **右栏自动提交幂等**：外部流程完成触发自动送时，确认只提交一次（防止 `paymentMethodRequestable` 多次 fire 导致重复扣款）——需要一个"提交中"防抖标志。
5. **clientToken 复用**：一个 clientToken 同时给两个 `braintree.dropin.create` 是否正常。
6. **两实例 dataCollector**：各自 `dataCollector:true`，提交时用**各自 payload 的 deviceData**（不混用）。

---

## 6. 参考文档

- `docs/reference/braintree/braintree-web-drop-in-customization-v3.md` —— Events 章节（§137–265，paymentMethodRequestable / paymentMethodIsSelected / paymentOptionSelected / Callback+Promise 自动提交示例）
- 现有实现参照：`dropin-ui`（路由 / JS / EJS —— 本 demo 的前端与后端基线）
- Braintree 规则：`apps/demo-hub/src/routes/braintree/CLAUDE.md`（BT-1 ~ BT-8）
