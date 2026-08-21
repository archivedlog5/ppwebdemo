# 实现计划 v1：Braintree Drop-in「自动提交 vs 手动提交」对比 demo

- **日期**：2026-08-22
- **product_key**：`dropin-auto-vs-manual`
- **需求**：`docs/req/braintree/2026-08-22-req-dropin-auto-vs-manual.md`
- **设计**：`docs/design/braintree/2026-08-22-design-fe-dropin-auto-vs-manual.md`、`…-design-be-…`

> ⚠️ 实现涉及写代码（`.js` / `.ejs` / SQL）。当前 Opus 模型只能写 markdown，**执行本计划前需切换到非 Opus 模型（如 Sonnet）**。

---

## 完成标准（Definition of Done）

- 首页 Braintree → server-sdk 出现 "Drop-in Auto-submit vs Manual-submit" 卡片，可进入。
- 顶部一排共享控件（金额 / 币种 / 3DS）同时作用于左右两个 Drop-in。
- **左栏 Manual**：Pay 按钮常显；PayPal/Venmo 外部流程完成后**仍需**点 Pay 才提交；卡也需点 Pay。
- **右栏 Auto**：选卡 → 按钮出现且需手动点（不自动送）；选 PayPal/Venmo/钱包并完成外部流程 → 按钮隐藏且**自动提交**扣款。
- 两栏结果独立展示，互不干扰；自动提交**不重复扣款**。
- 币种切换（USD/EUR）reload 生效；3DS 开关重建两实例；两栏 reset 各自隔离。
- 探针项 1–6 实测并记入 debug-log。

---

## Step 1：后端路由（工厂）

**新建** `apps/demo-hub/src/routes/braintree/server-sdk/dropin-auto-vs-manual.js`

- [ ] `createBraintreeRoute({ productKey:'dropin-auto-vs-manual', view:'braintree/server-sdk/dropin-auto-vs-manual', clientTokenOptions, buildTransaction })`。
- [ ] `clientTokenOptions(req)`：按 `req.query.currency` 选 mid（BT-2）。
- [ ] `buildTransaction(nonce, amount, extra)`：**从 `dropin-ui.js` 逐字复制**（customer/billing/shipping/lineItems/descriptor + PayPal/ApplePay/Venmo 分支，BT-5/6/7）。

## Step 2：挂载路由（app.js）

- [ ] 在 `src/app.js` braintree server-sdk 块追加：
  `app.use(btSdk, require('./routes/braintree/server-sdk/dropin-auto-vs-manual'))`（现有 5 行之后）。

## Step 3：EJS 视图

**新建** `apps/demo-hub/src/views/braintree/server-sdk/dropin-auto-vs-manual.ejs`

- [ ] 复制 `dropin-ui.ejs` 为基线，改造为：
  - **风险横幅** `.warn-banner`（自动提交风险 + 卡不适用）。
  - **共享控件行**：一套 `#demo-amount` / `#demo-currency` / `#threeds-toggle`。
  - **两栏** `.compare-grid`：左 `.col-manual`（`#dropin-manual` / `#pay-btn-manual` / `#reset-btn-manual` / `#result-manual` / `#response-data-manual`），右 `.col-auto`（同结构 `-auto` 后缀）。
  - 右栏 `#pay-btn-auto` 初始 `display:none`。
  - 保留测试卡提示、废弃横幅、样式块；新增两栏 grid 与响应式 stack CSS。
  - `window.DEMO`：`clientToken` / `amount` / `currency` / `urls.transaction = '/braintree/server-sdk/api/dropin-auto-vs-manual/transaction'`。
  - 引 Drop-in SDK（版本对照 dropin-ui）+ `/js/braintree/server-sdk/dropin-auto-vs-manual.js`。

## Step 4：前端 JS

**新建** `apps/demo-hub/src/public/js/braintree/server-sdk/dropin-auto-vs-manual.js`

