# 前端设计 — Braintree Web SDK + PayPal JS v5 Checkout with Vault（购买 + 入库）

> 日期：2026-09-11 · 文件：`src/views/braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase.ejs` + `src/public/js/braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase.js`
> 路由：`/braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase`
> 参考：`docs/design/braintree/2026-08-25-design-fe-braintree-websdk-jsv5-paypal-onetime.md`（主模板）+ `2026-09-04-design-fe-braintree-websdk-jsv5-paypal-vault-without-purchase.md`（Customer ID 控件）

## 1. UI 结构

```
sandbox-page
└── sandbox-card
    ├── amount-row                              ← 复用 onetime/dropin-ui 样式类
    │   ├── currency-group
    │   │   └── label "Currency" + select#demo-currency (USD / EUR)
    │   └── amount-group
    │       └── label "Amount" + input#demo-amount (inputmode=decimal)
    ├── customer-id-group                       ← 复用 vault-without-purchase 样式类
    │   └── label "Customer ID (new or existing)"
    │       └── .customer-id-input-wrapper
    │           ├── span.customer-id-prefix "demo-cust-"
    │           └── input#demo-customer-id-suffix
    ├── ⚡ Sandbox Mode badge
    ├── 集成说明段（静态文案：Checkout with Vault 双语义简述）
    ├── #paypal-button-container                ← paypal.Buttons 自动渲染区
    ├── button#reset-btn "New Payment"          ← 默认隐藏，支付成功后显示
    ├── div#result.result-msg                   ← 状态区（role=alert, aria-live=polite）
    ├── pre#response-data                       ← 结果 JSON（默认隐藏）
    └── div.test-hint
        └── "PayPal 沙盒测试：点击按钮 → 用沙盒买家账号登录并同意 Billing Agreement → 返回后查看结果"
```

页面头（`sandbox-header`）：

```
badge: Braintree · server-sdk · PayPal Vault (With Purchase)
h1:    <%= title %>          ← Supabase display_name = "PayPal Vault (With Purchase)"
p:     One-time checkout that also stores the PayPal account in the Vault (Checkout with Vault)
```

**与两个兄弟 demo 的差异点：**

| 元素 | onetime | vault-without-purchase | **本 demo** |
|------|---------|------------------------|-------------|
| 金额 / 币种控件 | ✅ | ❌ | ✅ |
| Customer ID 控件 | ❌ | ✅ | ✅ |
| 3DS toggle | ❌ | ❌ | ❌ |
| 集成说明文案 | 一次性支付 | 纯 vault（强调不扣款） | **双语义**（强调一次流程做两件事） |
| 重置按钮文案 | `New Payment` | `New Vault` | `New Payment`（本 demo 有扣款） |
| 测试提示 | PayPal 沙盒账号 | 沙盒账号 + 同意 Billing Agreement | 沙盒账号 + 同意 Billing Agreement |
| `result-msg.info` 局部样式 | 无（取消走默认） | ✅ 有 | ✅ 有（取消走 info） |

## 2. `window.DEMO` 注入（EJS）

```html
<script>
  window.DEMO = {
    clientToken: '<%- clientToken %>',
    amount: '<%= defaultAmount %>',
    currency: '<%= currency %>',
    urls: {
      transaction: '/braintree/server-sdk/api/websdk-jsv5-paypal-vault-with-purchase/transaction',
    },
  }
</script>
```

## 3. 脚本加载顺序（EJS 底部）

```html
<script src="https://js.braintreegateway.com/web/3.144.0/js/client.min.js"></script>
<script src="https://js.braintreegateway.com/web/3.144.0/js/paypal-checkout.min.js"></script>
<script src="/js/braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase.js"></script>
```

- **方式一**（官方推荐）：不手动引 PayPal SDK，由 `loadPayPalSDK()` 动态加载（client-id 自动取 Braintree 环境对应商家 ID）
- 顺序：Braintree client → paypal-checkout 组件 → 本地业务 JS
- **无** PayPal script tag / **无** `data-collector.min.js`（不采集 deviceData）

## 4. 组件初始化（`websdk-jsv5-paypal-vault-with-purchase.js`）

IIFE + `"use strict"`，顶部常量块：

