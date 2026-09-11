# 前端设计 — Braintree Web SDK + PayPal JS v5 Vaulted Payments(纯 Vault)

> 日期：2026-09-04 · 文件：`src/views/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase.ejs` + `src/public/js/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase.js`
> 参考：`apps/demo-hub/docs/design/braintree/2026-08-25-design-fe-braintree-websdk-jsv5-paypal-onetime.md`（模板）

## 1. UI 结构

```
sandbox-page
└── sandbox-card
    ├── customer-id-row                      ← 从 dropin-vault-without-purchase 复用样式类
    │   └── label "Customer ID (new or existing)"
    │       └── 固定前缀 demo-cust- + input#demo-customer-id-suffix (默认 00002)
    ├── ⚡ Sandbox Mode badge
    ├── 集成说明段（静态文案：v3 组件 + PayPal JS v5 纯 Vault flow 流程简述 + "本流程不产生扣款"）
    ├── #paypal-button-container             ← paypal.Buttons 自动渲染区（仅 PayPal 主按钮）
    ├── button#reset-btn "New Vault"         ← 默认隐藏，vault 成功后显示
    ├── div#result.result-msg                ← 状态区（role=alert, aria-live=polite）
    ├── pre#response-data                    ← 结果 JSON（默认隐藏）
    └── div.test-hint
        └── "PayPal 沙盒测试：点击按钮 → 登录 PayPal 沙盒买家账号 → 同意 Billing Agreement → 返回后查看结果"
```

页面头（`sandbox-header`）：

```
badge: Braintree · server-sdk · PayPal Vault (No Purchase)
h1:    <%= title %> = Supabase display_name
p:     Vault a PayPal account via Braintree PayPalCheckout component + PayPal JS SDK v5 (no transaction)
```

**与 onetime demo 的差异点：**

| 元素 | onetime | 本 demo | 原因 |
|------|---------|---------|------|
| 金额/币种控件 | ✅（amount-row + 币种切换 reload） | ❌ | Vault flow 无金额（官方 currency presentment N/A），用户明确要求彻底去掉 |
| 按钮回调 | `createOrder` | **`createBillingAgreement`** | Vault flow 没有 order，只有 billing agreement |
| `fundingSource` | 不传（自动渲染多来源） | **`paypal.FUNDING.PAYPAL`** | Vault flow 不支持 Pay Later；官方指南示例显式指定 PayPal |
| Customer ID 输入 | ❌ | ✅（复用 dropin-vault-without-purchase 样式） | 服务端要把 PayPal 账号挂到指定 customer |
| 成功判定展示 | transaction.status + transactionId | paymentMethod.token + customerId | 本 demo 结果是 Vault 记录而非交易 |
| New Payment 按钮 | "New Payment" | "New Vault" | 文案对应动作（再次 vault） |
| 测试提示 | 无卡提示，PayPal 登录授权 | 同左 + 强调"同意 Billing Agreement" | Vault 弹窗多一步协议确认 |

## 2. `window.DEMO` 注入（EJS）

```html
<script>
  window.DEMO = {
    clientToken: '<%- clientToken %>',
    urls: {
      vault: '/braintree/server-sdk/api/websdk-jsv5-paypal-vault-without-purchase/vault',
    },
  }
</script>
```

（无 amount / currency —— 本 demo 不涉及。）

## 3. 脚本加载顺序（EJS 底部）

```html
<script src="https://js.braintreegateway.com/web/3.144.0/js/client.min.js"></script>
<script src="https://js.braintreegateway.com/web/3.144.0/js/paypal-checkout.min.js"></script>
<script src="/js/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase.js"></script>
```

- 不手动引 PayPal SDK —— `loadPayPalSDK({ vault: true })` 动态加载（PayPal JS v5，client-id 由 Braintree 按环境自动注入，**无需新增 env**）
- 顺序：Braintree client → paypal-checkout 组件 → 本地业务 JS

## 4. 组件初始化（`websdk-jsv5-paypal-vault-without-purchase.js`）

