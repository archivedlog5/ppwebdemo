# 设计文档（前端）— Braintree Drop-in Vault with Purchase

**日期：** 2026-07-23
**状态：** 设计完成，待实现
**Provider / SDK / product_key：** `braintree` / `server-sdk` / `dropin-vault-with-purchase`
**关联需求：** `docs/req/braintree/2026-07-23-req-dropin-vault-with-purchase.md`
**关联后端设计：** `docs/design/braintree/2026-07-23-design-be-dropin-vault-with-purchase.md`

---

## 1. 设计目标

在 `dropin-ui` 页面基础上，只新增一个 **Customer ID 输入框**（固定前缀 `demo-cust-` + 可编辑后缀，默认后缀 `00001`），其余布局、样式、Drop-in 支付方式配置全部复用现有 `dropin-ui` 的视觉与交互模式，保持 demo-hub 一致的沙盒风格。

---

## 2. 复用现有 CSS / 组件（不新增样式，除 Customer ID 输入框外）

| 组件 | 复用来源 |
|------|---------|
| `.sandbox-page` / `.sandbox-header` / `.sandbox-card` | 全局 sandbox 样式 |
| `.amount-row` / `.currency-group` / `.amount-group` | 与 `dropin-ui.ejs` 相同 |
| `.threeds-row` / `.threeds-switch`（3DS 开关） | 与 `dropin-ui.ejs` 相同，直接复制 `<style>` 块 |
| `.pay-btn` / `#dropin-container` / `#result` / `#response-data` | 与 `dropin-ui.ejs` 相同 |
| `.field-label`（字段标签样式） | 已存在于全局样式，Customer ID 输入框直接复用 |

**新增：** Customer ID 输入框为固定前缀（`<span>`，复用 `.amount-input` 配色但不可编辑）+ 可编辑后缀（`<input>`，复用 `.amount-input`），两者包在一个 flex 容器 `.customer-id-input-wrapper` 内，单独新增少量 CSS（前缀块 + 容器边框）。

---

## 3. 页面结构（EJS：`dropin-vault-with-purchase.ejs`）

```html
<%- include('../../partials/header', { title, provider, sdkVersion, currentProductKey, currentSdkVersion, sidebarProducts, showSidebar }) %>

<div class="sandbox-page">
  <div class="sandbox-header">
    <span class="provider-badge badge-braintree">Braintree · server-sdk · Drop-in Vault</span>
    <h1><%= title %></h1>
    <p>Drop-in UI — vault a new customer's payment method while completing a purchase</p>
  </div>

  <div class="sandbox-card">
    <div class="amount-row">
      <!-- currency-group / amount-group：与 dropin-ui.ejs 完全一致 -->
    </div>

    <!-- NEW：Customer ID 输入框，放在 amount-row 下方、3DS toggle 上方 -->
    <div class="customer-id-group" style="margin-bottom:14px">
      <label class="field-label" for="demo-customer-id-suffix">Customer ID (new customer)</label>
      <div class="customer-id-input-wrapper">
        <span class="customer-id-prefix">demo-cust-</span>
        <input id="demo-customer-id-suffix" class="amount-input customer-id-suffix-input" type="text"
          value="00001" aria-label="New customer ID suffix" />
      </div>
    </div>

    <div class="threeds-row"> <!-- 与 dropin-ui.ejs 完全一致 --> </div>

    <span class="sandbox-mode-badge">⚡ Sandbox Mode</span>
    <div id="dropin-container"></div>
    <button id="pay-btn" class="pay-btn pay-btn-paypal" type="button" disabled>Pay Now</button>
    <button id="reset-btn" class="pay-btn pay-btn-braintree" type="button" style="display:none">New Payment</button>
    <div class="result-msg" id="result" role="alert" aria-live="polite"></div>
    <pre id="response-data" style="display:none;..."></pre>

    <div class="test-hint"><!-- 测试卡号提示，与 dropin-ui.ejs 一致 --></div>
  </div>
</div>

<style>
  /* .braintree-placeholder + .threeds-* 整段复制自 dropin-ui.ejs，不改动 */
  /* NEW：.customer-id-input-wrapper / .customer-id-prefix / .customer-id-suffix-input（固定前缀 + 可编辑后缀） */
</style>

<script>
  window.DEMO = {
    clientToken: '<%- clientToken %>',
    amount: '<%= defaultAmount %>',
    currency: '<%= currency %>',
    urls: {
      transaction: '/braintree/server-sdk/api/dropin-vault-with-purchase/transaction',
    },
  }
</script>
<script src="https://js.braintreegateway.com/web/dropin/1.46.1/js/dropin.min.js"></script>
<script src="/js/braintree/server-sdk/dropin-vault-with-purchase.js"></script>

<%- include('../../partials/footer', { showSidebar }) %>
```

