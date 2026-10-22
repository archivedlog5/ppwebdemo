# 实现计划 — Braintree Web SDK + PayPal JS v5 Returning Customer Experience v1

> 日期：2026-10-20 · 路由：`/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer`
> 需求：`docs/req/braintree/2026-10-20-req-braintree-websdk-jsv5-paypal-vault-return-buyer.md`
> 设计：`docs/design/braintree/2026-10-20-design-be-braintree-websdk-jsv5-paypal-vault-return-buyer.md`、`docs/design/braintree/2026-10-20-design-fe-braintree-websdk-jsv5-paypal-vault-return-buyer.md`
> 参考文档：`docs/reference/braintree/braintree-paypal-vaulted-payments-v3.md`、`braintree-paypal-checkout-with-vault-flow-v3.md`、`braintree-paypal-client-side-javascript-v3.md`、`braintree-web-PayPalCheckout.md`

**Goal（一句话）**：新增一个 Braintree `server-sdk` demo，用 v3 `paypalCheckout` 组件 + PayPal JS SDK v5 实现已 vault 买家（`demo-cust-00008`）的 Returning customer experience：clientToken 带 customerId、`autoSetDataUserIdToken: true`，买家在 PayPal 弹窗内可 Change payment method，确认后完成真实 `transaction.sale` 扣款。

**Architecture**：自定义 Express Router（GET 需要 async `customer.find` + 条件 customerId）→ EJS 视图（onetime 布局 + 回头买家状态卡）→ 静态 JS（`paypalCheckout` 初始化 + `paypal.Buttons` + tokenize + POST）。服务端 `transaction.sale` 不传 `customer` / `customerId` / `storeInVaultOnSuccess`，避免重复入库。

**Tech Stack**：Node.js + Express + EJS + Vanilla JS + Braintree Web SDK 3.144.0（`client.min.js` + `paypal-checkout.min.js`）+ PayPal JS SDK v5（`loadPayPalSDK` 动态加载）。

**Global Constraints**：
- `product_key = websdk-jsv5-paypal-vault-return-buyer`；sdk_version = `server-sdk`
- Customer ID 固定 `demo-cust-00008`，页面只读
- 真实扣款；`flow: 'checkout'`，不是 `flow: 'vault'`
- `autoSetDataUserIdToken: true`；**不手动设置** `dataAttributes['user-id-token']`
- 只渲染 PayPal 钱包按钮（`fundingSource: PAYPAL`）
- USD/EUR + Amount；币种切换 reload
- 不写 Vault；不加 `storeInVaultOnSuccess`
- 数据库行已存在，**无 SQL**
- 不做自动测试；只 `node --check` + 用户人工沙盒验收
- 不改既有文件（`app.js` 加一行除外）

**Review Focus**：
- `autoSetDataUserIdToken` 是否被 3.144.0 接受，PayPal script 是否带 `data-user-id-token`（R1/R2）
- 弹窗内 Change payment method 是否真的出现（R3/R4）
- `transaction.paypal.payerId` 是否等于 vaulted `DFKK3Z9G7P8D4`（R5）
- 扣款后 customer 名下 PayPal 支付方式是否仍为 1 个（R6）
- 客户不存在 / 无 vaulted PayPal 时是否优雅降级、页面不 500

---

## 改动文件清单

| 操作 | 文件 |
|------|------|
| 🆕 | `apps/demo-hub/src/routes/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer.js` |
| 🆕 | `apps/demo-hub/src/views/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer.ejs` |
| 🆕 | `apps/demo-hub/src/public/js/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer.js` |
| ✏️ | `apps/demo-hub/src/app.js`（server-sdk 块加 1 行挂载） |
| 📄 | `apps/demo-hub/docs/req/braintree/2026-10-20-req-braintree-websdk-jsv5-paypal-vault-return-buyer.md`（已写） |
| 📄 | `apps/demo-hub/docs/design/braintree/2026-10-20-design-be-braintree-websdk-jsv5-paypal-vault-return-buyer.md`（已写） |
| 📄 | `apps/demo-hub/docs/design/braintree/2026-10-20-design-fe-braintree-websdk-jsv5-paypal-vault-return-buyer.md`（已写） |
| 📄 | `apps/demo-hub/docs/plans/braintree/2026-10-20-plan-braintree-websdk-jsv5-paypal-vault-return-buyer-v1.md`（本文件） |
| ❌ | 无 SQL（Supabase 行已存在） |

