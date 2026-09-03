# 前端设计 — Braintree Web SDK + PayPal JS v5 一次性支付

> 日期：2026-08-25 · 文件：`src/views/braintree/server-sdk/websdk-jsv5-paypal-onetime.ejs` + `src/public/js/braintree/server-sdk/websdk-jsv5-paypal-onetime.js`
> 参考：`apps/demo-hub/docs/design/braintree/2026-06-11-design-fe-braintree-dropin-ui.md`（模板）

## 1. UI 结构

```
sandbox-page
└── sandbox-card
    ├── amount-row                          ← 复用 dropin-ui 样式类
    │   ├── currency-group
    │   │   └── label "Currency" + select#demo-currency (USD / EUR)
    │   └── amount-group
    │       └── label "Amount" + input#demo-amount (inputmode=decimal)
    ├── ⚡ Sandbox Mode badge
    ├── 集成说明段（静态文案：v3 组件 + PayPal JS v5 一次性支付流程简述）
    ├── #paypal-button-container            ← paypal.Buttons 自动渲染区
    ├── button#reset-btn "New Payment"      ← 默认隐藏，支付成功后显示
    ├── div#result.result-msg               ← 状态区（role=alert, aria-live=polite）
    ├── pre#response-data                   ← 结果 JSON（默认隐藏）
    └── div.test-hint
        └── "PayPal 沙盒测试：点击按钮 → 用 PayPal 沙盒买家账号登录授权 → 返回后查看结果"
```

页面头（`sandbox-header`）：

```
badge: Braintree · server-sdk · PayPal One-Time
h1:    PayPal One-Time (BT SDK Load)          ← <%= title %> = Supabase display_name（2026-09-03 用户 UPDATE 定名）
p:     One-time checkout with Braintree PayPalCheckout component + PayPal JS SDK v5
```

**与 dropin-ui 的差异点：**

| 元素 | dropin-ui | 本 demo | 原因 |
|------|-----------|---------|------|
| 3DS toggle | ✅ | ❌ | PayPal 无 3DS |
| Pay Now 按钮 | ✅（手动触发 requestPaymentMethod） | ❌ | 按钮即 PayPal 按钮本身（PayPal SDK 自渲染） |
| New Payment | 隐藏→显示 | 隐藏→显示 | 同 dropin-ui：支付成功后复位 |
| 测试卡提示 | ✅（4111.../3DS 卡） | ❌ | 无卡流程；改为 PayPal 沙盒账号提示 |
| 币种/金额控件 | ✅ | ✅ | 完全复用样式与交互 |

## 2. `window.DEMO` 注入（EJS）

```html
<script>
  window.DEMO = {
    clientToken: '<%- clientToken %>',
    amount: '<%= defaultAmount %>',
    currency: '<%= currency %>',
    urls: {
      transaction: '/braintree/server-sdk/api/websdk-jsv5-paypal-onetime/transaction',
    },
  }
</script>
```

## 3. 脚本加载顺序（EJS 底部）

```html
<script src="https://js.braintreegateway.com/web/3.144.0/js/client.min.js"></script>
<script src="https://js.braintreegateway.com/web/3.144.0/js/paypal-checkout.min.js"></script>
<script src="/js/braintree/server-sdk/websdk-jsv5-paypal-onetime.js"></script>
```

- **方式一**（官方推荐）：不手动引 PayPal SDK，`loadPayPalSDK()` 动态加载（PayPal JS v5，client-id 自动取 Braintree 环境对应商家 ID）
- 顺序：Braintree client → paypal-checkout 组件 → 本地业务 JS

## 4. 组件初始化（`websdk-jsv5-paypal-onetime.js`）

IIFE + `"use strict"`，顶部常量块：

```js
(function () {
  "use strict";

  console.log("[websdk-jsv5-paypal-onetime] websdk-jsv5-paypal-onetime.js loaded");

  // ── 常量（浏览器端无法 require bt-constants，单独声明；与服务端各维护一份）──
  var PAYPAL_DISPLAY_NAME = "Cross Wen BT Store";   // 与 dropin-ui 一致
  var PP_ITEM_NAME = "Demo Product";
  var PP_ITEM_KIND = "debit";
  var PP_ITEM_QUANTITY = "1";
  var PP_ITEM_DESCRIPTION = "Braintree PayPal One-Time Demo Purchase";
  var PP_ITEM_PRODUCT_CODE = "BT-DEMO-001";
  var PP_ITEM_URL = "https://cwen5.com";

  // 收货地址（shippingAddressOverride）
  var SHIPPING_FIRST_NAME = "Jane";
  var SHIPPING_LAST_NAME = "Smith";
  var SHIPPING_STREET_ADDRESS = "456 Market St";
  var SHIPPING_EXTENDED_ADDRESS = "Apt 12";
  var SHIPPING_LOCALITY = "San Francisco";
  var SHIPPING_REGION = "CA";
  var SHIPPING_POSTAL_CODE = "94105";
  var SHIPPING_COUNTRY_CODE = "US";
  var BILLING_PHONE = "3125551212";

  var currentAmount = DEMO.amount;
  var currentCurrency = DEMO.currency;
  var paypalCheckoutInstance = null;
```

