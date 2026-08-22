# 设计（前端）— Braintree Hosted Fields Vault with Purchase

> 日期：2026-08-22 · demo-hub · provider=braintree · sdk_version=server-sdk · product_key=hosted-fields-vault-with-purchase
> 上游需求：`docs/req/braintree/2026-08-22-req-hosted-fields-vault-with-purchase.md`

## 0. 一句话

复制 `hosted-fields` 前端三件套，加两个控件：**Save card 复选框（默认勾选）** + **Customer ID 输入框（`demo-cust-` 前缀 + 可编辑后缀，默认 `00001`）**，并把两者的值随支付一起 POST 给后端。其余（Hosted Fields 字段、卡种图标、8 事件、3DS、探针、reset）**逐字沿用 `hosted-fields.js`**。

## 1. 文件

| 文件 | 来源 | 改动 |
|---|---|---|
| `src/views/braintree/server-sdk/hosted-fields-vault-with-purchase.ejs` | 复制 `hosted-fields.ejs` | 加 Save card + Customer ID 两块 HTML/CSS；改 badge/标题/`window.DEMO.urls`/`<script src>` |
| `src/public/js/braintree/server-sdk/hosted-fields-vault-with-purchase.js` | 复制 `hosted-fields.js` | 加 `getCustomerId()`、Save card 联动禁用、`sendSale` body 增 `saveCard`/`customerId`、成功文案附 customer |

## 2. EJS 结构（相对 `hosted-fields.ejs` 的差异）

### 2.1 header / badge / 标题

```html
<span class="provider-badge badge-braintree">Braintree · server-sdk · Hosted Fields Vault</span>
<h1><%= title %></h1>
<p>Custom card fields (PCI SAQ A) that vault a new customer's card while charging</p>
```

### 2.2 新增：Customer ID 输入框（放在 amount-row 之后、threeds-row 之前）

直接搬 `dropin-vault-with-purchase.ejs` 第 45–52 行的结构 + 第 114–138 行的 CSS（`.customer-id-input-wrapper` / `.customer-id-prefix` / `.customer-id-suffix-input`）：

```html
<div class="customer-id-group" style="margin-bottom:14px">
  <label class="field-label" for="demo-customer-id-suffix">Customer ID (new customer)</label>
  <div class="customer-id-input-wrapper">
    <span class="customer-id-prefix">demo-cust-</span>
    <input id="demo-customer-id-suffix" class="amount-input customer-id-suffix-input" type="text"
      value="00001" aria-label="New customer ID suffix" />
  </div>
</div>
```

### 2.3 新增：Save card 复选框（放在 threeds-row 之后、sandbox-mode-badge 之前）

对齐 PayPal ACDC vault demo 的语义与文案，视觉复用本页已有的 `.threeds-row` / `.threeds-*` pill 开关样式（同一套 CSS 已在 `hosted-fields.ejs` 内），换 id：

```html
<div class="threeds-row">
  <input type="checkbox" id="save-card" class="threeds-input" checked />
  <label for="save-card" class="threeds-switch" aria-label="Save card to Vault"></label>
  <span class="threeds-label">Save card for future purchases (store_in_vault: ON_SUCCESS)</span>
</div>
```

> 沿用 pill 开关样式即可保持视觉一致；若想更贴近 ACDC demo 的原生 checkbox 也可，但 pill 与本页 3DS 开关统一更协调，推荐 pill。

### 2.4 保留不变

`amount-row`（currency + amount）、`threeds-row`（3DS）、`sandbox-mode-badge`、`hf-form`（三字段 + Pay Now）、`reset-btn`、`result`、`response-data`、`test-hint`、Hosted Fields 全部 CSS。

### 2.5 script 尾部

```html
<script>
  window.DEMO = {
    clientToken: '<%- clientToken %>',
    amount: '<%= defaultAmount %>',
    currency: '<%= currency %>',
    urls: {
      transaction: '/braintree/server-sdk/api/hosted-fields-vault-with-purchase/transaction',
    },
  }
</script>
<script src="https://js.braintreegateway.com/web/3.143.0/js/client.min.js"></script>
<script src="https://js.braintreegateway.com/web/3.143.0/js/hosted-fields.min.js"></script>
<script src="https://js.braintreegateway.com/web/3.143.0/js/three-d-secure.min.js"></script>
<script src="https://js.braintreegateway.com/web/3.143.0/js/data-collector.min.js"></script>
<script src="/js/braintree/server-sdk/hosted-fields-vault-with-purchase.js"></script>
```

## 3. 前端 JS（相对 `hosted-fields.js` 的差异）

### 3.1 常量块新增

```js
var CUSTOMER_ID_PREFIX = "demo-cust-";
var DEFAULT_CUSTOMER_ID_SUFFIX = "00001";
```

### 3.2 `getCustomerId()`（搬自 dropin-vault-with-purchase.js）

