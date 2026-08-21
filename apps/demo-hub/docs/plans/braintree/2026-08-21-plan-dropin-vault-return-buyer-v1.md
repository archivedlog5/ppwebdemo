# 实现计划 v1：Braintree Drop-in Vault（回头买家 / Return Buyer）

- **日期**：2026-08-21
- **product_key**：`dropin-vault-return-buyer`
- **设计**：`docs/design/braintree/2026-08-21-design-be-dropin-vault-return-buyer.md`、`…-design-fe-…`
- **基线**：`dropin-vault-with-purchase`（复制后裁剪）

> ⚠️ 实现涉及写代码（`.js` / `.ejs` / SQL）。当前 Opus 模型只能写 markdown，**执行本计划前需切换到非 Opus 模型（如 Sonnet）**。

---

## 完成标准（Definition of Done）

- 首页 Braintree → server-sdk 出现 "Drop-in Vault (Return Buyer)" 卡片，可进入。
- **客户存在**：Drop-in 显示其已 vault 方式，选中 → `transaction.sale` 扣款成功；结果文案标「used saved method」。
- **客户不存在**：不报 500，显示空状态提示条 + 全新录入；新增方式下单后创建客户并 vault；结果文案标「new method (now saved)」。
- **自举闭环**：新增方式后用同一 Customer ID reload → 出现在已存方式列表。
- Customer ID / 币种变更 → reload，token 正确重生成（带/不带 customerId）。
- 5 种支付方式（card / PayPal / Venmo / Apple Pay / Google Pay）均可用。

---

## Step 1：后端路由（自定义，不用工厂）

**新建** `apps/demo-hub/src/routes/braintree/server-sdk/dropin-vault-return-buyer.js`

- [x] 引入 `Router`、`getGateway`、`getProduct`、`getProviderProducts`、`C = bt-constants`。
- [x] 常量：`PRODUCT_KEY`、`CUSTOMER_ID_PREFIX='demo-cust-'`、`DEFAULT_SUFFIX='00001'`；`pickMerchantAccountId(currency)`。
- [x] `GET /dropin-vault-return-buyer`（**唯一新逻辑**）：
  - 读 `currency` / `amount` / `customerId`（默认 `demo-cust-00001`）。
  - find-first：`customer.find(customerId)` → `savedMethodsAvailable`。
  - `tokenOpts = { merchantAccountId: mid }`；存在则加 `customerId`；`clientToken.generate(tokenOpts)`。
  - render，注入 `clientToken, currency, defaultAmount, customerId, savedMethodsAvailable`。
  - 探针：find 结果 / token opts。
- [x] `POST /api/dropin-vault-return-buyer/transaction`：
  - 校验 `nonce`；`amt = parseFloat(amount)>0 ? toFixed(2) : '10.00'`。
  - **复用 with-purchase 的 transaction.sale 参数构造**（含 customerExists 分支、billing/shipping/lineItems/descriptor、`options.storeInVaultOnSuccess:true`、PayPal BT-6 / Apple Pay BT-5 / Venmo 分支）。
  - `gateway.transaction.sale(params)` → 校验 `result.success` → 返回 `{ transactionId, status, paymentInstrumentType, transaction }`。
  - 探针：sale result。

## Step 2：挂载路由（app.js）

- [x] 在 `apps/demo-hub/src/app.js` braintree server-sdk 块添加：
  `app.use('/braintree/server-sdk', require('./routes/braintree/server-sdk/dropin-vault-return-buyer'))`
  （与 with-purchase / without-purchase 挂载方式一致）。

## Step 3：EJS 视图

**新建** `apps/demo-hub/src/views/braintree/server-sdk/dropin-vault-return-buyer.ejs`

- [x] 复制 with-purchase EJS，按前端设计 §3 裁剪：
  - badge / 副标题改「Return Buyer / returning customer…」。
  - 保留废弃横幅、币种选择器、金额输入。
  - Customer ID label 改 "existing customer"。
  - 新增空状态提示条（`<% if (!savedMethodsAvailable) { %>…`）。
  - **移除** 3DS toggle 整块 + 相关样式。
  - `window.DEMO` 加 `customerId` / `savedMethodsAvailable`，`urls.transaction` 指向本产品。
  - 脚本引用改 `dropin-vault-return-buyer.js`。

## Step 4：前端 JS

**新建** `apps/demo-hub/src/public/js/braintree/server-sdk/dropin-vault-return-buyer.js`

