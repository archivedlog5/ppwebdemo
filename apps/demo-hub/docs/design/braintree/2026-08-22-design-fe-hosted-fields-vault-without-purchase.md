# 前端设计 — Braintree Hosted Fields Vault without Purchase

> 日期：2026-08-22 · demo-hub · provider=braintree · sdk_version=server-sdk · product_key=hosted-fields-vault-without-purchase
> 上游需求：`docs/req/braintree/2026-08-22-req-hosted-fields-vault-without-purchase.md`

## 0. 一句话

复制 `hosted-fields` 前端三件套，做三件事：**删金额输入框**、**加 Customer ID 输入框（`demo-cust-` 前缀 + 可编辑后缀，默认 `00005`，始终启用）**、**主按钮 "Pay Now" → "Save Card"**；提交改为 POST 到 `/vault`（不下单）。3DS toggle、Hosted Fields 字段、卡种图标、8 事件、探针、reset 逐字沿用。**无 Save card 复选框。**

## 1. 文件

| 文件 | 来源 | 改动 |
|---|---|---|
| `src/views/braintree/server-sdk/hosted-fields-vault-without-purchase.ejs` | 复制 `hosted-fields.ejs` | 删 amount-row；加 Customer ID 块；改 badge/标题/按钮文案/`window.DEMO.urls`（去 amount，加 vault）/`<script src>` |
| `src/public/js/braintree/server-sdk/hosted-fields-vault-without-purchase.js` | 复制 `hosted-fields.js` | 去金额逻辑；加 `getCustomerId()`；`sendSale`→`sendVault`（POST `/vault`，body 去 amount、加 customerId/paymentType）；成功文案改「vaulted token + verification」 |

## 2. EJS 结构（相对 `hosted-fields.ejs` 的差异）

### 2.1 header / badge / 标题

```html
<span class="provider-badge badge-braintree">Braintree · server-sdk · Hosted Fields Vault</span>
<h1><%= title %></h1>
<p>Custom card fields (PCI SAQ A) that vault a new customer's card with card verification — no purchase</p>
```

### 2.2 删除：金额输入框

移除 `hosted-fields.ejs` 里 amount-row 中的 `#demo-amount` 输入框。**保留 currency 选择器**（切币种 reload → 决定 merchantAccountId）。若原 currency 与 amount 在同一 `.amount-row`，改为只留 currency 一列。

### 2.3 新增：Customer ID 输入框（放在 currency 行之后、threeds-row 之前，始终启用）

搬 `hosted-fields-vault-with-purchase.ejs` 的结构 + `.customer-id-*` CSS（源自 `dropin-vault-with-purchase.ejs`），后缀默认 `00005`：

```html
<div class="customer-id-group" style="margin-bottom:14px">
  <label class="field-label" for="demo-customer-id-suffix">Customer ID (new or existing)</label>
  <div class="customer-id-input-wrapper">
    <span class="customer-id-prefix">demo-cust-</span>
    <input id="demo-customer-id-suffix" class="amount-input customer-id-suffix-input" type="text"
      value="00005" aria-label="Customer ID suffix" />
  </div>
</div>
```

> **无复选框联动**：本 demo 无 Save card 开关，Customer ID 输入框始终可用（不置灰）。

### 2.4 改按钮文案

- 主按钮 `#pay-btn`：`Pay Now` → **`Save Card`**。
- reset 按钮 `#reset-btn`：`Save Another`（或沿用现文案，二选一，推荐 `Save Another` 与语义一致）。

### 2.5 保留不变

`threeds-row`（3DS toggle）、`sandbox-mode-badge`、`hf-form`（三字段）、卡种图标 CSS、`result`、`response-data`、`test-hint`、Hosted Fields 全部 CSS。

### 2.6 script 尾部

```html
<script>
  window.DEMO = {
    clientToken: '<%- clientToken %>',
    currency: '<%= currency %>',
    urls: {
      vault: '/braintree/server-sdk/api/hosted-fields-vault-without-purchase/vault',
    },
  }
</script>
<script src="https://js.braintreegateway.com/web/3.143.0/js/client.min.js"></script>
<script src="https://js.braintreegateway.com/web/3.143.0/js/hosted-fields.min.js"></script>
<script src="https://js.braintreegateway.com/web/3.143.0/js/three-d-secure.min.js"></script>
<script src="https://js.braintreegateway.com/web/3.143.0/js/data-collector.min.js"></script>
<script src="/js/braintree/server-sdk/hosted-fields-vault-without-purchase.js"></script>
```

> 无 `amount` 注入（`window.DEMO` 去掉 `amount` 字段）。

## 3. 前端 JS（相对 `hosted-fields.js` 的差异）

### 3.1 常量块

```js
var CUSTOMER_ID_PREFIX = "demo-cust-";
var DEFAULT_CUSTOMER_ID_SUFFIX = "00005";
var VERIFICATION_AMOUNT = "1.00";   // 仅喂 3DS verifyCard，不展示/不扣款
```

### 3.2 `getCustomerId()`（搬自 dropin/hosted-fields-vault-with-purchase）

```js
function getCustomerId() {
  var suffix = document.getElementById("demo-customer-id-suffix").value.trim();
  return CUSTOMER_ID_PREFIX + suffix;   // 后缀为空 → "demo-cust-"，后端兜底
}
```

### 3.3 去掉金额读取

