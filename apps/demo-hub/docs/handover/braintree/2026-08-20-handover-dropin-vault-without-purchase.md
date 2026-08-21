# Handover：实现 Braintree Drop-in Vault（不下单）+ 卡验证

> 交接给非 Opus 模型（Sonnet）执行。本文件是实现入口，读完即可动手。

> **状态（2026-08-21）：暂停在此**。代码已全部写完（路由/EJS/前端 JS 已建，`app.js` 已挂载），信用卡 vault + 验证字段展示已实测通过（test-cases VNP3/VNP6）。剩余：Supabase SQL 未执行（见第 5 节，产品卡片还不会出现在首页）、Apple Pay/Google Pay/3DS 探针未跑（第 7 节，test-cases VNP9–14）。续做时先看 `docs/debug-log.md` 2026-08-21 条目。

---

## 0. 你要做什么（一句话）

新增 demo `braintree/server-sdk/dropin-vault-without-purchase`：Drop-in UI 收集支付方式，点击后**不下单**，服务端把支付方式存入 Vault；卡类（信用卡/Apple Pay/Google Pay）走 `verifyCard` 卡验证。基线是现有 `dropin-vault-with-purchase`，去掉金额、去掉 sale、改成 vault。

---

## 1. 先读这些（顺序）

| 文档 | 作用 |
|---|---|
| `docs/req/braintree/2026-08-20-req-dropin-vault-without-purchase.md` | 需求、范围、钱包 vault 限制（§4.0）|
| `docs/design/braintree/2026-08-20-design-be-dropin-vault-without-purchase.md` | 后端路由完整流程 + 代码骨架 + SQL |
| `docs/design/braintree/2026-08-20-design-fe-dropin-vault-without-purchase.md` | EJS/JS 逐项改动、Drop-in options、探针 |
| `docs/plans/braintree/2026-08-20-plan-dropin-vault-without-purchase-v1.md` | 8 步实现计划 + 9 项风险 |
| `docs/test-cases.md`（VNP1–20 段）| 验收用例 |
| `src/routes/braintree/CLAUDE.md` | BT-1 ~ BT-8 规则（**必读**）|

**基线参照文件**（复制后裁剪）：
- 路由：`src/routes/braintree/server-sdk/dropin-vault-with-purchase.js`
- 视图：`src/views/braintree/server-sdk/dropin-vault-with-purchase.ejs`
- 前端：`src/public/js/braintree/server-sdk/dropin-vault-with-purchase.js`

---

## 2. 关键决策（已拍板，别再问）

1. **不用 `_factory.js`**：工厂只做 `transaction.sale`，本 demo 不下单 → 写**自定义路由**（GET + POST，手动复用 `getGateway`/`getProduct`/`getProviderProducts`）。
2. **客户处理 = find-first**：`customer.find(customerId)` 命中则直接 `paymentMethod.create`；未命中先 `customer.create`（只建资料，不带 nonce）再 `paymentMethod.create`。verifyCard 统一放 `paymentMethod.create` 的顶层 `options`，两条分支一致。
3. **verifyCard 按 nonce type 决定**：`['CreditCard','ApplePayCard','AndroidPayCard']` → `verifyCard:true`；`PayPalAccount`/`VenmoAccount` → 不传。
4. **无金额 UI**：EJS 删金额行、保留币种选择器；前端删 `currentAmount`；新增内部常量 `VERIFICATION_AMOUNT='1.00'` 只喂给钱包 sheet 和 3DS，不展示。
5. **PayPal `flow:'vault'`**，删 `paypalCredit`（Credit 仅 checkout）。
6. **clientToken 不带 customerId**（F5）：Drop-in 始终全新录入，不显示已存方式——这是 demo 目的，不是 bug。
7. **3DS**：对 card + Google Pay 生效（Google Pay 已在旧 drop-in demo 实测），Apple Pay 钱包内部跳过，无需代码特判。

---

## 3. 落地步骤（对应 plan v1）

1. **后端路由** — 新建 `src/routes/braintree/server-sdk/dropin-vault-without-purchase.js`（照 design-be §2 骨架）。
2. **挂载** — `src/app.js` 的 braintree server-sdk 块加 `app.use('/braintree/server-sdk', require('./routes/braintree/server-sdk/dropin-vault-without-purchase'))`。
3. **EJS** — 新建 `src/views/braintree/server-sdk/dropin-vault-without-purchase.ejs`（复制 with-purchase，删金额行，改 `window.DEMO`、按钮文案、脚本引用）。
4. **前端 JS** — 新建 `src/public/js/braintree/server-sdk/dropin-vault-without-purchase.js`（照 design-fe §2）。
5. **Supabase** — 执行第 5 节 SQL，重启 demo-hub。
6. **DESIGN.md 颜色** — `server-sdk` 已登记，无需新增，确认即可。
7. **探针实测** — 按 plan Step 7 + test-cases VNP9–14 跑，结论记 `docs/debug-log.md`。
8. **收尾** — 更新 `docs/progress.md`、`docs/debug-log.md`，勾选 test-cases。

