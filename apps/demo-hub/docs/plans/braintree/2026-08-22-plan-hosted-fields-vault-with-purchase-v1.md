# 实现计划 v1：Braintree Hosted Fields Vault（with Purchase）

- **日期**：2026-08-22
- **product_key**：`hosted-fields-vault-with-purchase`
- **设计**：`docs/design/braintree/2026-08-22-design-be-hosted-fields-vault-with-purchase.md`、`…-design-fe-…`
- **需求**：`docs/req/braintree/2026-08-22-req-hosted-fields-vault-with-purchase.md`
- **基线**：`hosted-fields`（前端三件套主模板）+ `dropin-vault-with-purchase`（后端 vault 段）

> ⚠️ 实现涉及写代码（`.js` / `.ejs` / SQL）。当前 Opus 模型只能写 markdown，**执行本计划前需切换到非 Opus 模型（如 Sonnet）**。

---

## 完成标准（Definition of Done）

- 首页 Braintree → server-sdk 出现 "Hosted Fields Vault (With Purchase)" 卡片，可进入。
- Save card **默认勾选**；Customer ID = `demo-cust-` + 后缀（默认 `00001`），未勾选时输入框置灰。
- **勾选 + 新 id**：卡片支付成功 → `transaction.customer.id` = 输入值，`transaction.creditCard.token` 存在（已 vault）。
- **勾选 + 已存 id**：不报 "Customer ID has already been taken"，卡挂到已有 customer。
- **未勾选**：扣款成功，不建 Customer、不存 Vault（响应无 customer.id / 无 token）。
- 3DS toggle 保留可用（3DS 卡走 challenge 后成功，勾选时仍存卡）。
- USD/EUR 切换 reload，两处 merchantAccountId 一致（BT-2）。
- 空后缀 → 后端兜底生成 id，交易成功。

---

## Step 1：后端路由（用工厂）

**新建** `apps/demo-hub/src/routes/braintree/server-sdk/hosted-fields-vault-with-purchase.js`

- [ ] 复制 `hosted-fields.js`，引入 `createBraintreeRoute` + `getGateway`（`./_config`）+ `C = bt-constants`。
- [ ] 加辅助函数 `pickMerchantAccountId(currency)`、`fallbackCustomerId()`（借 `dropin-vault-with-purchase.js`）。
- [ ] `clientTokenOptions(req)`：按 currency 选 MID（BT-2），沿用 hosted-fields。
- [ ] `buildTransaction` 改 **async**，按 be 设计 §4：
  - 公共 params：沿用 hosted-fields 完整 body（billing/shipping/lineItems/descriptor/taxAmount/purchaseOrderNumber/`options.submitForSettlement:true`），`orderId` 前缀改 `DEMO-BT-HFV-`。
  - `saveCard === false` → 不加 `storeInVaultOnSuccess`，`customer` 仅带联系人明细（无 id）。
  - `saveCard === true` → `options.storeInVaultOnSuccess = true`；`customerId = extra.customerId || fallbackCustomerId()`；`customer.find` 先查后分流（存在 → 顶层 `customerId`；不存在 → `customer:{id,...}`）。
  - `console.log` 打印完整 params。
- [ ] **不含** PayPal / Apple Pay / Venmo / Google Pay 任何分支（Hosted Fields 卡片专用）。

## Step 2：挂载路由（app.js）

- [ ] 在 `apps/demo-hub/src/app.js` braintree server-sdk 块（现 101–106 行）追加：
  `app.use(btSdk, require('./routes/braintree/server-sdk/hosted-fields-vault-with-purchase'))`

## Step 3：EJS 视图

**新建** `apps/demo-hub/src/views/braintree/server-sdk/hosted-fields-vault-with-purchase.ejs`

- [ ] 复制 `hosted-fields.ejs`，按 fe 设计 §2 调整：
  - badge → "Braintree · server-sdk · Hosted Fields Vault"；副标题改「vault a new customer's card while charging」。
  - amount-row 之后加 **Customer ID 输入框**块（含 `.customer-id-*` CSS，搬自 `dropin-vault-with-purchase.ejs`）。
  - threeds-row 之后加 **Save card 复选框**（`#save-card` 默认 `checked`，复用 `.threeds-*` pill 样式）。
  - 保留 3DS toggle、Hosted Fields 三字段、卡种图标 CSS、reset、result、response-data、test-hint。
  - `window.DEMO.urls.transaction` 指向 `/braintree/server-sdk/api/hosted-fields-vault-with-purchase/transaction`。
  - 4 个 braintree CDN `<script>`（client / hosted-fields / three-d-secure / data-collector）+ `<script src="/js/braintree/server-sdk/hosted-fields-vault-with-purchase.js">`。