IIFE + `"use strict"`，顶部常量块（浏览器端无法 require bt-constants，与服务端各维护一份，遵循 CLAUDE.md 规则 8）：

```js
(function () {
  "use strict";

  console.log("[websdk-jsv5-paypal-vault-without-purchase] websdk-jsv5-paypal-vault-without-purchase.js loaded");

  // ── 常量（与服务端 bt-constants 各维护一份）──
  var CUSTOMER_ID_PREFIX = "demo-cust-";          // 与 dropin vault 系列一致
  var DEFAULT_CUSTOMER_SUFFIX = "00002";
  var BA_DESCRIPTION = "CWEN5 PayPal Vault Demo";  // billing agreement 描述（弹窗内向买家展示）

  // 收货地址（shippingAddressOverride，vault flow 允许买家在 PayPal 内确认/添加地址）
  var SHIPPING_FIRST_NAME = "Jane";
  var SHIPPING_LAST_NAME = "Smith";
  var SHIPPING_STREET_ADDRESS = "456 Market St";
  var SHIPPING_EXTENDED_ADDRESS = "Apt 12";
  var SHIPPING_LOCALITY = "San Francisco";
  var SHIPPING_REGION = "CA";
  var SHIPPING_POSTAL_CODE = "94105";
  var SHIPPING_COUNTRY_CODE = "US";
  var BILLING_PHONE = "3125551212";

  var paypalCheckoutInstance = null;
```

初始化链（Callback 风格，遵循官方 Vault 指南）：

```js
function init() {
  braintree.client.create({ authorization: DEMO.clientToken }, function (clientErr, clientInstance) {
    if (clientErr) { showResult("✗ Error creating client: " + clientErr.message, "error"); return; }

    braintree.paypalCheckout.create({ client: clientInstance }, function (ppErr, ppInstance) {
      if (ppErr) { showResult("✗ Error creating PayPal Checkout: " + ppErr.message, "error"); return; }

      inspect("paypalCheckoutInstance", ppInstance);
      paypalCheckoutInstance = ppInstance;

      ppInstance.loadPayPalSDK({
        vault: true,       // 必填：vault flow（加载 vault 版 PayPal JS SDK v5）
        // 官方指南示例只传 vault: true —— 无 currency/intent（vault flow 无金额语义）
      }, function (loadSDKErr) {
        if (loadSDKErr) { showResult("✗ Error loading PayPal SDK: " + loadSDKErr.message, "error"); return; }
        console.log("[websdk-jsv5-paypal-vault-without-purchase] PayPal JS SDK loaded, window.paypal =", window.paypal);
        renderButtons();
      });
    });
  });
}
```

**为什么与 onetime 不同：** onetime 的 `loadPayPalSDK` 传 `{ currency, intent: 'capture', components: 'buttons,messages', ... }`；vault flow 无金额，`currency`/`intent` 均不适用，官方指南仅要求 `vault: true`。`buyer-country` 等加载级参数为可选，首版保持指南最小集（沙盒验证后如需再补充，记录于 debug-log）。

## 5. 按钮渲染（`renderButtons`）