```js
(function () {
  "use strict";

  console.log("[websdk-jsv5-paypal-vault-with-purchase] websdk-jsv5-paypal-vault-with-purchase.js loaded");

  // ── 常量（浏览器端无法 require bt-constants，单独声明；与服务端各维护一份，BT-1 / 规则 8）──
  var PAYPAL_DISPLAY_NAME = "Cross Wen BT Store";   // 与 onetime / dropin-ui 一致
  var PP_ITEM_NAME = "Demo Product";
  var PP_ITEM_KIND = "debit";
  var PP_ITEM_QUANTITY = "1";
  var PP_ITEM_DESCRIPTION = "Braintree PayPal Checkout with Vault Demo Purchase";
  var PP_ITEM_PRODUCT_CODE = "BT-DEMO-001";
  var PP_ITEM_URL = "https://cwen5.com";

  // Billing Agreement 描述（弹窗内向买家展示的协议描述）
  var BA_DESCRIPTION = "CWEN5 PayPal Vault Demo";   // 与 vault-without-purchase 一致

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

  // Customer ID：固定前缀 + 可编辑后缀（提交时读取，变更无需 reload）
  var CUSTOMER_ID_PREFIX = "demo-cust-";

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

      console.log("[websdk-jsv5-paypal-vault-with-purchase] paypalCheckout instance created");
      inspect("paypalCheckoutInstance", ppInstance);
      paypalCheckoutInstance = ppInstance;

      // currency / intent 必须与 createPayment 中一致（官方 checkcout-with-vault 页明确要求）
      ppInstance.loadPayPalSDK({
        currency: currentCurrency,
        intent: "capture",
        components: "buttons,messages",
        "buyer-country": "US",
        commit: true,
        "disable-funding": "bancontact,blik,eps,giropay,ideal,mercadopago,mybank,p24,sepa,sofort",
        "disable-funding": "venmo,paylater,card,bancontact,blik,eps,giropay,ideal,mercadopago,mybank,p24,sepa,sofort",
      }, function (loadSDKErr) {
        if (loadSDKErr) { showResult("✗ Error loading PayPal SDK: " + loadSDKErr.message, "error"); return; }
        console.log("[websdk-jsv5-paypal-vault-with-purchase] PayPal JS SDK loaded, window.paypal =", window.paypal);
        // 探针 R5：确认 loadPayPalSDK 后 SDK 版本 —— 判断是否需要额外 vault:true
        console.log("[websdk-jsv5-paypal-vault-with-purchase] window.paypal.version:", window.paypal && window.paypal.version);
        renderButtons();
      });
    });
  });
}
```

**loadPayPalSDK 参数说明**（逐字对齐 onetime，**无 `vault: true`**）：

| 参数 | 值 | 作用 |
|------|-----|------|
| `currency` | `DEMO.currency` | **必须**与 `createPayment` 一致（官方要求） |
| `intent` | `"capture"` | **必须**与 `createPayment` 一致 |
| `components` | `"buttons,messages"` | 加载 buttons + messages 组件 |
| `buyer-country` | `"US"` | 限定买家国家 |
| `commit` | `true` | 按钮文案 "Pay Now" |
| `disable-funding` | `"venmo,paylater,card,bancontact,blik,eps,giropay,ideal,mercadopago,mybank,p24,sepa,sofort"` | 排除 Venmo / Pay Later / 卡 + 欧陆本地 APM，只留 PayPal 钱包 |
| ~~`enable-funding`~~ | **不传** | 与 `disable-funding` 互斥：同一资金源不能同时出现在两处（PayPal SDK 会报错），故整体去掉 |

> **R5 说明**：`loadPayPalSDK` 的 `vault: true` 按 API reference 只对 `flow: 'vault'` 生效（"Must be `true` when using `flow: vault` in `createPayment`"）。本 demo 用 `flow: 'checkout'` + `requestBillingAgreement`，理论上不需要。此结论**待实测确认**（R5），探针已埋。

## 5. 按钮渲染（`renderButtons`）