初始化链（Callback 风格，遵循官方文档）：

```js
function init() {
  braintree.client.create({ authorization: DEMO.clientToken }, function (clientErr, clientInstance) {
    if (clientErr) { showResult("✗ Error creating client: " + clientErr.message, "error"); return; }

    braintree.paypalCheckout.create({ client: clientInstance }, function (ppErr, ppInstance) {
      if (ppErr) { showResult("✗ Error creating PayPal Checkout: " + ppErr.message, "error"); return; }

      inspect("paypalCheckoutInstance", ppInstance);
      paypalCheckoutInstance = ppInstance;

      ppInstance.loadPayPalSDK({
        currency: currentCurrency,   // 必须与 createPayment 一致
        intent: "capture",           // 必须与 createPayment 一致
        components: "buttons,messages",  // 加载 buttons + messages 组件
        "buyer-country": "US",       // 限定买家国家
        commit: true,                // 按钮文案 "Pay Now"
        "disable-funding": "bancontact,blik,eps,giropay,ideal,mercadopago,mybank,p24,sepa,sofort",  // 禁用本地 APM
        "enable-funding": "paylater,venmo",  // 显式启用 Pay Later / Venmo
      }, function (loadSDKErr) {
        if (loadSDKErr) { showResult("✗ Error loading PayPal SDK: " + loadSDKErr.message, "error"); return; }
        console.log("[websdk-jsv5-paypal-onetime] PayPal JS SDK loaded, window.paypal =", window.paypal);
        renderButtons();
      });
    });
  });
}
```

**loadPayPalSDK 附加参数说明**（对齐 PayPal JS SDK 加载行为，2026-08-27 补充）：

| 参数 | 值 | 作用 |
|------|-----|------|
| `components` | `"buttons,messages"` | 加载 buttons + messages 组件（messages 为 Pay Later 消息组件） |
| `buyer-country` | `"US"` | 限定买家国家，影响可用支付方式与法规展示 |
| `commit` | `true` | 按钮直接显示 "Pay Now"（与 createPayment 的 `userAction: "COMMIT"` 语义一致） |
| `disable-funding` | `"bancontact,blik,eps,giropay,ideal,mercadopago,mybank,p24,sepa,sofort"` | 禁用欧陆本地 APM，避免按钮区出现非目标支付方式 |
| `enable-funding` | `"paylater,venmo"` | 显式启用 Pay Later / Venmo（与「不传 fundingSource 自动渲染」配合，确保这两个可用时出现） |

> 注意：`currency` / `intent` 仍是唯一必须与 `createPayment` 保持一致的参数；其余为 SDK 加载级配置。

## 5. 按钮渲染（`renderButtons`）

```js
function renderButtons() {
  window.paypal.Buttons({
    style: { layout: "vertical", color: "gold", shape: "rect" },  // 不设 label（多按钮共存时被忽略）

    createOrder: function () {
      // 每次点击时从 DOM 读取当前金额 → 金额变更无需重建按钮
      currentAmount = document.getElementById("demo-amount").value || currentAmount;

      var opts = {
        flow: "checkout",          // 必填：一次性支付
        amount: currentAmount,     // 必填
        currency: currentCurrency, // 必填：与 loadPayPalSDK 一致
        intent: "capture",         // 与 loadPayPalSDK 一致
        userAction: "COMMIT",      // 按钮文案 "Pay Now"
        displayName: PAYPAL_DISPLAY_NAME,
        enableShippingAddress: true,
        shippingAddressEditable: false,
        shippingAddressOverride: {
          line1: SHIPPING_STREET_ADDRESS,
          line2: SHIPPING_EXTENDED_ADDRESS,
          city: SHIPPING_LOCALITY,
          state: SHIPPING_REGION,
          postalCode: SHIPPING_POSTAL_CODE,
          countryCode: SHIPPING_COUNTRY_CODE,
          recipientName: SHIPPING_FIRST_NAME + " " + SHIPPING_LAST_NAME,
          phone: BILLING_PHONE,
        },
        lineItems: [{
          name: PP_ITEM_NAME,
          kind: PP_ITEM_KIND,
          quantity: PP_ITEM_QUANTITY,
          unitAmount: currentAmount,
          description: PP_ITEM_DESCRIPTION,
          productCode: PP_ITEM_PRODUCT_CODE,
          url: PP_ITEM_URL,
        }],
        amountBreakdown: { itemTotal: currentAmount },
      };
      console.log("[websdk-jsv5-paypal-onetime] createPayment opts:", opts);
      return paypalCheckoutInstance.createPayment(opts);
    },

    onApprove: function (data) {
      console.log("[websdk-jsv5-paypal-onetime] onApprove data:", data);
      paypalCheckoutInstance.tokenizePayment(data, function (tokenizeErr, payload) {
        if (tokenizeErr) {
          showResult("✗ Tokenize failed: " + tokenizeErr.message, "error");
          return;
        }
        inspect("tokenizePayload", payload);
        submitTransaction(payload);
      });
    },

    onCancel: function (data) {
      console.log("[websdk-jsv5-paypal-onetime] PayPal payment cancelled", JSON.stringify(data, 0, 2));
      showResult("PayPal payment cancelled");
    },

    onError: function (err) {
      console.error("[websdk-jsv5-paypal-onetime] PayPal error", err);
      showResult("✗ PayPal error: " + (err.message || JSON.stringify(err)), "error");
    },
  }).render("#paypal-button-container").then(function () {
    console.log("[websdk-jsv5-paypal-onetime] PayPal buttons rendered");
  });
}
```

