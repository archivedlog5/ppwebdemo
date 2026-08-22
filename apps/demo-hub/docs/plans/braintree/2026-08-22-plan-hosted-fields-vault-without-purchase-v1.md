# 实现计划 v1：Braintree Hosted Fields Vault without Purchase（+ 卡验证）

- **日期**：2026-08-22
- **product_key**：`hosted-fields-vault-without-purchase`
- **设计**：`docs/design/braintree/2026-08-22-design-be-hosted-fields-vault-without-purchase.md`、`…-design-fe-…`
- **需求**：`docs/req/braintree/2026-08-22-req-hosted-fields-vault-without-purchase.md`
- **基线**：`hosted-fields`（前端三件套主模板）+ `dropin-vault-without-purchase`（后端 find-first + `paymentMethod.create` + `verifyCard` 段）

> ⚠️ 实现涉及写代码（`.js` / `.ejs` / SQL）。当前 Opus 模型只能写 markdown，**执行本计划前需切换到非 Opus 模型（如 Sonnet）**。

---

## 完成标准（Definition of Done）

- 首页 Braintree → server-sdk 出现 "Hosted Fields Vault (No Purchase)" 卡片，可进入。
- 页面：**无金额输入框、无 Save card 复选框**；Customer ID = `demo-cust-` + 后缀（默认 `00005`，始终启用）；主按钮 **"Save Card"**。
- **新 id**：成功卡提交 → `customer.create` + `paymentMethod.create`，响应含 vault `token`，`verification.status = verified`，**不产生任何交易**。
- **已存 id**：同后缀再提交 → 不报 "Customer ID has already been taken"，给已有 customer 挂新卡。
- **验证失败卡**：`success=false`，展示 `verification.status`（processor_declined / gateway_rejected）+ 原因码，卡**未入库**。
- **3DS toggle** 保留可用（3DS 卡 challenge 后仍成功入库，3DS 与卡验证正交）。
- USD/EUR 切换 reload，`verificationMerchantAccountId` 与 clientToken 的 MID 一致（BT-2）。
- 空后缀 → 后端兜底生成 id，入库成功。

---

## Step 1：后端路由（自定义 Router，不用工厂）

**新建** `apps/demo-hub/src/routes/braintree/server-sdk/hosted-fields-vault-without-purchase.js`

- [ ] 复制 `dropin-vault-without-purchase.js` 为骨架，`PRODUCT_KEY = 'hosted-fields-vault-without-purchase'`。
- [ ] 引入 `getGateway`（`./_config`）、`C = require('../../../config/bt-constants')`、`getProduct`/`getProviderProducts`（sidebar）。
- [ ] `pickMerchantAccountId(currency)` 沿用（USD/EUR）。
- [ ] **GET**：按 currency 选 MID → `clientToken.generate({ merchantAccountId })`（BT-2，不传 customerId）→ render，**不注入 `defaultAmount`**（be 设计 §2.1）。
- [ ] **POST `/vault`**（be 设计 §2.2）：
  - 校验 `nonce`；后缀兜底（空/`demo-cust-` → `demo-cust-` + Date.now()）。
  - find-first：`customer.find(custId)`；不存在 → `customer.create`（`C.BILLING_*` + internationalPhone）。
  - `paymentMethod.create({ customerId, paymentMethodNonce, deviceData, options:{ verifyCard:true, verificationMerchantAccountId:mid, makeDefault:true }, billingAddress:{C.*} })`。
  - `!result.success` → 400 + `{ error, verification }`；成功 → `{ token, paymentType:'CreditCard', customerId, customerCreated, imageUrl, cardType, last4, verification, paymentMethod }`。
  - `console.log` 打印 `customer.create` / `paymentMethod.create` 完整参数。
- [ ] **删除** dropin 版的 PayPal（BT-6）/ Apple Pay（BT-5）联系方式覆盖、钱包分支、金额字段。

## Step 2：挂载路由（app.js）

- [ ] 在 `apps/demo-hub/src/app.js` braintree server-sdk 块（现约 101–106 行）追加：
  `app.use(btSdk, require('./routes/braintree/server-sdk/hosted-fields-vault-without-purchase'))`

## Step 3：EJS 视图

**新建** `apps/demo-hub/src/views/braintree/server-sdk/hosted-fields-vault-without-purchase.ejs`

- [ ] 复制 `hosted-fields.ejs`，按 fe 设计 §2 调整：
  - badge → "Braintree · server-sdk · Hosted Fields Vault"；副标题「vault a new customer's card with card verification — no purchase」。
  - **删** amount 输入框（`#demo-amount`），保留 currency 选择器。
  - currency 行之后加 **Customer ID 输入框**块（含 `.customer-id-*` CSS，搬自 `dropin-vault-with-purchase.ejs`），后缀默认 `00005`，始终启用。
  - 主按钮文案 → **"Save Card"**；reset → "Save Another"。
  - 保留 3DS toggle、Hosted Fields 三字段、卡种图标 CSS、result、response-data、test-hint。
  - `window.DEMO` 去 `amount`，`urls.vault` → `/braintree/server-sdk/api/hosted-fields-vault-without-purchase/vault`。
  - 4 个 braintree CDN `<script>`（client / hosted-fields / three-d-secure / data-collector）+ `<script src="/js/braintree/server-sdk/hosted-fields-vault-without-purchase.js">`。