---

## Task 1 — 后端路由（GET + POST + buildTransaction）

**Files**
- Create: `apps/demo-hub/src/routes/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer.js`

**Interfaces**
- Consumes: `getGateway()` from `./_config`、`getProduct()` / `getProviderProducts()` from `../../../config/products`、`C` from `../../../config/bt-constants`
- Produces: GET 渲染变量 `clientToken / defaultAmount / currency / customerId / customerExists / returningBuyer / vaultedPaypalEmail / vaultedPayerId`；POST `/api/websdk-jsv5-paypal-vault-return-buyer/transaction`

- [ ] **Step 1: 写路由骨架与常量**

```js
const { Router } = require('express')
const { getGateway } = require('./_config')
const { getProduct, getProviderProducts } = require('../../../config/products')
const C = require('../../../config/bt-constants')

const PROVIDER = 'braintree'
const SDK_VERSION = 'server-sdk'
const PRODUCT_KEY = 'websdk-jsv5-paypal-vault-return-buyer'
const DEMO_CUSTOMER_ID = 'demo-cust-00008'
const DEFAULT_AMOUNT = '10.00'

const router = Router()
```

- [ ] **Step 2: GET handler — find-first + 条件 customerId**

实现 `router.get(`/${PRODUCT_KEY}`, async (req, res) => { ... })`：

1. `currency = req.query.currency === 'EUR' ? 'EUR' : 'USD'`
2. `mid` 按 currency 取 `BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID` / `BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID`
3. `customer.find(DEMO_CUSTOMER_ID)` 放 try/catch（不存在会抛异常）
4. `paypalAccounts = customer.paypalAccounts || []`
5. `activePaypal = paypalAccounts.filter(pm => !pm.revokedAt && pm.billingAgreementId)`
6. `vaultedPaypal = activePaypal.find(pm => pm.default) || activePaypal[0] || null`
7. `returningBuyer = !!(customer && vaultedPaypal)`
8. `tokenOpts = mid ? { merchantAccountId: mid } : {}`；`if (returningBuyer) tokenOpts.customerId = DEMO_CUSTOMER_ID`
9. `clientToken.generate(tokenOpts)`
10. `res.render('braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer', { ... })`，变量见 design-be §4.2

**验收**：客户存在时有 `returningBuyer=true`；客户不存在时 `customerExists=false` 且不 500。

- [ ] **Step 3: POST handler — transaction.sale**

实现 `router.post(`/api/${PRODUCT_KEY}/transaction`, async (req, res) => { ... })`：

1. `const { nonce, amount, ...extra } = req.body`
2. `if (!nonce) return 400 { error: 'nonce required' }`
3. `parsed = parseFloat(amount)`；`!isFinite(parsed) || parsed <= 0` → **400 `{ error: 'invalid amount' }`**（真实扣款不静默回落）；`amt = parsed.toFixed(2)`
4. `params = buildTransaction(nonce, amt, extra)`
5. `result = await gateway.transaction.sale(params)`
6. `!result.success` → 400 `{ error: result.message }`
7. 成功 → `{ transactionId, status, paymentInstrumentType, transaction }`

- [ ] **Step 4: `buildTransaction` — onetime 结构，去掉 customer 相关**

按 design-be §6 实现，关键点：

- `orderId: 'DEMO-BT-VAULTRET-' + Date.now()`
- `billing` / `shipping` / `taxAmount` / `purchaseOrderNumber` / `lineItems` / `descriptor` 与 onetime 一致
- `options: { submitForSettlement: true }`（**不加** `storeInVaultOnSuccess`）
- `paymentType === 'PayPalAccount'` → `options.paypal = { description: C.PAYPAL_DESC, customField: C.PAYPAL_FIELD }`
- `payerPhone` 剥非数字 → `shipping.internationalPhone`（BT-6）
- **不传** `customer` / `customerId`
- 结尾 `console.log('[websdk-jsv5-paypal-vault-return-buyer] buildTransaction params:', JSON.stringify(params, null, 2))`

**验收**：`node --check` 通过；`transaction.sale` 参数中无 `customer` / `customerId` / `storeInVaultOnSuccess`。

---

## Task 2 — EJS 视图（onetime 布局 + 状态卡）