**为什么金额变更不需要重建组件**：`createOrder` 是每次点击按钮时由 PayPal SDK 调用的回调，返回 Promise 给 PayPal 创建 order；因此点击时从 DOM 读金额即可。与 dropin-ui（Drop-in 实例持有金额配置，需 `updateConfiguration` 或 teardown）形成对比 —— v3 组件路径天然简化。

**不传 fundingSource**：`paypal.Buttons()` 无 fundingSource 参数时，PayPal SDK 自动渲染所有可用来源（paypal + venmo + paylater 视资格而定）。配合 `loadPayPalSDK` 的 `enable-funding: "paylater,venmo"`，Venmo / Pay Later 在买家资格满足时显式启用；`disable-funding` 则排除欧陆本地 APM（bancontact 等）。

## 6. 控件事件绑定（`wireControls`）

| 元素 | 事件 | 行为 |
|------|------|------|
| `#demo-currency` | change | `window.location.href = "?currency=" + newCurrency + "&amount=" + (amountInput.value \|\| currentAmount)`（reload，同 dropin-ui） |
| `#demo-amount` | change | 仅 `currentAmount = this.value`（无其他动作，createOrder 时读取） |
| `#reset-btn` | click | `clearResponseData()` + 清空 result + 隐藏自身 |

**为什么币种切换要 reload**：`loadPayPalSDK({ currency })` 在初始化时固定；且不同币种对应不同 merchantAccountId 需要新 clientToken。金额则无需 reload（createOrder 动态读取）。

## 7. 支付主流程（`submitTransaction`）

```js
function submitTransaction(payload) {
  var body = {
    nonce:       payload.nonce,
    paymentType: payload.type,                              // 恒为 PayPalAccount
    amount:      currentAmount,
    currency:    currentCurrency,
    payerEmail:  payload.details && payload.details.email   || undefined,
    payerPhone:  payload.details && payload.details.phone   || undefined,
    payerCountry: payload.details && payload.details.countryCode || undefined,
  };
  console.log("[websdk-jsv5-paypal-onetime] POST body:", body);

  fetch(DEMO.urls.transaction, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
    .then(function (r) { return r.json(); })
    .then(function (data) {
      inspect("transaction", data.transaction || data);
      if (data.error) {
        showResult("✗ " + data.error, "error");
        clearResponseData();
      } else {
        showResult("✓ " + data.status + " · TX: " + data.transactionId + " · PayPalAccount", "success");
        showResponseData(data.transaction || data);
        document.getElementById("reset-btn").style.display = "block";
      }
    })
    .catch(function (e) {
      showResult("✗ Network error: " + e.message, "error");
    });
}
```

成功判断：服务端 `result.success`（Braintree transaction.sale 网关结果）。响应 JSON 含 `status`（如 `settled` / `settling` / `authorized`）、`transactionId`、完整 `transaction` 对象。**PayPal 一次性支付在沙盒下通常直接 settled/settling**；若出现非成功状态，前端按错误展示。

## 8. 辅助函数

- `showResult(msg, type)`：`#result` 设置文本 + className（`result-msg success|error|info`）
- `showResponseData(data)` / `clearResponseData()`：`#response-data` pre 展示 / 隐藏
- `inspect(label, obj)`：探针（见下）

## 8a. Inspect/Probe 探针（本 demo 专属）