---

## 4. Customer ID 输入框行为

- **前缀**：固定文本 `demo-cust-`，不可编辑，纯展示（`<span class="customer-id-prefix">`）。
- **默认值**：后缀 `<input>` 的默认值固定为常量 `00001`（非时间戳），同一页面多次刷新看到的默认值一致。
- **编辑**：用户只编辑后缀部分，普通文本输入，不做实时校验（后端兜底处理空值）。
- **提交时机**：Pay 按钮点击时读取后缀输入框的值，前端拼接 `CUSTOMER_ID_PREFIX + 后缀` 得到完整 `customerId`；不需要像 currency 那样触发 reload 或 `updateConfiguration`（customer.id 只在服务端 `transaction.sale` 时使用，与 Drop-in 初始化无关）。
- **New Payment（reset）后**：后缀输入框重置回默认值 `00001`（不是重新生成一个新值——固定默认值，用户想测试新用户需自行修改后缀）。

---

## 5. 前端交互流程（`public/js/braintree/server-sdk/dropin-vault-with-purchase.js`）

在 `dropin-ui.js` 基础上，唯一的逻辑差异是 `onPayClick` 的 fetch body 多传一个字段：

```js
var CUSTOMER_ID_PREFIX = 'demo-cust-'
var DEFAULT_CUSTOMER_ID_SUFFIX = '00001'

function getCustomerId() {
  var suffix = document.getElementById('demo-customer-id-suffix').value.trim()
  return CUSTOMER_ID_PREFIX + suffix
}

function wireControls() {
  // ... 与 dropin-ui.js 完全一致（currency / amount / 3DS toggle / reset）

  // NEW：页面加载时确保后缀输入框为默认值（EJS 已设置 value="00001"，这里保持一致）
  document.getElementById('demo-customer-id-suffix').value = DEFAULT_CUSTOMER_ID_SUFFIX

  document.getElementById('reset-btn').addEventListener('click', function () {
    clearResponseData()
    document.getElementById('demo-customer-id-suffix').value = DEFAULT_CUSTOMER_ID_SUFFIX // NEW：重置回默认后缀
    var el = document.getElementById('result')
    el.textContent = ''
    el.className = 'result-msg'
    teardownAndRecreate()
  })
}

function onPayClick(instance, payBtn) {
  // ... tokenize / requestPaymentMethod 与 dropin-ui.js 完全一致

  instance.requestPaymentMethod(requestOpts, function (err, payload) {
    // ... 与 dropin-ui.js 完全一致的 inspect + apBillingContact 提取

    var customerId = getCustomerId() // NEW
    console.log('[dropin-vault-with-purchase] customerId:', customerId) // NEW

    fetch(DEMO.urls.transaction, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nonce: payload.nonce,
        deviceData: payload.deviceData,
        paymentType: payload.type,
        amount: currentAmount,
        currency: currentCurrency,
        customerId: customerId, // NEW
        payerEmail: payload.details && payload.details.email || undefined,
        payerPhone: payload.details && payload.details.phone || undefined,
        payerCountry: payload.details && payload.details.countryCode || undefined,
        apBillingContact: apBillingContact,
      }),
    })
      .then(function (r) { return r.json() })
      .then(function (data) {
        inspect('transaction', data.transaction || data)
        if (data.error) {
          showResult('✗ ' + data.error, 'error')
          clearResponseData()
          instance.clearSelectedPaymentMethod()
          payBtn.disabled = false
        } else {
          showResult(
            '✓ ' + data.status + ' · TX: ' + data.transactionId +
            ' · customer: ' + customerId + ' · ' + payload.type, // NEW：结果文案加 customer id
            'success',
          )
          showResponseData(data.transaction || data)
          payBtn.style.display = 'none'
          document.getElementById('reset-btn').style.display = 'block'
        }
      })
      .catch(function (e) { showResult('✗ Network error: ' + e.message, 'error') })
  })
}
```

其余（`buildDropInOptions`、`MERCHANT_NAME` 等全部常量块、`wireDropIn`、`inspect`）与 `dropin-ui.js` 逐行一致，**除下方「PayPal Vault 修正」一节的例外**。

---

## 5a. PayPal Vault 修正（2026-07-24，实测发现）

`dropin-ui.js` 里 `paypal`/`paypalCredit` 的配置是纯一次性 Checkout（`flow: 'checkout'` + amount/currency/lineItems 等），不含 vault 能力。本 demo 需要 vault，PayPal 侧必须走 Braintree 的 **Checkout with Vault** 模式（参考文档 `docs/reference/braintree/braintree-paypal-checkout-with-vault-flow-v3.md`），否则即使后端 `transaction.sale` 传了 `storeInVaultOnSuccess: true`，PayPal 账户也不会真正建立 Billing Agreement / 存入 Vault。