**Files**
- Create: `apps/demo-hub/src/views/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer.ejs`

**Interfaces**
- Consumes: GET 渲染变量（Task 1）
- Produces: `#demo-currency` / `#demo-amount` / `#paypal-button-container` / `#reset-btn` / `#result` / `#response-data`；`window.DEMO`

- [ ] **Step 1: header / sandbox-card 结构**

复制 `websdk-jsv5-paypal-onetime.ejs`，改动：

1. badge → `Braintree · server-sdk · PayPal Vault (Returning Buyer)`
2. 副标题 → `Returning-customer experience — an already-vaulted buyer pays again with their saved PayPal account`
3. `amount-row` 保留（USD/EUR + amount）
4. 在 `amount-row` 之后插入状态卡/警告（见 Step 2）
5. 集成说明文案改为 returning customer + Change payment method 在弹窗内
6. `#paypal-button-container` / `#reset-btn` / `#result` / `#response-data` / `.test-hint` 保留
7. 测试提示改为指定 `cwenup2025@personal.com` + 弹窗内 Change payment method

- [ ] **Step 2: 状态卡 / 降级警告**

```html
<% if (returningBuyer) { %>
<div class="returning-buyer-card">
  <div class="rb-header">
    <span class="rb-badge">Returning buyer</span>
    <span class="rb-status">✓ Vaulted PayPal account on file</span>
  </div>
  <div class="rb-grid">
    <div class="rb-item">
      <span class="rb-label">Customer ID</span>
      <code><%= customerId %></code>
    </div>
    <div class="rb-item">
      <span class="rb-label">PayPal email</span>
      <code><%= vaultedPaypalEmail %></code>
    </div>
    <div class="rb-item">
      <span class="rb-label">Payer ID</span>
      <code><%= vaultedPayerId %></code>
    </div>
  </div>
</div>
<% } else { %>
<div class="returning-buyer-warning">
  <% if (customerExists) { %>
  <strong>No vaulted PayPal account found for <code><%= customerId %></code>.</strong>
  The PayPal button will behave like a normal one-time checkout.
  Vault a PayPal account first with
  <a href="/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase">PayPal Vault (No Purchase)</a>
  using suffix <code>00008</code>, then reload this page.
  <% } else { %>
  <strong>Customer <code><%= customerId %></code> was not found.</strong>
  The PayPal button will behave like a normal one-time checkout.
  Create/vault the customer first with
  <a href="/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase">PayPal Vault (No Purchase)</a>
  using suffix <code>00008</code>, then reload this page.
  <% } %>
</div>
<% } %>
```

- [ ] **Step 3: `<style>` 块**

新增 `.returning-buyer-card`（绿色系）、`.returning-buyer-warning`（琥珀色系）、`.rb-*`；复用 onetime 的 `.integration-note` 和 vault-without-purchase 的 `.result-msg.info`。样式细节见 design-fe §1。

- [ ] **Step 4: `window.DEMO` + 脚本**

```html
<script>
  window.DEMO = {
    clientToken: <%- JSON.stringify(clientToken) %>,
    amount: <%- JSON.stringify(defaultAmount) %>,
    currency: <%- JSON.stringify(currency) %>,
    customerId: <%- JSON.stringify(customerId) %>,
    returningBuyer: <%= returningBuyer ? 'true' : 'false' %>,
    customerEmail: <%- JSON.stringify(vaultedPaypalEmail || '') %>,
    urls: {
      transaction: '/braintree/server-sdk/api/websdk-jsv5-paypal-vault-return-buyer/transaction',
    },
  }
</script>
<script src="https://js.braintreegateway.com/web/3.144.0/js/client.min.js"></script>
<script src="https://js.braintreegateway.com/web/3.144.0/js/paypal-checkout.min.js"></script>
<script src="/js/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer.js"></script>
```

**验收**：页面结构完整；状态卡/警告由 `returningBuyer` 条件渲染；无 3DS toggle、无 Customer ID 输入框。

---

## Task 3 — 客户端 JS（初始化 + 按钮 + 支付 + 探针）

**Files**
- Create: `apps/demo-hub/src/public/js/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer.js`

**Interfaces**
- Consumes: `window.DEMO`（`clientToken` / `amount` / `currency` / `customerId` / `returningBuyer` / `customerEmail` / `urls.transaction`）
- Produces: PayPal 按钮渲染、tokenize 后 POST、结果展示