```js
function renderButtons() {
  window.paypal.Buttons({
    style: { layout: "vertical", color: "gold", shape: "rect" },  // 不设 label（多按钮共存时被忽略）
    // 不传 fundingSource：由 SDK 按 disable-funding 过滤后渲染（同 onetime 的写法，
    // 但本 demo 已在 loadPayPalSDK 关掉 venmo/paylater/card，实际只剩 PayPal 钱包）

    createOrder: function () {
      // 每次点击时从 DOM 读取当前金额 → 金额变更无需重建按钮
      currentAmount = document.getElementById("demo-amount").value || currentAmount;

      var opts = {
        flow: "checkout",               // 必填；❌ 不是 'vault'（那是不扣款的纯签约）
        requestBillingAgreement: true,  // ★ Checkout with Vault 的唯一开关
        billingAgreementDetails: {      // ★ 弹窗内向买家展示的协议描述
          description: BA_DESCRIPTION,
        },
        amount: currentAmount,          // 必填
        currency: currentCurrency,      // 必填：与 loadPayPalSDK 一致
        intent: "capture",              // 与 loadPayPalSDK 一致
        userAction: "COMMIT",           // 按钮文案 "Pay Now"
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
      console.log("[websdk-jsv5-paypal-vault-with-purchase] createPayment opts:", opts);
      return paypalCheckoutInstance.createPayment(opts);
    },

    onApprove: function (data) {
      console.log("[websdk-jsv5-paypal-vault-with-purchase] onApprove data:", data);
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
      console.log("[websdk-jsv5-paypal-vault-with-purchase] PayPal payment cancelled", JSON.stringify(data, 0, 2));
      showResult("PayPal payment cancelled", "info");
    },

    onError: function (err) {
      console.error("[websdk-jsv5-paypal-vault-with-purchase] PayPal error", err);
      showResult("✗ PayPal error: " + (err.message || JSON.stringify(err)), "error");
    },
  }).render("#paypal-button-container").then(function () {
    console.log("[websdk-jsv5-paypal-vault-with-purchase] PayPal buttons rendered");
  });
}
```

**为什么金额变更不需要重建组件**：`createOrder` 是每次点击按钮时由 PayPal SDK 调用的回调；点击时从 DOM 读金额即可。与 Drop-in（实例持有金额配置，需 `updateConfiguration` 或 teardown）形成对比 —— v3 组件路径天然简化。

**为什么 `requestBillingAgreement` 放 `createPayment` 而不是 `loadPayPalSDK`**：API reference 的 createPayment options 表里 `requestBillingAgreement` 是 createPayment 级参数（"If `true` and `flow = checkout`, prompts billing agreement consent"）；`loadPayPalSDK` 的 `vault` 参数只服务于 `flow: 'vault'`。

**`billingAgreementDetails` 用嵌套写法**：API reference 的 createPayment options 表列的是 `billingAgreementDetails: { description }`（嵌套对象），而同表另有一个顶层 `billingAgreementDescription`（string，指南示例用的别名）。本 demo 用**嵌套写法**（以 API reference 为准），与 `vault-without-purchase` 的实测结论一致（该 demo 已跑通嵌套写法）。

**R2 待确认**：`requestBillingAgreement: true` 与 `billingAgreementDetails.description` 同时传的组合无人实测过；若 `createPayment` reject，探针会打印完整 error。

## 6. 控件事件绑定（`wireControls`）

| 元素 | 事件 | 行为 |
|------|------|------|
| `#demo-currency` | change | `window.location.href = "?currency=" + newCurrency + "&amount=" + (amountInput.value \|\| currentAmount)`（reload，同 onetime） |
| `#demo-amount` | change | 仅 `currentAmount = this.value`（createOrder 时读取） |
| `#demo-customer-id-suffix` | change | 仅 `console.log` 打印当前 customerId（值在 submitTransaction 时才读取，变更无需 reload） |
| `#reset-btn` | click | `clearResponseData()` + 清空 result + 隐藏自身 |

**为什么币种切换要 reload**：`loadPayPalSDK({ currency })` 在初始化时固定；且不同币种对应不同 merchantAccountId 需要新 clientToken（BT-2）。金额则无需 reload。

**为什么 Customer ID 变更不需要 reload**：本 demo 的 clientToken **不带 customerId**（vault 归属由服务端 `transaction.sale` 的 customer 参数决定，与 clientToken 无关），因此改后缀不触发任何重建。这与 `dropin-vault-return-buyer`（需要带 customerId 的 clientToken 才能回显已存方式）不同。

`getCustomerId()`：

```js
function getCustomerId() {
  var suffix = document.getElementById("demo-customer-id-suffix").value.trim();
  return CUSTOMER_ID_PREFIX + suffix;
}
```

## 7. 支付主流程（`submitTransaction`）