- [ ] 复制 `dropin-ui.js` 常量块 + `buildDropInOptions`（全量 6 种支付方式，不改）。
- [ ] `buildDropInOptions(containerSelector)` 参数化 container。
- [ ] 新增 `instances = {manual,auto}`、`submitting = {manual:false,auto:false}`。
- [ ] `recreateBoth()` / `createOne(mode,container,wireFn)`：manual 按钮常显、auto 按钮初始隐藏。
- [ ] `wireManual(instance)`：`paymentMethodRequestable`/`noPaymentMethodRequestable` 控按钮 enable；**不接自动提交**；按钮 onclick → `onPayClick('manual',…)`。
- [ ] `wireAuto(instance)`：
  - `paymentOptionSelected` → `inspect` + `isCardOption(e)` 决定按钮显隐（**探针项 1 定型**）。
  - `paymentMethodRequestable` → `event.paymentMethodIsSelected ? onPayClick('auto',…) : payBtn.disabled=false`。
  - `noPaymentMethodRequestable` → 禁用按钮；按钮 onclick → `onPayClick('auto',…)`。
- [ ] `onPayClick(mode, instance)`：`submitting` 防抖（**探针项 4**）；3DS opts 同 dropin-ui；fetch → 结果写入对应栏；成功隐藏按钮显 reset。
- [ ] `showResult/showResponseData/clearResponseData` 加 `mode` 参数。
- [ ] `wireControls()`：金额同步 `syncAmount(instances.manual)`+`syncAmount(instances.auto)`；币种 reload；3DS toggle → 重建两实例；两个 reset 各自隔离重建本栏。
- [ ] `inspect()` 探针（前缀 `dropin-avm`），覆盖两实例 / paymentOptionSelected / paymentMethodRequestable / payload / transaction。

## Step 5：Supabase 产品行

- [ ] Supabase SQL Editor 执行（**先确认现有 sort_order 不撞 6**）：

```sql
INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES ('braintree', 'server-sdk', 'dropin-auto-vs-manual', 'Drop-in Auto-submit vs Manual-submit', 'Side-by-side Drop-in: external flows auto-submit vs manual Pay click', true, 6);
```

- [ ] 重启 demo-hub。

## Step 6：DESIGN.md 颜色登记

- [ ] `sdk_version='server-sdk'` 已登记 → 仅确认，无需新增。

## Step 7：探针实测与定型（Probe）

- [ ] **探针 1**：`paymentOptionSelected` 事件对象字段名/取值 → 定型 `isCardOption()`（卡是 `'card'` 还是 `'CreditCard'`）。
- [ ] **探针 2🔴**：一页两套 Apple Pay / Google Pay 按钮初始化是否冲突。冲突 → 降级支付方式集（右栏或整体 card+paypal+venmo），记 debug-log。
- [ ] **探针 3**：左栏 PayPal/Venmo 完成后点 Pay 能正常取回 nonce（不报 "no payment method"）。
- [ ] **探针 4**：右栏外部流程自动提交只发一次（防重复扣款）。
- [ ] **探针 5**：同一 clientToken create 两实例正常。
- [ ] **探针 6**：两实例各自 deviceData 正确随各自 payload 提交。
- [ ] 卡：右栏选卡 → 按钮出现、需手动点、不自动送。
- [ ] 3DS：开着 3DS 选卡/Google Pay 走验证不报错。
- [ ] 币种：USD/EUR 切换 reload、两实例都用对的 mid。
- [ ] 结论记入 `docs/debug-log.md`；探针代码保留。

## Step 8：文档收尾

- [ ] 更新 `docs/test-cases.md`（左右两栏 × 各支付方式 × 手动/自动行为用例）。
- [ ] 更新 `docs/progress.md`。
- [ ] 更新 `docs/debug-log.md`（探针结论）。

---

## 风险 / 待确认

1. **🔴 两个 live Drop-in 同页（探针 2）**：Apple Pay / Google Pay 双实例初始化是主要风险。用户已定"全量先上，冲突再减"——冲突则减配并记 debug-log。
2. **自动提交幂等（探针 4）**：`paymentMethodRequestable` 可能多次 fire，必须 `submitting[mode]` 防抖，否则重复扣款。
3. **paymentOptionSelected 取值（探针 1）**：`isCardOption` 判断依赖实测，不凭文档假设。
4. **左栏 PayPal/Venmo 手动提交（探针 3）**：外部流程完成后不自动送、延后手动点能否取回 nonce。
5. **clientToken 复用（探针 5）**：同一 token 给两实例。
6. **CSS 响应式**：窄屏两栏 stack；两个 live 支付 widget 高度较大，注意布局不挤。
7. **成功后状态**：某一栏成功扣款后隐藏该栏按钮、显 reset；另一栏保持可用（隔离）。