- [ ] **Step 1: IIFE + 常量块 + 辅助函数**

复制 `websdk-jsv5-paypal-onetime.js` 的结构：

- 常量：`PAYPAL_DISPLAY_NAME` / `PP_ITEM_*` / `SHIPPING_*` / `BILLING_PHONE`
- `currentAmount` / `currentCurrency` / `paypalCheckoutInstance`
- `inspect()`（前缀 `[websdk-jsv5-paypal-vault-return-buyer-PROBE]`）
- `showResult()` / `showResponseData()` / `clearResponseData()`
- `probePayPalScript()`（新增，见 design-fe §4）

- [ ] **Step 2: `init()` — 关键初始化链**

```js
braintree.client.create({ authorization: DEMO.clientToken }, function (clientErr, clientInstance) {
  // ...
  braintree.paypalCheckout.create({
    client: clientInstance,
    autoSetDataUserIdToken: DEMO.returningBuyer === true,
  }, function (paypalCheckoutErr, ppInstance) {
    // ...
    ppInstance.loadPayPalSDK({
      currency: currentCurrency,
      intent: 'capture',
      components: 'buttons',
      'buyer-country': 'US',
      commit: true,
      'disable-funding': 'venmo,paylater,card,bancontact,blik,eps,giropay,ideal,mercadopago,mybank,p24,sepa,sofort',
    }, function (loadSDKErr) {
      // ...
      probePayPalScript();
      renderButtons();
    });
  });
});
```

**验收**：Console 出现 `paypalCheckout instance created`、`PayPal JS SDK loaded`、`PayPal SDK script`（含 `data-user-id-token`）。

- [ ] **Step 3: `renderButtons()`**

```js
window.paypal.Buttons({
  style: { layout: 'vertical', color: 'gold', shape: 'rect' },
  fundingSource: window.paypal.FUNDING.PAYPAL,
  createOrder: function () {
    // 读 DOM 金额 → 校验正数/两位小数 → 捕获 pendingAmount/pendingCurrency
    // → setAmountLocked(true) + clearResult() → createPayment({ flow:'checkout', ... })
  },
  onApprove: function (data) { /* tokenizePayment → submitTransaction */ },
  onCancel: function () { /* unlock + clearResult + info */ },
  onError: function (err) { /* unlock + clearResult + error */ },
}).render('#paypal-button-container')
  .then(...)
  .catch(function (err) { showResult('✗ Failed to render PayPal button: ...', 'error') })
```

- `createPayment` 参数与 onetime 一致（amount/currency/intent/userAction/displayName/shippingAddressOverride/lineItems/amountBreakdown）
- **金额锁定**：`createOrder` 捕获的 `pendingAmount`/`pendingCurrency` 是唯一扣款依据；支付期间 `#demo-amount` disabled
- **不传** `requestBillingAgreement`（不是 Checkout with Vault）
- **不传** `vault: true`

- [ ] **Step 4: `submitTransaction(payload)`**

POST body：`nonce / paymentType / amount / currency / payerEmail / payerPhone / payerCountry`（无 customerId）；`amount`/`currency` 使用 `createOrder` 捕获的 `pendingAmount`/`pendingCurrency`（**不读 live 变量**）；开头 `clearResult()`；成功文案包含 `data.status`、`data.transactionId`、`DEMO.customerId`（仅 `DEMO.returningBuyer` 时）、`transaction.paypal.payerId`；失败显示 `data.error`；`.finally` 解锁 amount input。

- [ ] **Step 5: `wireControls()` + 启动**

- `#demo-currency` change → reload `?currency=` + `encodeURIComponent(...)` + `&amount=` + `encodeURIComponent(...)`
- `#demo-amount` change → 更新 `currentAmount`（createOrder 时校验/捕获）
- `#reset-btn` click → `clearResult()`（清结果 + 隐藏自身）
- 文件末尾 `wireControls(); init();`

**验收**：`node --check` 通过；无语法错误；探针齐全。

---

## Task 4 — 挂载路由（`app.js`）

**Files**
- Modify: `apps/demo-hub/src/app.js`（server-sdk 块）

- [ ] **Step 1: 在 `websdk-jsv5-paypal-vault-with-purchase` 之后加一行**