```js
function submitTransaction(payload) {
  var body = {
    nonce:        payload.nonce,
    paymentType:  payload.type,                              // 恒为 PayPalAccount
    amount:       currentAmount,
    currency:     currentCurrency,
    customerId:   getCustomerId(),                           // ★ vault 归属目标
    payerEmail:   payload.details && payload.details.email       || undefined,
    payerPhone:   payload.details && payload.details.phone       || undefined,
    payerCountry: payload.details && payload.details.countryCode || undefined,
  };
  console.log("[websdk-jsv5-paypal-vault-with-purchase] POST body:", body);

  fetch(DEMO.urls.transaction, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
    .then(function (r) { return r.json(); })
    .then(function (data) {
      inspect("transaction", data.transaction || data);
      // ★ R1 探针：Checkout with Vault 是否生效的判定字段
      if (data.transaction && data.transaction.paypal) {
        console.log(
          "[websdk-jsv5-paypal-vault-with-purchase] paypal.implicitlyVaultedPaymentMethodToken:",
          data.transaction.paypal.implicitlyVaultedPaymentMethodToken,
        );
      }
      if (data.error) {
        showResult("✗ " + data.error, "error");
        clearResponseData();
      } else {
        showResult(
          "✓ " + data.status + " · TX: " + data.transactionId + " · customer: " + body.customerId + " · PayPalAccount",
          "success",
        );
        showResponseData(data.transaction || data);
        document.getElementById("reset-btn").style.display = "block";
      }
    })
    .catch(function (e) {
      showResult("✗ Network error: " + e.message, "error");
    });
}
```

成功判断：服务端 `result.success`（Braintree transaction.sale 网关结果）。响应 JSON 含 `status`、`transactionId`、完整 `transaction` 对象。**PayPal 在沙盒下通常直接 settled/settling**；vault 是否生效另看 `transaction.paypal.implicitlyVaultedPaymentMethodToken`（R1）。

## 8. 辅助函数

- `showResult(msg, type)`：`#result` 设置文本 + className（`result-msg success|error|info`）
- `showResponseData(data)` / `clearResponseData()`：`#response-data` pre 展示 / 隐藏
- `inspect(label, obj)`：探针（见下）

## 8a. Inspect/Probe 探针

```js
function inspect(label, obj) {
  try {
    console.group("[websdk-jsv5-paypal-vault-with-purchase-PROBE] " + label);
    console.log("value:", obj);
    console.dir(obj);
    if (obj && typeof obj === "object") {
      console.log("own keys     :", Object.keys(obj));
      console.log("own props    :", Object.getOwnPropertyNames(obj));
      var proto = Object.getPrototypeOf(obj);
      console.log("proto        :", proto);
      if (proto) console.log("proto methods:", Object.getOwnPropertyNames(proto));
    }
  } finally {
    console.groupEnd();
  }
}
```

### 探针清单

| 时机 | 对象 | 关注点 | 对应待确认项 |
|------|------|--------|-------------|
| JS 文件加载 | — | 加载确认 | — |
| paypalCheckout 创建后 | paypalCheckoutInstance | 方法集（createPayment/tokenizePayment/loadPayPalSDK/teardown） | — |
| loadPayPalSDK 成功后 | `window.paypal` + `.version` | SDK 版本、Buttons 可用性 | **R5** |
| createOrder 调用时 | createPayment opts | flow/requestBillingAgreement/billingAgreementDetails/amount/currency 一致性 | **R2** |
| createOrder reject 时 | error | 参数组合是否被拒 | **R2** |
| onApprove | data | orderID / payerID | — |
| tokenizePayment 成功后 | tokenizePayload | nonce、details（email/phone/countryCode/payerId）、type | — |
| 服务端响应 | transaction | status、**`paypal.implicitlyVaultedPaymentMethodToken`**、customer.email 是否被买家覆盖 | **R1 / R3 / R4** |

### 各探针样本输出（正常路径，**预期** — 非实测，见 req §5）

```
[websdk-jsv5-paypal-vault-with-purchase-PROBE] paypalCheckoutInstance
  proto methods: ["createPayment", "getClientId", "loadPayPalSDK", "teardown", "tokenizePayment", "updatePayment", ...]

[websdk-jsv5-paypal-vault-with-purchase-PROBE] tokenizePayload
  type: "PayPalAccount"
  nonce: "paypal_payer_xxxx"
  details: { email: "...", payerId: "PAYER-XXXX", ... }

[websdk-jsv5-paypal-vault-with-purchase-PROBE] transaction
  status: "settled" | "settling"
  paymentInstrumentType: "paypal_account"
  paypal: {
    paymentId: "...",
    payerId: "...",
    paymentStatus: "SALE_COMPLETED",
    implicitlyVaultedPaymentMethodToken: "??"   ← R1 待实测确认
  }
```