```js
function getCustomerId() {
  var suffix = document.getElementById("demo-customer-id-suffix").value.trim();
  return CUSTOMER_ID_PREFIX + suffix;   // 后缀为空时 → "demo-cust-"，后端再兜底
}
```

### 3.3 Save card 联动禁用 Customer ID 输入框

在 `wireControls()` 内新增：勾选状态决定 Customer ID 输入框是否可用。

```js
var saveCardEl = document.getElementById("save-card");
var custSuffixEl = document.getElementById("demo-customer-id-suffix");
function syncCustomerIdEnabled() {
  var on = saveCardEl.checked;
  custSuffixEl.disabled = !on;
  custSuffixEl.closest(".customer-id-group").style.opacity = on ? "" : "0.45";
}
saveCardEl.addEventListener("change", syncCustomerIdEnabled);
syncCustomerIdEnabled();   // 初始同步（默认勾选 → 可用）
```

### 3.4 `sendSale` body 增字段

现有 `sendSale(finalNonce, threeDSInfo)` 的 fetch body 增两个字段：

```js
body: JSON.stringify({
  nonce: finalNonce,
  deviceData: deviceData,
  amount: currentAmount,
  currency: currentCurrency,
  threeDSecure: threeDSInfo,
  saveCard: document.getElementById("save-card").checked,   // 新增
  customerId: document.getElementById("save-card").checked  // 新增（未勾选不传有意义值）
    ? getCustomerId()
    : undefined,
}),
```

### 3.5 成功文案附 customer

`sendSale` 成功分支，勾选时在结果行附上 customer：

```js
var savedCust = document.getElementById("save-card").checked ? getCustomerId() : null;
showResult(
  "✓ " + data.status + " · TX: " + data.transactionId +
    (savedCust ? " · customer: " + savedCust : ""),
  "success"
);
```

### 3.6 reset 复位

`reset-btn` 现有逻辑基础上，复位后缀默认值并重新同步禁用态：

```js
document.getElementById("demo-customer-id-suffix").value = DEFAULT_CUSTOMER_ID_SUFFIX;
syncCustomerIdEnabled();
```

### 3.7 保留不变（原样沿用 hosted-fields.js）

`inspect`、`showResult`/`showResponseData`/`clearResponseData`、`HF_CARD_SVGS` + `updateCardIcon`、`HF_STYLES`/`HF_FIELDS`、`HF_EVENTS` 8 事件 + `wireEvents`、`refreshPayButton`、`tokenizeErrorMessage`、`liabilityOk`（BT-8）、`verifyWith3DS`、`tryPay`、`init`（client + dataCollector + hostedFields）。

## 4. 交互流程

```
GET 页面 → client.create → dataCollector.create → hostedFields.create → 三字段就绪
用户填卡 → 字段 valid → Pay Now 可点
点击 Pay Now → tokenize(payload)
  ├─ 3DS toggle ON  → verifyWith3DS → liabilityOk 通过 → sendSale(result.nonce, info)
  └─ 3DS toggle OFF → sendSale(payload.nonce, null)
sendSale POST { nonce, deviceData, amount, currency, threeDSecure, saveCard, customerId }
  ← { transactionId, status, transaction }
  成功 → 隐藏表单，显示 New Payment，勾选时文案附 customer
```

## 5. 边界与错误

- Save card 未勾选 → `customerId: undefined`、`saveCard: false`；Customer ID 输入框置灰（不影响提交）。
- 后缀为空/纯空白 → `getCustomerId()` 返回 `"demo-cust-"`，后端兜底生成 id。
- 3DS 未通过 → `liabilityOk` 拦截，`showResult('✗ 3DS not passed …')`，重新启用 Pay。
- tokenize 错误 → `tokenizeErrorMessage(err)` 分类文案。
- 网络错误 / `data.error` → 显示 `✗`，重新启用 Pay。

## 6. 探针（规则：Inspect/Probe，前缀 `hf`）

沿用 `hosted-fields.js` 全部探针；新增一行确认提交参数：

```js
console.log("[hf] saveCard:", saveCard, "customerId:", saveCard ? getCustomerId() : "(none)");
```

`inspect('transaction', data.transaction)` 后额外确认 vault 结果：

```js
if (data.transaction && data.transaction.creditCard) {
  console.log("[hf] vaulted token:", data.transaction.creditCard.token);
}
if (data.transaction && data.transaction.customer) {
  console.log("[hf] customer.id:", data.transaction.customer.id);
}
```

## 7. 完成标准（FE）

- [ ] 页面加载：三字段就绪，Save card 默认勾选，Customer ID 前缀 `demo-cust-` + 后缀 `00001`
- [ ] 取消勾选 Save card → Customer ID 输入框置灰禁用
- [ ] 勾选支付成功 → 结果行显示 `· customer: demo-cust-xxxxx`，console 打印 vaulted token
- [ ] 未勾选支付成功 → 结果行不含 customer，console token 为 undefined
- [ ] 3DS 开 + 3DS 卡 → challenge 完成后成功
- [ ] reset 后回到默认后缀 + 勾选态 + 输入框可用
