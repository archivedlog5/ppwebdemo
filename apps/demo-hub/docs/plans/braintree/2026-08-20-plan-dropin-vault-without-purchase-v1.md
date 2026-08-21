# 实现计划 v1：Braintree Drop-in Vault（不下单）+ 卡验证

- **日期**：2026-08-20
- **product_key**：`dropin-vault-without-purchase`
- **需求**：`docs/req/braintree/2026-08-20-req-dropin-vault-without-purchase.md`
- **设计**：`docs/design/braintree/2026-08-20-design-be-dropin-vault-without-purchase.md`、`…-design-fe-…`

> ⚠️ 实现涉及写代码（`.js` / `.ejs` / SQL）。当前 Opus 模型只能写 markdown，**执行本计划前需切换到非 Opus 模型（如 Sonnet）**。

> **状态（2026-08-21）：暂停在此**。Step 1–4（路由/挂载/EJS/前端 JS）已完成，VNP3（新客户+信用卡验证成功）、VNP6（verification 字段展示）已实测通过。Step 5（Supabase SQL 插入 + 重启）、Step 7（Apple Pay/Google Pay/3DS 探针，VNP9–14）尚未执行，待续时看 `docs/debug-log.md` 2026-08-21 条目和 `docs/test-cases.md` VNP 表。

---

## 完成标准（Definition of Done）

- 首页 Braintree → server-sdk 出现 "Drop-in Vault (No Purchase)" 卡片，可进入。
- 页面用 Drop-in 收集 5 种支付方式，点击后**不下单**、把支付方式存入 Vault。
- 卡类（信用卡 / Apple Pay）走 `verifyCard`，结果区展示 token + 验证结果（status / processorResponseCode/Text / CVV / AVS）。
- PayPal（vault flow）/ Venmo 正常入库，无卡验证。
- 验证失败的卡不入库并显示原因。
- 币种切换（USD/EUR）reload 生效；3DS 开关可用。

---

## Step 1：后端路由（自定义，不用工厂）

**新建** `apps/demo-hub/src/routes/braintree/server-sdk/dropin-vault-without-purchase.js`

- [ ] 引入 `Router`、`getGateway`、`getProduct`、`getProviderProducts`、`C = bt-constants`。
- [ ] `pickMerchantAccountId(currency)`：EUR → EUR_MAID，否则 USD_MAID。
- [ ] `GET /dropin-vault-without-purchase`：
  - `mid` → `clientToken.generate(mid ? {merchantAccountId:mid} : {})`（BT-2）。
  - `res.render('braintree/server-sdk/dropin-vault-without-purchase', {..., clientToken, currency})`（**不注入 amount**）。
- [ ] `POST /api/dropin-vault-without-purchase/vault`：
  - 校验 `nonce`。
  - find-first：`customer.find(customerId)` 决定 `customerExists`。
  - 新客户 → `customer.create({ id, firstName, lastName, email, internationalPhone })`；应用 PayPal/Apple Pay 联系方式覆盖（BT-5/BT-6，仅新建时）。
  - `verifyCard = ['CreditCard','ApplePayCard','AndroidPayCard'].includes(paymentType)`。
  - `paymentMethod.create({ customerId, paymentMethodNonce:nonce, deviceData, options:{ verifyCard, verificationMerchantAccountId:mid, makeDefault:true }, billingAddress })`。
  - 结果：成功返回 `{ token, paymentType, customerId, cardType, last4, verification, paymentMethod }`；失败返回 `{ error, verification }`（400）。
  - 加探针（customer.find/create、paymentMethod.create result、verification）。

## Step 2：挂载路由（app.js）

- [ ] 在 `apps/demo-hub/src/app.js` 的 braintree server-sdk 块添加：
  `app.use('/braintree/server-sdk', require('./routes/braintree/server-sdk/dropin-vault-without-purchase'))`
  （与现有 braintree 路由挂载方式一致，确认前缀与 with-purchase 相同）。

## Step 3：EJS 视图

**新建** `apps/demo-hub/src/views/braintree/server-sdk/dropin-vault-without-purchase.ejs`

- [ ] 复制 with-purchase EJS，按前端设计裁剪：
  - 移除 `.amount-row` 中的金额输入；保留币种选择器。
  - 副标题 / 按钮文案调整；Customer ID label 改 "new or existing"。
  - `window.DEMO`：去 `amount`，`urls.vault = '/braintree/server-sdk/api/dropin-vault-without-purchase/vault'`。
  - SDK 脚本引用改为 `dropin-vault-without-purchase.js`。
  - 保留废弃横幅、3DS toggle、测试卡提示、样式块。

## Step 4：前端 JS

**新建** `apps/demo-hub/src/public/js/braintree/server-sdk/dropin-vault-without-purchase.js`