删除 `hosted-fields.js` 里对 `#demo-amount` 的读取与 `currentAmount` 相关逻辑。currency 仍从 `#demo-currency` 读（切换 reload）。

### 3.4 `tryPay` → 3DS 分支的 amount 改用 VERIFICATION_AMOUNT

3DS 开关打开时 `verifyWith3DS(payload)` 内部 `threeDSecure.verifyCard({ amount: VERIFICATION_AMOUNT, ... })` 用内部常量（原来用 `currentAmount`，现无金额 UI）。

### 3.5 `sendSale` → `sendVault`

改名并调整：POST 到 `DEMO.urls.vault`，body 去 amount，加 customerId / paymentType：

```js
function sendVault(finalNonce, threeDSInfo) {
  console.log("[hf] vault customerId:", getCustomerId());
  fetch(DEMO.urls.vault, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      nonce: finalNonce,
      deviceData: deviceData,
      currency: currentCurrency,
      customerId: getCustomerId(),
      paymentType: "CreditCard",
      threeDSecure: threeDSInfo,
    }),
  })
    .then(function (r) { return r.json(); })
    .then(function (data) {
      if (data.error) {
        showResult("✗ " + data.error +
          (data.verification ? " · " + data.verification.status : ""), "error");
        showResponseData(data);       // 失败也展示 verification 结构
        refreshPayButton(); return;
      }
      inspect("vault", data);
      showResult(
        "✓ Vaulted · token: " + data.token +
          " · " + (data.verification ? data.verification.status : "n/a") +
          " · customer: " + data.customerId,
        "success"
      );
      showResponseData(data);
    })
    .catch(function (e) { showResult("✗ " + e.message, "error"); refreshPayButton(); });
}
```

### 3.6 结果面板突出 verification

`showResponseData(data)` 展示后端返回的 `verification`（status / processorResponseCode / processorResponseText / cvvResponseCode / avsPostalCodeResponseCode / gatewayRejectionReason）+ `token` + `cardType` + `last4`。

### 3.7 reset 复位

```js
document.getElementById("demo-customer-id-suffix").value = DEFAULT_CUSTOMER_ID_SUFFIX;
```

（无复选框，无需 syncCustomerIdEnabled。）

### 3.8 保留不变（原样沿用 hosted-fields.js）

`inspect`、`showResult`/`showResponseData`/`clearResponseData`、`HF_CARD_SVGS` + `updateCardIcon`、`HF_STYLES`/`HF_FIELDS`、`HF_EVENTS` 8 事件 + `wireEvents`、`refreshPayButton`、`tokenizeErrorMessage`、`liabilityOk`（BT-8）、`verifyWith3DS`（仅 amount 改常量）、`init`（client + dataCollector + hostedFields）。

## 4. 交互流程

```
GET 页面 → client.create → dataCollector.create → hostedFields.create → 三字段就绪
用户填卡 → 字段 valid → Save Card 可点
点击 Save Card → tokenize(payload)
  ├─ 3DS toggle ON  → verifyWith3DS(VERIFICATION_AMOUNT) → liabilityOk 通过 → sendVault(result.nonce, info)
  └─ 3DS toggle OFF → sendVault(payload.nonce, null)
sendVault POST { nonce, deviceData, currency, customerId, paymentType:'CreditCard', threeDSecure }
  ← { token, customerId, cardType, last4, verification, paymentMethod }
  成功 → 显示 vaulted token + verification.status + customer
  失败（验证被拒）→ 显示 verification.status + 原因，卡未入库
```

## 5. 边界与错误

- 后缀为空/纯空白 → `getCustomerId()` 返回 `"demo-cust-"`，后端兜底生成 id。
- 已存 id 再次提交 → 后端 find-first 走已存分支，给已有 customer 挂新卡（不报「已存在」）。
- 卡验证失败 → `data.error` + `data.verification.status`，`showResult('✗ …')`，重新启用 Save Card；卡未入库。
- 3DS 未通过 → `liabilityOk` 拦截，`showResult('✗ 3DS not passed …')`，重新启用。
- tokenize 错误 → `tokenizeErrorMessage(err)` 分类文案。

## 6. 探针（前缀 `hf`）

沿用 `hosted-fields.js` 全部探针；新增：

```js
console.log("[hf] vault customerId:", getCustomerId(), "3ds:", threeDSToggle.checked);
```

`inspect('vault', data)` 后确认：

```js
if (data.verification) {
  console.group("[hf-PROBE] verification");
  console.log("status :", data.verification.status);
  console.log("cvv    :", data.verification.cvvResponseCode);
  console.log("avsZip :", data.verification.avsPostalCodeResponseCode);
  console.log("full   :", data.verification);
  console.groupEnd();
}
```

## 7. 完成标准（FE）

- [ ] 页面加载：三字段就绪，**无金额输入框、无 Save card 复选框**，Customer ID 前缀 `demo-cust-` + 后缀 `00005`，主按钮 "Save Card"
- [ ] 改后缀 → 成功卡提交 → 结果显示 vaulted token + `verified` + `· customer: demo-cust-xxxx`
- [ ] 验证失败卡 → 结果显示 `✗ … · processor_declined/gateway_rejected` + 原因，卡未入库
- [ ] 3DS 开 + 3DS 卡 → challenge 完成后成功入库
- [ ] 切 USD → EUR（reload）→ 成功入库
- [ ] reset 后回到默认后缀 `00005`，输入框可用