## Step 4：前端 JS

**新建** `apps/demo-hub/src/public/js/braintree/server-sdk/hosted-fields-vault-without-purchase.js`

- [ ] 复制 `hosted-fields.js`，按 fe 设计 §3 调整：
  - 常量块加 `CUSTOMER_ID_PREFIX` / `DEFAULT_CUSTOMER_ID_SUFFIX='00005'` / `VERIFICATION_AMOUNT='1.00'`。
  - 加 `getCustomerId()`。
  - **删** 金额读取（`#demo-amount` / `currentAmount`）。
  - `verifyWith3DS` 内 `amount` 改用 `VERIFICATION_AMOUNT`。
  - `sendSale` → `sendVault`：POST `DEMO.urls.vault`，body `{ nonce, deviceData, currency, customerId, paymentType:'CreditCard', threeDSecure }`；成功显示 vaulted token + verification.status + customer；失败展示 verification 结构。
  - reset：复位后缀 `00005`。
  - 探针：打印 customerId / 3ds 状态；`inspect('vault', data)` + verification 分组。
  - **保留不改**：inspect / HF_CARD_SVGS / 8 事件 / HF_STYLES / HF_FIELDS / liabilityOk（BT-8）/ tryPay / init。

## Step 5：Supabase 产品行（第 1.5 条）

- [ ] 在 Supabase SQL Editor 执行：

```sql
INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES ('braintree', 'server-sdk', 'hosted-fields-vault-without-purchase', 'Hosted Fields Vault (No Purchase)', 'Custom card fields (PCI SAQ A) that vault a new customer''s card with card verification — no purchase', true, 8);
```

- [ ] **执行前确认现有行 sort_order 避免撞号**（`SELECT product_key, sort_order FROM demohub.products WHERE provider='braintree' AND sdk_version='server-sdk' ORDER BY sort_order;`）。
- [ ] 重启 demo-hub（启动时读一次缓存）。**⏳ 待用户手动执行。**

## Step 6：DESIGN.md 颜色登记

- [ ] `sdk_version='server-sdk'` 已登记 → **无需新增**，仅确认。

## Step 7：探针实测与定型（Probe）

- [ ] **新 id**：改后缀 → 成功卡（`4111 1111 1111 1111` 等 sandbox verified 卡）→ 确认响应 `token` 存在、`verification.status='verified'`、Braintree Control Panel 中该 customer 有此卡、**无任何 transaction**。
- [ ] **已存 id**：同后缀再提交 → 不报「已存在」，走 find-first 已存分支挂新卡。
- [ ] **验证失败卡**：用 sandbox 会被拒/触发 processor decline 或 CVV/AVS 失败的测试卡 → 确认 `success=false`、`verification.status` + 原因码、Vault 中**无该卡**。
- [ ] **3DS 开 + 3DS 卡**：MC `5200000000002151` / Amex `340000000002534` → challenge 完成后确认仍成功入库（3DS nonce 仍被 `verifyCard` 二次验证，正交无冲突）。
- [ ] **空后缀** → 后端兜底 id，入库成功。
- [ ] USD → EUR reload → 入库成功（MID 一致）。
- [ ] 结论记入 `docs/debug-log.md`；探针代码保留。

## Step 8：文档收尾

- [ ] 更新 `docs/test-cases.md`（新 id / 已存 id / 验证失败 / 3DS / 空后缀 / 币种 用例）。
- [ ] 更新 `docs/progress.md`、`docs/todos.md`。

---

## 风险 / 待确认

1. **3DS + verifyCard 组合**：3DS 后拿到的 nonce 再交给 `paymentMethod.create({ options.verifyCard:true })`，预期两者独立执行、无冲突。Step 7 实测确认 3DS challenge 后 nonce 仍能成功 vault + 通过卡验证。
2. **验证失败卡是否 100% 不入库**：依赖 Braintree「verifyCard 失败则不存 Vault」行为。Step 7 实测确认失败卡在 Control Panel 中不出现。
3. **billingAddress 用常量 vs Hosted Fields postalCode**：本 demo billingAddress 用 `C.*` 常量简化，AVS 结果反映常量地址；若要演示真实 postalCode 影响 AVS，可后续加 Hosted Fields `postalCode` 字段并回填（本次不做）。
4. **默认后缀 `00005` 撞号**：若 `demo-cust-00005` 被前次运行占用，首次提交即命中 find-first 已存分支——预期行为，非错误。
5. **sort_order = 8**：执行 SQL 前须查现有 braintree/server-sdk 行占用，避免撞号。