- [x] 复制 with-purchase JS，按前端设计 §4 裁剪：
  - 移除所有 3DS 逻辑（toggle 读取、requestOpts.threeDSecure、opts.threeDSecure）。
  - `card.vaultCard` 恢复默认（探针确认重复入库问题——**已确认不重复，见 Step 7**）。
  - **Customer ID 变更 → reload**（带 currency+amount+customerId）；币种 reload 时带 customerId。
  - 金额变更沿用 `updateConfiguration`。
  - `onPayClick`：提取 `payload.vaulted`；fetch transaction（无 3DS 字段）；成功文案区分 saved/new；失败 `clearSelectedPaymentMethod()`。
  - `inspect()` 前缀 `dropin-vault-return`。
  - **追加（2026-08-21 用户核对后补齐）**：补上 `SHIPPING_*` 地址常量 + `paypalConfig.shippingAddressOverride`，原实现漏了这块（with-purchase 有，return-buyer 最初没复制到），已修复并与 with-purchase 对齐。

## Step 5：Supabase 产品行（第 1.5 条）

- [ ] 在 Supabase SQL Editor 执行：

```sql
INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES ('braintree', 'server-sdk', 'dropin-vault-return-buyer', 'Drop-in Vault (Return Buyer)', 'Returning customer pays again using a saved payment method (client token with customerId)', true, 5);
```

- [ ] 重启 demo-hub（启动时读一次缓存）。**⏳ 待用户手动执行**

## Step 6：DESIGN.md 颜色登记

- [x] `sdk_version='server-sdk'` 已登记（dropin-ui / hosted-fields / vault-* 已存在）→ **无需新增**，仅确认。

## Step 7：探针实测与定型（Probe）

- [x] **find-first**：不存在的 customerId → token 不带 customerId、页面提示条显示、不报 500。✅ 已确认
- [x] **已存客户**：先用 with-purchase vault 一张卡到 `demo-cust-00001` → 进本 demo → 确认 Drop-in 显示该卡、Pay 初始可点。✅ 已确认
- [x] **选已存方式** → Pay → 确认 `payload.vaulted===true`、扣款成功、文案「used saved method」。✅ 已确认（PayPal 实测 `vaulted===true`）
- [x] **新增方式** → Pay → 确认 `vaulted` 为 false/undefined、扣款成功、文案「new method (now saved)」。✅ 已确认
- [x] **自举闭环**：新增方式后 reload → 确认出现在已存列表。✅ 已确认
- [x] **重复 vault**（be §4）：客户端自动 vault + 服务端 storeInVaultOnSuccess 是否产生重复方式；若重复 → 设 `card.vaultCard:false`，记 debug-log。✅ 已确认**不重复**，无需改 `vaultCard:false`
- [x] PayPal / Google Pay / Card 新增方式已跑通；已存方式回显：Card/PayPal 正常，**Apple Pay / Google Pay 已存方式不会在 Drop-in 回显**（记入 debug-log，推测因钱包类 vault 仅供 recurring/MIT）。
  - [ ] Venmo：无测试条件，待补测
  - [ ] Apple Pay 新增方式：待线上环境补测
- [x] 结论记入 `docs/debug-log.md`；探针代码保留。

## Step 8：文档收尾

- [x] 更新 `docs/test-cases.md`（return-buyer 用例：已存/新增/空状态/自举/各支付方式）。
- [x] 更新 `docs/progress.md`、`docs/debug-log.md`、`docs/todos.md`。

---

## 风险 / 待确认

1. **🔴 `payload.vaulted` 字段名**：Drop-in 是否用 `vaulted` 标识已存方式待探针确认；若无此字段，改用其它信号（如 nonce 前缀）或去掉「saved/new」文案。
2. **重复入库**（be §4）：token 带 customerId 时客户端自动 vault 新卡，叠加服务端 storeInVaultOnSuccess 可能重复；探针决定是否 `vaultCard:false`。
3. **Apple Pay / Venmo 已存方式**：customization 文档 NOTE 称钱包类客户端不自动 vault；已存 Apple Pay/Venmo 是否能在 Drop-in 复用待探针确认（可能仅卡 / PayPal 支持回显）。
4. **3DS 延后**：v1 不含 3DS；后续加时参考 with-purchase 的 threeDSecure 组装（Customer ID reload 与 3DS toggle 需协调）。
5. **Vault Manager 延后**：后续加 `vaultManager:true` 即可让买家删除已存方式（customization 文档），注意 recurring 场景警告。
6. **customerId reload 与金额**：reload 会重建 Drop-in，未提交金额保留在 query（`amount`）。