## Step 4：前端 JS

**新建** `apps/demo-hub/src/public/js/braintree/server-sdk/hosted-fields-vault-with-purchase.js`

- [ ] 复制 `hosted-fields.js`，按 fe 设计 §3 调整：
  - 常量块加 `CUSTOMER_ID_PREFIX` / `DEFAULT_CUSTOMER_ID_SUFFIX`。
  - 加 `getCustomerId()`（搬自 dropin-vault-with-purchase）。
  - `wireControls()` 加 `syncCustomerIdEnabled()`：Save card 勾选联动禁用/置灰 Customer ID 输入框；初始调用一次。
  - `sendSale` body 增 `saveCard`（checkbox）+ `customerId`（勾选时 `getCustomerId()`，否则 `undefined`）。
  - 成功文案：勾选时附 `· customer: <id>`。
  - reset：复位后缀默认值 + `syncCustomerIdEnabled()`。
  - 探针：打印 `saveCard`/`customerId`；`inspect('transaction')` 后确认 `creditCard.token` / `customer.id`。
  - **保留不改**：inspect / HF_CARD_SVGS / 8 事件 / liabilityOk（BT-8）/ verifyWith3DS / tryPay / init。

## Step 5：Supabase 产品行（第 1.5 条）

- [ ] 在 Supabase SQL Editor 执行：

```sql
INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES ('braintree', 'server-sdk', 'hosted-fields-vault-with-purchase', 'Hosted Fields Vault (With Purchase)', 'Custom card fields (PCI SAQ A) that vault a new customer''s card while charging — server-side storeInVaultOnSuccess', true, 7);
```

- [ ] **执行前确认现有行 sort_order 避免撞号**（1..6 已用）。
- [ ] 重启 demo-hub（启动时读一次缓存）。**⏳ 待用户手动执行**

## Step 6：DESIGN.md 颜色登记

- [ ] `sdk_version='server-sdk'` 已登记 → **无需新增**，仅确认。

## Step 7：探针实测与定型（Probe）

- [ ] **勾选 + 新 id**：改后缀 → 卡支付 → 确认 `transaction.customer.id` = 输入值、`transaction.creditCard.token` 存在。
- [ ] **勾选 + 已存 id**：用同一后缀再支付一次 → 不报 "Customer ID has already been taken"，走顶层 `customerId` 分支。
- [ ] **未勾选**：Customer ID 置灰 → 支付成功、响应无 `customer.id`、无 vault token。
- [ ] **3DS 开 + 3DS 卡**：MC `5200000000002151` / Amex `340000000002534` → challenge 完成后成功；勾选时确认仍存卡（3DS 与 vault 正交）。
- [ ] **空后缀** → 后端 `fallbackCustomerId()` 兜底，交易成功。
- [ ] USD → EUR reload → 支付成功（MID 一致）。
- [ ] 结论记入 `docs/debug-log.md`；探针代码保留。

## Step 8：文档收尾

- [ ] 更新 `docs/test-cases.md`（勾选新/勾选已存/未勾选/3DS/空后缀/币种 用例）。
- [ ] 更新 `docs/progress.md`、`docs/todos.md`。

---

## 风险 / 待确认

1. **3DS + vault 组合**：Hosted Fields 下 vault 纯服务端（`storeInVaultOnSuccess`），预期与 3DS 正交、无 BT-3 冲突（`vaultCard:false` 是 Drop-in 专属）。Step 7 实测确认 3DS challenge 后 nonce 仍能成功 vault。
2. **已存 id 撞号**：默认后缀 `00001` 若被前次运行占用，首次勾选提交即命中「已存在」分支——这是预期行为（先查后分流），非错误。
3. **未勾选时的 customer 明细**：be §4 未勾选仍带联系人 customer 对象（无 id，不入 Vault），与现有 `hosted-fields` 行为一致；若实测发现 sandbox 对无 id 的 customer 有异常，可退化为完全不传 customer。
4. **`transaction.creditCard.token` 字段名**：作为「已 vault」判据，Step 7 实测确认字段存在（信用卡走 `transaction.creditCard.token`）。