```js
app.use(btSdk, require('./routes/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer'))
```

**验收**：`npm run dev:demo-hub` 启动无报错；GET `/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer` 200。

---

## Task 5 — 语法检查与人工验收

> 本任务明确**不做自动测试**；由用户按沙盒步骤人工验收。

- [ ] **Step 1: `node --check`**

```bash
node --check apps/demo-hub/src/routes/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer.js
node --check apps/demo-hub/src/public/js/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer.js
```

Expected: 无输出（退出码 0）。

- [ ] **Step 2: 启动 demo-hub**

```bash
npm run dev:demo-hub
```

Expected: 无启动报错；页面 200。

- [ ] **Step 3: 人工沙盒验收（用户执行）**

| # | 用例 | 预期 |
|---|------|------|
| 1 | 打开页面 | 状态卡显示 `demo-cust-00008` / `cwenup2025@personal.com` / `DFKK3Z9G7P8D4`；只渲染 PayPal 按钮 |
| 2 | 点按钮 → 用 vaulted 买家登录 | 弹窗内出现 **Change payment method**（R3）；可继续或更换资金来源 |
| 3 | 同意 → 回跳 | ✓ + transactionId + status + Payer ID |
| 4 | 查看 transaction | `transaction.paypal.payerId = DFKK3Z9G7P8D4`（R5）；customer 名下 PayPal 方式仍 1 个（R6） |
| 5 | 弹窗取消 | info 提示「PayPal payment cancelled」 |
| 6 | 修改金额再付 | transaction.amount 与 lineItems.unitAmount 为新金额 |
| 7 | USD ↔ EUR | reload 后按钮正常；按对应 merchantAccountId 结算（R7） |
| 8 | Console 探针 | `data-user-id-token` 非空（R2）；`window.paypal.version`；tokenizePayload；transaction |
| 9 | 降级路径（可选） | 客户不存在/无 vaulted PayPal → 警告；按钮仍走普通 one-time；页面不 500 |
| 10 | 金额锁定 | 点按钮打开 PayPal 弹窗后，`#demo-amount` 被 disabled；扣款金额 = 弹窗批准金额（`pendingAmount`） |
| 11 | 非法金额 | `POST` amount 为 0/NaN/负数 → 400 `invalid amount`（不静默改金额） |

- [ ] **Step 4: 回填文档**

- `docs/debug-log.md`：R1–R7 实测结论 + 任何报错/解决方案
- `docs/test-cases.md`：新增本 demo 的测试用例与结果
- `docs/progress.md`：记录完成状态
- `docs/todos.md`：勾选/新增任务

---

## 风险 / 待确认（与 req §5 对应）

| # | 风险 | 缓解 |
|---|------|------|
| R1 | `autoSetDataUserIdToken` 不被 3.144.0 识别 | 探针 `data-user-id-token`；升级 braintree-web 3.x 到支持版本 |
| R2 | PayPal script 无 `data-user-id-token` | 同上；**不要**手动设置 `user-id-token`（会关闭 view/edit FI） |
| R3 | Change payment method 不出现 | 确认登录 `cwenup2025@personal.com`；确认 BA 未 revoked；尝试设 default；记录 debug-log |
| R4 | vaulted PayPal `default=false` | 官方不要求 default；若 R3 失败，手动设 default 后复测 |
| R5 | transaction.paypal 字段结构 | 探针打印完整 transaction；按实际字段调整展示 |
| R6 | 不传 customerId 是否仍有副作用 | 扣款后核对 customer 支付方式数量仍为 1；若新增，记录并评估 |
| R7 | EUR 扣款失败 | 先测 USD；EUR 失败记录具体错误，保留 USD 为默认 |

---

## NOT in scope

- ❌ Pay Later / Venmo / 卡支付（只做 PayPal 钱包）
- ❌ `flow: 'vault'` / Checkout with Vault / `requestBillingAgreement`
- ❌ `storeInVaultOnSuccess` / `paymentMethod.create` / 任何 Vault 写入
- ❌ MIT / 直接用 vault token 扣款
- ❌ PayPal JS SDK v6（`paypal-checkout-v6`）
- ❌ 3DS（PayPal 无）
- ❌ dataCollector / deviceData
- ❌ 自动测试文件
- ❌ 数据库 SQL（行已存在）
- ❌ 修改既有 demo / `dropin-ui` 横幅