```js
function renderButtons() {
  window.paypal.Buttons({
    style: { layout: "vertical", color: "gold", shape: "rect" },
    fundingSource: paypal.FUNDING.PAYPAL,   // 官方 vault 指南示例：只渲染 PayPal 主按钮

    createBillingAgreement: function () {
      var opts = {
        flow: "vault",                        // 必填：Vault flow
        billingAgreementDetails: {            // ⚠️ 见下方"参数名坑"：API reference 用嵌套对象
          description: BA_DESCRIPTION,        // 弹窗内向买家展示的协议描述
        },
        enableShippingAddress: true,          // 允许买家在 PayPal 内选择/添加收货地址（官方 vault 特性）
        shippingAddressEditable: false,
        shippingAddressOverride: {
          recipientName: SHIPPING_FIRST_NAME + " " + SHIPPING_LAST_NAME,
          line1: SHIPPING_STREET_ADDRESS,
          line2: SHIPPING_EXTENDED_ADDRESS,
          city: SHIPPING_LOCALITY,
          state: SHIPPING_REGION,
          postalCode: SHIPPING_POSTAL_CODE,
          countryCode: SHIPPING_COUNTRY_CODE,
          phone: BILLING_PHONE,
        },
      };
      console.log("[websdk-jsv5-paypal-vault-without-purchase] createPayment opts:", opts);
      return paypalCheckoutInstance.createPayment(opts);
    },

    onApprove: function (data) {
      console.log("[websdk-jsv5-paypal-vault-without-purchase] onApprove data:", data);
      paypalCheckoutInstance.tokenizePayment(data, function (tokenizeErr, payload) {
        if (tokenizeErr) {
          showResult("✗ Tokenize failed: " + tokenizeErr.message, "error");
          return;
        }
        inspect("tokenizePayload", payload);
        submitVault(payload);
      });
    },

    onCancel: function (data) {
      console.log("[websdk-jsv5-paypal-vault-without-purchase] PayPal vault cancelled", JSON.stringify(data, 0, 2));
      showResult("PayPal vault cancelled");
    },

    onError: function (err) {
      console.error("[websdk-jsv5-paypal-vault-without-purchase] PayPal error", err);
      showResult("✗ PayPal error: " + (err.message || JSON.stringify(err)), "error");
    },
  }).render("#paypal-button-container").then(function () {
    console.log("[websdk-jsv5-paypal-vault-without-purchase] PayPal buttons rendered");
  });
}
```

**⚠️ 参数名坑（brainstorm 2026-09-04 记录，req 3.5 限制 5）：**
官方指南示例在 `createPayment` 里直接写 `billingAgreementDescription: '...'`，但 braintree-web 3.144 API reference（`braintree-web-PayPalCheckout.md`）的 createPayment options 为嵌套对象 **`billingAgreementDetails: { description }`**。本 demo 以 API reference 为准（实现后探针打印 createPayment opts 核对；若报未知参数错误再切换为指南写法，并把结论记入 debug-log）。

**为什么 vault 只渲染 PayPal 主按钮：** 官方明确 Vault flow **不支持 Pay Later**；指南示例显式传 `fundingSource: paypal.FUNDING.PAYPAL`（与 onetime「不传 fundingSource 自动渲染多来源」相反）。Venmo 不参与 vault 授权流程。

**createBillingAgreement 语义：** 由 PayPal JS SDK 调用（等价于 onetime 的 createOrder 时机，每次点击触发），返回 Braintree `createPayment` 的 Promise；PayPal SDK 据此在弹窗内展示 Billing Agreement 同意页，而非订单付款页。

## 6. 控件事件绑定（`wireControls`）

| 元素 | 事件 | 行为 |
|------|------|------|
| `#demo-customer-id-suffix` | change | 仅 `console.log` 当前 customerId（无 reload —— 值在提交时读取即可，无需重建任何组件） |
| `#reset-btn` | click | `clearResponseData()` + 清空 result + 隐藏自身 |

**与 onetime 的差异：** 无币种切换（没有 reload 需求）；customerId 在 `submitVault` 时才从 DOM 读取（对应 dropin vault 系列的 `getCustomerId()`）。

```js
function getCustomerId() {
  var suffix = document.getElementById("demo-customer-id-suffix").value.trim();
  return CUSTOMER_ID_PREFIX + suffix;
}
```

## 7. Vault 主流程（`submitVault`）