```js
function inspect(label, obj) {
  try {
    console.group("[websdk-jsv5-paypal-onetime-PROBE] " + label);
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
| loadPayPalSDK 成功后 | window.paypal | SDK 版本、Buttons 可用性 |
| createOrder 调用时 | createPayment opts | flow/amount/currency/intent 一致性 |
| onApprove | data | orderID/payerID |
| tokenizePayment 成功后 | tokenizePayload | nonce、details（email/phone/countryCode/payerId）、type |
| 服务端响应 | transaction | status、paypal 字段、customer.email 是否被买家覆盖 |

### 各探针样本输出（正常路径，预期）

```
[websdk-jsv5-paypal-onetime-PROBE] paypalCheckoutInstance
  own keys: ["_client", "_createOptions", "_isDestroyed", ...]
  proto methods: ["createPayment", "getClientId", "loadPayPalSDK", "teardown", "tokenizePayment", "updatePayment", ...]

[websdk-jsv5-paypal-onetime-PROBE] tokenizePayload
  type: "PayPalAccount"
  nonce: "paypal_payer_xxxx"
  details: { email: "buyer@example.com", payerId: "PAYER-XXXX", firstName: "..." }

[websdk-jsv5-paypal-onetime-PROBE] transaction
  status: "settled"
  id: "tx-xxxx"
  paymentInstrumentType: "paypal_account"
  paypal: { paymentId: "...", payerId: "...", paymentStatus: "SALE_COMPLETED", ... }
  customer: { email: "buyer@example.com", ... }
```

## 9. PayPalCheckout 组件方法与参数速查

| 方法 | 用途 | 本 demo 使用 |
|------|------|-------------|
| `create({ client })` | 创建组件 | ✅ |
| `loadPayPalSDK({ currency, intent, vault, ... })` | 加载 PayPal JS SDK | ✅（currency + intent + components/buyer-country/commit/disable-funding/enable-funding） |
| `createPayment({ flow, amount, currency, intent, ... })` | 创建支付（返回 paymentId） | ✅（createOrder 内） |
| `tokenizePayment(data, cb)` | 授权后拿 nonce | ✅（onApprove 内） |
| `updatePayment(...)` | 更新金额/明细 | ❌（金额动态读取，无需） |
| `getClientId(cb)` | 取 client-id | ❌ |
| `teardown(cb)` | 销毁 | ❌（无需重建） |

关键约束（参考文档已验证）：

- `flow: 'checkout'`（必填）→ 一次性支付，不 vault
- `amount` / `currency`（必填）；`currency`、`intent` 在 loadPayPalSDK 与 createPayment 两处必须一致
- `intent: 'capture'` → 授权 + 立即捕获（沙盒结算）
- `userAction: 'COMMIT'` → "Pay Now"；默认 CONTINUE → "Continue"
- 不使用 `purchase_units` / `referenceId`（那是非 Braintree 原生写法，本集成用 createPayment 封装）

## 10. 沙盒测试方法

1. **完整支付**：打开页面 → 点 PayPal 金色按钮 → 弹窗登录 **PayPal 沙盒买家账号** → 同意付款 → 回跳 → 页面显示 ✓ + transactionId + status
2. **取消**：弹窗内点击取消 → 回跳 → 页面显示「PayPal payment cancelled」（非错误）
3. **金额变更**：修改金额 → 再次支付 → response-data 中 transaction.amount 与 lineItems.unitAmount 为新金额
4. **币种切换**：USD → EUR → 页面 reload → 按钮重新渲染 → 支付 → merchantAccountId 走 EUR
5. **自动渲染检查**：沙盒下观察按钮区（通常 PayPal 主按钮；Venmo 是否出现取决于商家 PayPal 账户配置）

测试账号来源：Braintree 沙盒关联的 PayPal 沙盒账户（与 dropin-ui PayPal 流程共用）。

## 11. 已知限制

| # | 限制 | 说明 |
|---|------|------|
| 1 | 一次性支付不能 vault | 官方语义：flow: 'checkout' 不保存 PayPal 账号 |
| 2 | 无 3DS | PayPal 无 3DS 流程 |
| 3 | Contact Module 仅美国 | shippingAddressOverride 只用基础地址字段，不用联系方式增强 |
| 4 | Venmo/PayLater 渲染不确定 | 由 PayPal 账户配置与买家资格决定，非 demo 可控 |
| 5 | 不采集 deviceData | 与 dropin-ui 的 dataCollector 不同，本 demo 精简 |

## 12. 成功标准（前端）

- [ ] 页面加载后 PayPal 按钮自动渲染（不传 fundingSource）
- [ ] 点按钮 → 弹窗流程正常（文案 Pay Now，显示商户名 displayName）
- [ ] 授权回跳 → 自动 tokenize → 自动 POST → 展示 ✓ 结果
- [ ] 取消 → 显示取消提示；错误 → 显示 ✗ 提示
- [ ] 金额/币种控件交互与 dropin-ui 一致；金额变更无需重建组件
- [ ] 支付成功 → 显示 New Payment；点击后复位
- [ ] 探针全部存在且输出关键对象