**结论：不是把 `flow` 改成 `'vault'`**（那是纯签约、不购买的模式，需要单独的 setup-only 场景）。**保持 `flow: 'checkout'`，仅新增 `requestBillingAgreement: true`**，其余 checkout 专属字段（`amount`/`currency`/`lineItems`/`amountBreakdown`/`shippingAddressOverride`/`userAction`）全部保留不动：

```js
var paypalConfig = {
  flow:                    "checkout",
  requestBillingAgreement: true, // NEW：Checkout with Vault —— 缺了这个 storeInVaultOnSuccess 不会真正生效
  intent:                  "capture",
  offerCredit:             true,
  amount:                  currentAmount,
  currency:                currentCurrency,
  displayName:             PAYPAL_DISPLAY_NAME,
  enableShippingAddress:   true,
  shippingAddressEditable: false,
  landingPageType:         PAYPAL_LANDING_PAGE,
  userAction:              "COMMIT",
  shippingAddressOverride: { /* 不变 */ },
  lineItems:               [ /* 不变 */ ],
  amountBreakdown:         { itemTotal: currentAmount },
};
```

**验证方式（交易成功后）：** `response-data` 面板 / `inspect('transaction', ...)` 里核对 `transaction.paypal.implicitlyVaultedPaymentMethodToken` 字段是否存在——这是 Checkout with Vault 流程下 PayPal vault 是否成功的判定依据（不是通用的 `paymentMethodToken` 路径）。详见 BE 设计文档 §10。

---

## 6. 事件 + inspect

复用 `dropin-ui.js` 的探针前缀改为 `[dropin-vault-PROBE]` / `[dropin-vault-with-purchase]`：

- `instance` 创建后：`inspect('instance', instance)`
- `requestPaymentMethod` payload：`console.group` 打印 type/nonce/deviceData（截断）/threeDSecureInfo
- 新增：`console.log('[dropin-vault-with-purchase] customerId:', customerId)`
- 后端响应：`inspect('transaction', data.transaction || data)` —— 重点核对是否含 `paymentMethodToken`（vault 成功的关键字段），PayPal 额外核对 `transaction.paypal.implicitlyVaultedPaymentMethodToken`（见 §5a），实测结论记 `docs/debug-log.md`

---

## 7. 状态与可访问性

| 状态 | 处理 |
|------|------|
| Customer ID 输入框 | 固定前缀 `<span>` + `<label>` + `<input>`（仅后缀可编辑）；`aria-label` 兜底 |
| 空后缀提交 | 前端不拦截，交给后端兜底生成（避免"必须填写"这种额外约束，需求未要求） |
| result 区域 | 沿用 `role="alert" aria-live="polite"` |
| 3DS / currency / reset | 行为与 `dropin-ui` 完全一致 |

---

## 8. 控件联动

- **currency 切换** → reload 页面（沿用 dropin-ui）；Customer ID 后缀输入框在 reload 后恢复默认值 `00001`（因为是新页面加载）。
- **amount 变更** → 与 dropin-ui 一致，只更新 Drop-in 内部各支付方式金额，不影响 Customer ID。
- **3DS toggle** → teardown + 重建 Drop-in，Customer ID 输入框的值不受影响（不在 Drop-in 容器内）。
- **reset（New Payment）** → teardown + 重建 Drop-in + 后缀输入框重置回默认值 `00001`。

---

## 9. 前端常量块

在 `dropin-ui.js` 常量块基础上新增两个：`CUSTOMER_ID_PREFIX = 'demo-cust-'`、`DEFAULT_CUSTOMER_ID_SUFFIX = '00001'`；其余（`MERCHANT_NAME`、billing/shipping 常量、PayPal/Apple Pay/Google Pay 专属常量）与 `dropin-ui.js` 完全一致。

---

## 10. 新增样式清单

新增 `.customer-id-input-wrapper`（flex 容器 + 边框）、`.customer-id-prefix`（固定前缀展示块）、`.customer-id-suffix-input`（去边框，融入容器）；后缀输入框本身复用 `.amount-input` 的字体/内边距。

---

## 11. 成功标准

- [ ] 页面加载即看到 Customer ID 输入框，前缀 `demo-cust-` 固定显示，后缀默认值为 `00001`
- [ ] 修改后缀后支付成功，`showResult` 文案中包含完整 Customer ID
- [ ] `response-data` 面板中的 `transaction` 数据可见 vault 相关字段（如 `paymentMethodToken`），供开发者对照
- [ ] PayPal 支付成功后 `transaction.paypal.implicitlyVaultedPaymentMethodToken` 字段存在（§5a，Checkout with Vault 生效判定）
- [ ] New Payment 后后缀输入框重置回默认值 `00001`
- [ ] 控制台可见 `[dropin-vault-PROBE]` 系列日志