---

## 4. 硬规则（违反会出错）

- **BT-2**：`clientToken.generate` 与 `paymentMethod.create` 的 `verificationMerchantAccountId` 必须同一个 mid（按币种选）；切币种必须 reload 页面。
- **BT-3**：Drop-in `card.vaultCard:false`，真正入库在服务端。
- **BT-4/5**：Apple Pay `applePaySessionVersion:4`；billingContact 从 `payload.details.rawPaymentData.billingContact` 提取 → 映射 billingAddress。
- **BT-6**：PayPal 买家 email/phone/country 从 `payload.details` 提取。
- **规则 8**：Braintree 常量 `const C = require('../../../config/bt-constants')` 整体引入。
- **规则 14 / Inspect-Probe**：前端 JS 必含 `inspect()`，前缀 `[dropin-vault-noP-PROBE]`，埋 instance / payload / vault result / verification 探针。探针定型后**保留代码**，结论进 debug-log。
- 凭证全从 `.env`，不 hardcode。

---

## 5. 建 product key 的 SQL（第 1.5 条）

```sql
INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES ('braintree', 'server-sdk', 'dropin-vault-without-purchase', 'Drop-in Vault (No Purchase)', 'Vault a new customer''s payment method with card verification — no purchase', true, 4);
```

> `sort_order=4`（with-purchase 是 3）。执行后重启 demo-hub（启动时读一次缓存）。

---

## 6. 后端 POST `/vault` 核心骨架（design-be 摘录）

```js
const mid = pickMerchantAccountId(currency)

let customerExists = false
try { await getGateway().customer.find(customerId); customerExists = true }
catch (e) { customerExists = false }

if (!customerExists) {
  const cr = await getGateway().customer.create({
    id: customerId,
    firstName: C.BILLING_FIRST_NAME, lastName: C.BILLING_LAST_NAME, email: C.BILLING_EMAIL,
    internationalPhone: { countryCode: C.COUNTRY_DIAL_MAP[C.BILLING_COUNTRY_CODE] || '1', nationalNumber: C.BILLING_PHONE },
    // PayPal/Apple Pay 联系方式覆盖仅在新建时应用（BT-5/BT-6）
  })
  if (!cr.success) return res.status(400).json({ error: cr.message })
}

const verifyCard = ['CreditCard','ApplePayCard','AndroidPayCard'].indexOf(paymentType) !== -1
const result = await getGateway().paymentMethod.create({
  customerId, paymentMethodNonce: nonce, deviceData,
  options: { verifyCard, verificationMerchantAccountId: mid, makeDefault: true },
  billingAddress: { /* C.BILLING_* + Apple Pay billingContact 覆盖 */ },
})

if (!result.success) return res.status(400).json({ error: result.message, verification: result.verification || (result.paymentMethod && result.paymentMethod.verification) })
const pm = result.paymentMethod
res.json({ token: pm.token, paymentType, customerId, cardType: pm.cardType, last4: pm.last4, verification: pm.verification, paymentMethod: pm })
```

---

## 7. 探针必须实测确认的未知项（跑通/报错都记 debug-log）

| 项 | 要确认什么 |
|---|---|
| F1 — Apple Pay DPAN vault | sandbox 能否 vault + verifyCard 生效（官方：可 vault，仅未来 MIT）|
| F2 — Google Pay 卡类 | Google 账户卡（PAN_ONLY）+ 设备卡（CRYPTOGRAM_3DS）均能 vault；**PayPal-via-GPay 不能 vault** → 确认失败并友好报错 |
| `AndroidPayCard` + verifyCard | 参考文档未覆盖，确认是否接受 |
| 钱包 sheet 金额 | `'0.00'+pending` 能否渲染，不行回退 `'1.00'` |
| verification 挂载位置 | 成功/失败在 `result.paymentMethod.verification` vs `result.verification`，两处都取 |

---

## 8. 完成标准（DoD）

- 首页 Braintree → server-sdk 出现 "Drop-in Vault (No Purchase)" 卡片可进入。
- Drop-in 收 5 种支付方式，点击**不下单**、存入 Vault。
- 卡类展示 token + verification（status/processorResponseCode/Text/CVV/AVS）。
- 验证失败的卡不入库并显示原因。
- PayPal（vault）/Venmo 正常入库无验证。
- 币种切换 reload 生效；3DS 开关对 card/GPay 生效、Apple Pay 不报错。
- test-cases VNP3–6 核心路径全过；VNP9–14 探针结论记 debug-log。

---

## ⚠️ 给执行者

你不是 Opus，可以写代码。本 handover + 上面 6 份文档已给全上下文。有歧义先看 design/req，仍不清楚再问用户，别静默假设。改完按 CLAUDE.md「回复规范」列改动文件。**不做任何 git 操作。**