## 9. PayPalCheckout 组件方法与参数速查

| 方法 | 用途 | 本 demo 使用 |
|------|------|-------------|
| `create({ client })` | 创建组件 | ✅ |
| `loadPayPalSDK({ currency, intent, ... })` | 加载 PayPal JS SDK | ✅（无 `vault: true`，见 R5） |
| `createPayment({ flow, requestBillingAgreement, billingAgreementDetails, amount, currency, intent, ... })` | 创建支付 | ✅（createOrder 内） |
| `tokenizePayment(data, cb)` | 授权后拿 nonce | ✅（onApprove 内） |
| `updatePayment(...)` | 更新金额/明细 | ❌（金额动态读取，无需） |
| `getClientId(cb)` | 取 client-id | ❌ |
| `teardown(cb)` | 销毁 | ❌（无需重建） |

关键约束（参考文档已验证）：

- `flow: 'checkout'` + `requestBillingAgreement: true` → **Checkout with Vault**（扣款 + 建立 Billing Agreement）
- `amount` / `currency`（必填）；`currency`、`intent` 在 `loadPayPalSDK` 与 `createPayment` 两处必须一致
- `intent: 'capture'` → 授权 + 立即捕获
- `userAction: 'COMMIT'` → "Pay Now"；默认 CONTINUE → "Continue"
- `billingAgreementDetails.vaultInitiatedCheckoutPaymentMethodToken`（该 object 的另一个字段）是「回头买家换支付方式」场景用的，本 demo 不用
- **不使用** `purchase_units` / `referenceId`（那是非 Braintree 原生写法，本集成用 createPayment 封装）

## 10. 沙盒测试方法

1. **完整支付 + 入库**：打开页面 → 点 PayPal 金色按钮 → 弹窗登录 **PayPal 沙盒买家账号** → **确认出现 Billing Agreement 授权文案** → 同意 → 回跳 → 页面显示 ✓ + transactionId + status + customerId
2. **Vault 生效核对（R1）**：控制台看 `paypal.implicitlyVaultedPaymentMethodToken` 是否有值；再登录 Braintree 沙盒后台 → Vault → Customers → 搜 `demo-cust-00003` → 确认下面挂了一个 PayPal 支付方式（R3/R4）
3. **取消**：弹窗内点击取消 → 回跳 → 页面显示「PayPal payment cancelled」（info 样式，非错误）
4. **金额变更**：修改金额 → 再次支付 → response-data 中 `transaction.amount` 与 `lineItems.unitAmount` 为新金额
5. **币种切换**：USD → EUR → 页面 reload → 按钮重新渲染 → 支付 → 走 EUR merchantAccountId
6. **老客户二次支付**：不动 Customer ID 后缀再次支付 → 不报 `"Customer ID has already been taken"`；观察 Vault 里是追加还是复用（R4）

测试账号来源：Braintree 沙盒关联的 PayPal 沙盒账户（与 onetime / dropin-vault-with-purchase 共用）。

## 11. 已知限制

| # | 限制 | 说明 |
|---|------|------|
| 1 | 无 3DS | PayPal 无 3DS 流程 |
| 2 | Venmo / Pay Later / 卡按钮 | 已在 `loadPayPalSDK` 显式 `disable-funding`（本 demo 只验证 PayPal 钱包的 Checkout with Vault） |
| 3 | 不采集 deviceData | 与 dropin-ui 的 `dataCollector` 不同，本 demo 精简 |
| 4 | 不做 returning customer | 官方 "Change payment method" 扩展需 `autoSetDataUserIdToken` + 带 customerId 的 clientToken，本 demo 不做 |
| 5 | R1–R5 待实测 | 见 req §5；文档不预填结论 |

## 12. 成功标准（前端）

- [ ] 页面加载后 PayPal 按钮自动渲染（不传 fundingSource）
- [ ] 控件区完整且交互正常：Currency / Amount / Customer ID
- [ ] 点按钮 → 弹窗出现 Billing Agreement 授权文案 → 授权回跳 → 自动 tokenize → 自动 POST → 展示 ✓ 结果
- [ ] 取消 → info 样式提示；错误 → error 样式提示
- [ ] 币种切换 reload；金额与 Customer ID 变更无需重建组件
- [ ] 支付成功 → 显示 New Payment；点击后复位
- [ ] 探针全部存在且输出关键对象（含 R1 的 `implicitlyVaultedPaymentMethodToken` 独立 log）