- [ ] 复制 with-purchase JS，按前端设计裁剪：
  - 加 `VERIFICATION_AMOUNT='1.00'`；去 `currentAmount` 与金额同步逻辑。
  - `buildDropInOptions`：paypal `flow:'vault'`；删 paypalCredit；card `vaultCard:false`；priority 去 paypalCredit。
  - **F2**：googlePay 显式 `allowedPaymentMethods` 含 `allowedAuthMethods:['PAN_ONLY','CRYPTOGRAM_3DS']`（否则 vault 令牌不可复用）；`totalPrice=VERIFICATION_AMOUNT`。
  - **F3**：applePay `paymentRequest.total` 用 `type:'pending'` + `VERIFICATION_AMOUNT`（探针试 `'0.00'`），label 标注「card verification」。
  - 币种切换 reload、3DS toggle、Customer ID/reset 逻辑保留（去金额相关）。
  - `onPayClick`：3DS amount 用 `VERIFICATION_AMOUNT`；fetch `DEMO.urls.vault`，body 无 amount。
  - 响应：成功展示 token+验证结果，失败展示 verification 原因。
  - `inspect()` 探针（前缀 `dropin-vault-noP`）。

## Step 5：Supabase 产品行

- [ ] 在 Supabase SQL Editor 执行：

```sql
INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES ('braintree', 'server-sdk', 'dropin-vault-without-purchase', 'Drop-in Vault (No Purchase)', 'Vault a new customer''s payment method with card verification — no purchase', true, 4);
```

- [ ] 重启 demo-hub（启动时读一次缓存）。

## Step 6：DESIGN.md 颜色登记

- [ ] `sdk_version='server-sdk'` 在 DESIGN.md「SDK 深浅色表」应已存在（dropin-ui / hosted-fields / with-purchase 已登记）→ **无需新增**，仅确认。

## Step 7：探针实测与定型（Probe）

- [ ] 信用卡（`4111...`）→ 确认 `verification.status`（verified）+ CVV/AVS 码。
- [ ] 失败卡 → 确认 `processor_declined` + processorResponseCode/Text，且**未入库**。
- [ ] Apple Pay → 确认钱包 sheet 用 `type:'pending'` + `VERIFICATION_AMOUNT`（试 `'0.00'`）渲染、billingContact 映射、verifyCard 生效；**F1：确认设备令牌能否 vault**，报错则记 debug-log 并可降级移除。
- [ ] Google Pay（`AndroidPayCard`）→ **确认是否接受 `verifyCard`**；**F2：确认 Google 账户卡 / 设备卡均能 vault**；**PayPal-via-GPay 选中时确认 vault 失败并友好报错**；结论记 debug-log。
- [ ] **F4**：3DS 开启时选 Google Pay → 确认走 3DS 验证不报错（之前 drop-in demo 已实测）；选 Apple Pay → 确认不报错（钱包内部跳过 3DS）。
- [ ] PayPal（`flow:'vault'`）/ Venmo → 确认入库、无 verification。
- [ ] find-first：同一 customerId 二次 vault → 走 paymentMethod.create（不报 "already taken"）。
- [ ] 结论记入 `docs/debug-log.md`；探针代码保留。

## Step 8：文档收尾

- [ ] 更新 `docs/test-cases.md`（各支付方式 + 验证成功/失败用例）。
- [ ] 更新 `docs/progress.md`。
- [ ] 更新 `docs/debug-log.md`（探针结论）。

---

## 风险 / 待确认

1. **🔴 Apple/Google Pay 无购买 vault 语义（F1）**：官方确认两者**都能 vault**，但仅用于未来 **MIT/recurring**（不能用于顾客在场的未来交易，否则被拒）。方向 (a)：保留并作探针实测。参考 `braintree-payment-methods-apple-pay.md` / `-google-pay.md`。
2. **Google Pay 按存储位置区分（F2）**：Google 账户卡（PAN_ONLY）可 vault 用于未来交易+recurring；设备卡（CRYPTOGRAM_3DS）仅 recurring/MIT；**PayPal-via-GPay（Google Pay account）不能 vault**。前端请求 `['PAN_ONLY','CRYPTOGRAM_3DS']`；探针覆盖 PayPal-via-GPay 失败情形。
3. **Apple Pay 金额语义（F3）**：无购买用 `type:'pending'`，避免向买家显示「final 扣款」；探针 `'0.00'`。
4. **3DS 与钱包（F4）**：3DS 对 card 和 Google Pay 都生效（Google Pay 已在之前 drop-in demo 实测），Apple Pay 钱包内部跳过；test-cases 覆盖 Google Pay 走验证、Apple Pay 不报错。
5. **`AndroidPayCard` + verifyCard**：参考文档未覆盖，探针确认。
6. **钱包 sheet 金额渲染**：`'0.00'` 可能无法渲染，回退 `'1.00'`。
7. **`verification` 对象挂载位置**：成功/失败可能在 `result.paymentMethod.verification` vs `result.verification`，两处都取。
8. **已存在客户联系方式**：仅新建客户时覆盖，已存客户不改资料（保持简单）。
9. **clientToken 不带 customerId（F5）**：Drop-in 不显示已 vault 方式，符合本 demo 目的；已在设计文档说明。