```js
function submitVault(payload) {
  var body = {
    nonce:        payload.nonce,
    customerId:   getCustomerId(),
    paymentType:  payload.type,                                // 恒为 PayPalAccount
    payerEmail:   payload.details && payload.details.email     || undefined,
    payerPhone:   payload.details && payload.details.phone     || undefined,
    payerCountry: payload.details && payload.details.countryCode || undefined,
  };
  console.log("[websdk-jsv5-paypal-vault-without-purchase] POST body:", body);

  fetch(DEMO.urls.vault, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
    .then(function (r) { return r.json(); })
    .then(function (data) {
      inspect("vaultResponse", data.paymentMethod || data);
      if (data.error) {
        showResult("✗ " + data.error, "error");
        clearResponseData();
      } else {
        showResult(
          "✓ Vaulted · " + data.paymentType + " · token: " + data.token +
          " · customer: " + data.customerId,
          "success",
        );
        showResponseData(data.paymentMethod || data);
        document.getElementById("reset-btn").style.display = "block";
      }
    })
    .catch(function (e) {
      showResult("✗ Network error: " + e.message, "error");
    });
}
```

成功判断：服务端 `paymentMethod.create` 的 `result.success`。响应 JSON 含 `token`（Vault 中的 payment method token）、`customerId`、`paymentType`、完整 `paymentMethod` 对象（含 PayPal details：email、payerId、billingAgreement 相关信息等——沙盒实测为准）。

## 8. 辅助函数

- `showResult(msg, type)`：`#result` 设置文本 + className（`result-msg success|error|info`）
- `showResponseData(data)` / `clearResponseData()`：`#response-data` pre 展示 / 隐藏
- `inspect(label, obj)`：探针（见下）

## 8a. Inspect/Probe 探针（本 demo 专属）

```js
function inspect(label, obj) {
  try {
    console.group("[websdk-jsv5-paypal-vault-without-purchase-PROBE] " + label);
    console.log("value:", obj);
    console.dir(obj);
    if (obj && typeof obj === "object") {
      console.log("own keys     :", Object.keys(obj));
      console.log("own props    :", Object.getOwnPropertyNames(obj));
      var proto = Object.getPrototypeOf(obj);
      console.log("proto        :", proto);
      if (proto)
        console.log("proto methods:", Object.getOwnPropertyNames(proto));
    }
  } finally {
    console.groupEnd();
  }
}
```

### 探针清单

| 时机 | 对象 | 关注点 |
|------|------|--------|
| paypalCheckout 创建后 | paypalCheckoutInstance | 方法集（createPayment/tokenizePayment/loadPayPalSDK/...） |
| loadPayPalSDK 成功后 | window.paypal | SDK 版本、Buttons 可用性、FUNDING.PAYPAL |
| createBillingAgreement 调用时 | createPayment opts | flow / billingAgreementDetails（参数名坑核对）/ enableShippingAddress |
| onApprove | data | billingToken / paymentToken 等字段（vault 与 checkout 的 data 差异） |
| tokenizePayment 成功后 | tokenizePayload | nonce、details（email/phone/countryCode）、type |
| 服务端响应 | vaultResponse | paymentMethod.token、customerId、paypal 字段、customer.email 是否被买家覆盖 |

### 各探针样本输出（正常路径，预期）

```
[websdk-jsv5-paypal-vault-without-purchase-PROBE] paypalCheckoutInstance
  own keys: ["_client", "_createOptions", "_isDestroyed", ...]
  proto methods: ["createPayment", "getClientId", "loadPayPalSDK", "teardown", "tokenizePayment", "updatePayment", ...]

[websdk-jsv5-paypal-vault-without-purchase-PROBE] tokenizePayload
  type: "PayPalAccount"
  nonce: "paypal_payer_xxxx"
  details: { email: "buyer@example.com", payerId: "PAYER-XXXX", ... }

[websdk-jsv5-paypal-vault-without-purchase-PROBE] vaultResponse (paymentMethod)
  token: "pm-xxxx"
  imageUrl: "..."
  email: "buyer@example.com"            // PayPalAccount.paypal.email（字段名沙盒实测为准）
```

## 9. PayPalCheckout 组件方法与参数速查（vault flow 版）

| 方法 | 用途 | 本 demo 使用 |
|------|------|-------------|
| `create({ client })` | 创建组件 | ✅ |
| `loadPayPalSDK({ vault: true })` | 加载 vault 版 PayPal JS SDK | ✅（仅 vault: true） |
| `createPayment({ flow: 'vault', billingAgreementDetails, ... })` | 创建 billing agreement 授权（返回 paymentToken） | ✅（createBillingAgreement 内） |
| `tokenizePayment(data, cb)` | 授权后拿 nonce（vault flow 自动 vault，`vault` 默认 true） | ✅（onApprove 内） |
| `updatePayment(...)` | 更新金额/明细 | ❌（无金额） |
| `getClientId(cb)` | 取 client-id | ❌ |
| `teardown(cb)` | 销毁 | ❌ |

关键约束（参考文档已验证）：

- `flow: 'vault'`（必填）→ Vault flow；**无 amount / currency / intent**
- `loadPayPalSDK({ vault: true })` 与 `flow: 'vault'` 必须配对
- `createPayment` 中 `requestBillingAgreement` 对 `flow: 'vault'` 无效（那是 checkout flow 的参数）
- 不用 `purchase_units` / `referenceId`（非 Braintree 原生写法）
- `tokenizePayment` 返回的 nonce 已代表一次 vault 授权；服务端用它做 `PaymentMethod.create`（见 BE 设计）

## 10. 沙盒测试方法

1. **完整 vault**：打开页面 → 点 PayPal 金色按钮 → 弹窗登录 **PayPal 沙盒买家账号** → 出现 Billing Agreement 同意页 → 同意并继续 → 回跳 → 页面显示 ✓ Vaulted + token + customer
2. **取消**：弹窗内取消 → 回跳 → 页面显示「PayPal vault cancelled」（非错误）
3. **同客户追加**：不改 Customer ID 再 vault 一次 → 同一 customer 下出现第二个 PayPal 支付方式（演示一个客户多个账号）
4. **新客户**：改后缀（如 00003）→ vault → 服务端自动创建新 customer 并挂载
5. **探针观察**：console 中核对 `createPayment opts.billingAgreementDetails`（参数名坑）、tokenizePayload.nonce、响应 paymentMethod 字段

测试账号来源：Braintree 沙盒关联的 PayPal 沙盒账户（与 dropin-ui PayPal 流程共用）。

## 11. 已知限制

| # | 限制 | 说明 |
|---|------|------|
| 1 | Vault flow 不支持 Pay Later | 官方明确；需要 Pay Later 走 Checkout with Vault（`flow: 'checkout'` + `requestBillingAgreement`） |
| 2 | vault 弹窗不显示金额/币种 | 官方 currency presentment N/A；本 demo 页面也无金额（用户要求），天然一致 |
| 3 | 只渲染 PayPal 主按钮 | `fundingSource: PAYPAL`；Venmo / Pay Later 不参与 vault 授权 |
| 4 | 不采集 deviceData | 官方要求仅在「从 Vault 记录发起非定期交易」时采集；本 demo 纯存储，留给后续扣款类 demo |
| 5 | 返回客户 "Change payment method" 体验不做 | 需要 One-time flow + client token 带 customerId + `autoSetDataUserIdToken`，超出首版范围 |
| 6 | 同一 customer 重复 vault 会追加多个支付方式 | 与 dropin vault 系列一致（预期行为，测试方法 3 利用之） |

## 12. 成功标准（前端）

- [ ] 页面无金额/币种控件；页面加载后 PayPal 按钮自动渲染（仅 PayPal 主按钮）
- [ ] 点按钮 → 弹窗出现 Billing Agreement 同意页（含协议描述 BA_DESCRIPTION）→ 同意 → 自动 tokenize → 自动 POST → 展示 ✓ Vaulted 结果
- [ ] 取消 → 显示取消提示；错误 → 显示 ✗ 提示
- [ ] Customer ID 输入交互与 dropin vault 系列一致（固定前缀 + 可编辑后缀）
- [ ] Vault 成功 → 显示 New Vault；点击后复位
- [ ] 探针全部存在且输出关键对象（含 billingAgreementDetails 参数名核对）
