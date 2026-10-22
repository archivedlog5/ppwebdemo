# 前端设计 — Braintree Web SDK + PayPal JS v5 Returning Customer Experience（回头买家）

> 日期：2026-10-20 · 文件：`src/views/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer.ejs` + `src/public/js/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer.js`
> 路由：`/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer`
> 参考：`docs/design/braintree/2026-08-25-design-fe-braintree-websdk-jsv5-paypal-onetime.md`（主模板）+ `2026-08-21-design-fe-dropin-vault-return-buyer.md`（状态/降级）+ `2026-09-04-design-fe-braintree-websdk-jsv5-paypal-vault-without-purchase.md`（Customer ID 展示样式）

## 1. UI 结构

```
sandbox-page
└── sandbox-card
    ├── amount-row                              ← 复用 onetime/dropin-ui 样式类
    │   ├── currency-group
    │   │   └── label "Currency" + select#demo-currency (USD / EUR)
    │   └── amount-group
    │       └── label "Amount" + input#demo-amount (inputmode=decimal)
    ├── returning-buyer-card                    ← 新增：returningBuyer=true 时显示
    │   ├── rb-header
    │   │   ├── span.rb-badge "Returning buyer"
    │   │   └── span.rb-status "✓ Vaulted PayPal account on file"
    │   └── rb-grid
    │       ├── rb-item: Customer ID → <code>demo-cust-00008</code>
    │       ├── rb-item: PayPal email → <code>cwenup2025@personal.com</code>
    │       └── rb-item: Payer ID → <code>DFKK3Z9G7P8D4</code>
    ├── returning-buyer-warning                 ← 新增：returningBuyer=false 时显示
    │   └── 警告文案 + 链接到 websdk-jsv5-paypal-vault-without-purchase（suffix 00008）
    ├── ⚡ Sandbox Mode badge
    ├── 集成说明段（静态文案：returning customer + Change payment method 在弹窗内）
    ├── #paypal-button-container                ← paypal.Buttons 自动渲染区
    ├── button#reset-btn "New Payment"          ← 默认隐藏，支付成功后显示
    ├── div#result.result-msg                   ← 状态区（role=alert, aria-live=polite）
    ├── pre#response-data                       ← 结果 JSON（默认隐藏）
    └── div.test-hint
        └── "用拥有 vaulted Billing Agreement 的 PayPal 沙盒买家登录；弹窗里找 Change payment method"
```

页面头（`sandbox-header`）：

```
badge: Braintree · server-sdk · PayPal Vault (Returning Buyer)
h1:    <%= title %>          ← Supabase display_name = "PayPal Vault (Returning Buyer)"
p:     Returning-customer experience — an already-vaulted buyer pays again with their saved PayPal account
```

**与 onetime 的 UI 差异点：**

| 元素 | onetime | 本 demo |
|------|---------|---------|
| 金额 / 币种控件 | ✅ | ✅（完全复用） |
| Customer ID 输入 | ❌ | ❌（固定只读，仅状态卡展示） |
| 状态卡 | ❌ | ✅（Customer ID / PayPal email / Payer ID） |
| 无 vaulted 警告 | ❌ | ✅（降级提示 + vault demo 链接） |
| 集成说明 | 一次性支付 | **Returning customer + Change payment method 在弹窗内** |
| 测试提示 | PayPal 沙盒账号 | **指定 vaulted 买家 email + Change payment method** |
| New Payment | ✅ | ✅ |
| 3DS toggle | ❌ | ❌ |

## 2. `window.DEMO` 注入（EJS）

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
```

- `returningBuyer` 必须是**布尔**，不是字符串（`autoSetDataUserIdToken` 需要布尔）
- `customerEmail` 仅用于测试提示/日志；空字符串表示无 vaulted PayPal
- `customerId` 固定 `demo-cust-00008`，状态卡与成功文案使用

## 3. 脚本加载顺序（EJS 底部）

```html
<script src="https://js.braintreegateway.com/web/3.144.0/js/client.min.js"></script>
<script src="https://js.braintreegateway.com/web/3.144.0/js/paypal-checkout.min.js"></script>
<script src="/js/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer.js"></script>
```

- **方式一**（官方推荐）：不手动引 PayPal SDK，`loadPayPalSDK()` 动态加载（PayPal JS v5，client-id 自动取 Braintree 环境对应商家 ID）
- 顺序：Braintree client → paypal-checkout 组件 → 本地业务 JS
- **无**手动 PayPal script tag / **无** `data-collector.min.js`
- 如果 R1 确认 3.144.0 不支持 `autoSetDataUserIdToken`，升级两个 Braintree CDN 脚本到最新 3.x（同版本），结论记 debug-log

## 4. 组件初始化（`websdk-jsv5-paypal-vault-return-buyer.js`）

IIFE + `"use strict"`，顶部常量块：

```js
(function () {
  "use strict";

  console.log("[websdk-jsv5-paypal-vault-return-buyer] websdk-jsv5-paypal-vault-return-buyer.js loaded");

  // ── 常量（浏览器端无法 require bt-constants，单独声明；与服务端各维护一份，BT-1 / 规则 8）──
  var PAYPAL_DISPLAY_NAME = "Cross Wen BT Store";
  var PP_ITEM_NAME = "Demo Product";
  var PP_ITEM_KIND = "debit";
  var PP_ITEM_QUANTITY = "1";
  var PP_ITEM_DESCRIPTION = "Braintree PayPal Returning Buyer Demo Purchase";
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
  braintree.client.create(
    { authorization: DEMO.clientToken },
    function (clientErr, clientInstance) {
      if (clientErr) {
        showResult("✗ Error creating client: " + clientErr.message, "error");
        return;
      }

      braintree.paypalCheckout.create(
        {
          client: clientInstance,
          // ★ Returning customer 的关键：Braintree 自动给 PayPal SDK 注入
          //   data-user-id-token，从而启用 view/edit FI flow（Change payment method）
          //   仅在确认有 vaulted PayPal 时为 true；否则退化为普通 one-time
          autoSetDataUserIdToken: DEMO.returningBuyer === true,
        },
        function (paypalCheckoutErr, ppInstance) {
          if (paypalCheckoutErr) {
            showResult(
              "✗ Error creating PayPal Checkout: " + paypalCheckoutErr.message,
              "error",
            );
            return;
          }

          console.log(
            "[websdk-jsv5-paypal-vault-return-buyer] paypalCheckout instance created",
          );
          inspect("paypalCheckoutInstance", ppInstance);
          paypalCheckoutInstance = ppInstance;

          // currency / intent 必须与 createPayment 中一致
          ppInstance.loadPayPalSDK(
            {
              currency: currentCurrency,
              intent: "capture",
              components: "buttons",
              'buyer-country': 'US',
              commit: true,
              // 只保留 PayPal 钱包：禁用 Venmo / Pay Later / 卡 + 欧陆本地 APM
              'disable-funding': 'venmo,paylater,card,bancontact,blik,eps,giropay,ideal,mercadopago,mybank,p24,sepa,sofort',
            },
            function (loadSDKErr) {
              if (loadSDKErr) {
                showResult(
                  "✗ Error loading PayPal SDK: " + loadSDKErr.message,
                  "error",
                );
                return;
              }
              console.log(
                "[websdk-jsv5-paypal-vault-return-buyer] PayPal JS SDK loaded, window.paypal =",
                window.paypal,
              );
              probePayPalScript();
              renderButtons();
            },
          );
        },
      );
    },
  );
}
```

**关键点：**

| 项 | 值 | 原因 |
|----|-----|------|
| `autoSetDataUserIdToken` | `true`（仅 returningBuyer） | 官方 returning-customer 要求；让 Braintree 自动注入 `data-user-id-token` |
| `dataAttributes['user-id-token']` | **不手动设置** | Braintree 文档明确：手动设置会关闭 view/edit FI flow（Change payment method） |
| `components` | `"buttons"` | 只渲染按钮，不需要 messages |
| `'buyer-country'` | `"US"` | 与 onetime 一致 |
| `commit` | `true` | 按钮文案 "Pay Now" |
| `disable-funding` | `venmo,paylater,card,bancontact,...` | 只保留 PayPal 钱包，确保 returning-customer 体验确定性 |
| `vault: true` | **不传** | One-time Payments flow，不是 `flow:'vault'` |

**`probePayPalScript()`（新增探针）：**

```js
function probePayPalScript() {
  var scripts = document.querySelectorAll('script[src*="paypal.com/sdk/js"]');
  var s = scripts[scripts.length - 1];
  if (!s) {
    console.log("[websdk-jsv5-paypal-vault-return-buyer] PayPal SDK script not found");
    return;
  }
  var token = s.getAttribute("data-user-id-token");
  console.group("[websdk-jsv5-paypal-vault-return-buyer-PROBE] PayPal SDK script");
  console.log("src:", s.src);
  console.log(
    "data-user-id-token:",
    token ? token.slice(0, 12) + "…" : null,
  );
  console.log("data-page-type:", s.getAttribute("data-page-type"));
  console.groupEnd();
}
```

## 5. 按钮渲染（`renderButtons`）

```js
function renderButtons() {
  window.paypal.Buttons({
    style: { layout: "vertical", color: "gold", shape: "rect" },

    // ★ 只渲染 PayPal 钱包按钮；returning-customer 的 Change payment method
    //   链接由 PayPal 弹窗内部决定，不在我们页面上
    fundingSource: window.paypal.FUNDING.PAYPAL,

    createOrder: function () {
      // 每次点击时从 DOM 读取当前金额 → 金额变更无需重建按钮
      var rawAmount =
        document.getElementById("demo-amount").value || currentAmount;
      var parsedAmount = parseFloat(rawAmount);
      if (!isFinite(parsedAmount) || parsedAmount <= 0) {
        showResult("✗ Please enter a valid amount", "error");
        return Promise.reject(new Error("invalid amount"));
      }

      currentAmount = parsedAmount.toFixed(2);
      var amountInput = document.getElementById("demo-amount");
      if (amountInput) amountInput.value = currentAmount;
      // ★ 锁定本次支付金额/币种：PayPal 弹窗按此金额创建，
      //   submitTransaction 必须使用同一份值，不能再读 live 变量。
      pendingAmount = currentAmount;
      pendingCurrency = currentCurrency;
      setAmountLocked(true);
      clearResult();

      var opts = {
        flow: "checkout",          // 必填：One-time Payments flow（不是 'vault'）
        amount: pendingAmount,     // 必填
        currency: pendingCurrency, // 必填：与 loadPayPalSDK 一致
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
          unitAmount: pendingAmount,
          description: PP_ITEM_DESCRIPTION,
          productCode: PP_ITEM_PRODUCT_CODE,
          url: PP_ITEM_URL,
        }],
        amountBreakdown: {
          itemTotal: pendingAmount,
        },
      };
      console.log(
        "[websdk-jsv5-paypal-vault-return-buyer] createPayment opts:",
        opts,
      );
      return paypalCheckoutInstance.createPayment(opts);
    },

    onApprove: function (data) {
      console.log(
        "[websdk-jsv5-paypal-vault-return-buyer] onApprove data:",
        data,
      );
      paypalCheckoutInstance.tokenizePayment(data, function (
        tokenizeErr,
        payload,
      ) {
        if (tokenizeErr) {
          setAmountLocked(false);
          clearResult();
          showResult("✗ Tokenize failed: " + tokenizeErr.message, "error");
          return;
        }
        inspect("tokenizePayload", payload);
        submitTransaction(payload);
      });
    },

    onCancel: function (data) {
      console.log(
        "[websdk-jsv5-paypal-vault-return-buyer] PayPal payment cancelled",
        JSON.stringify(data, 0, 2),
      );
      setAmountLocked(false);
      clearResult();
      showResult("PayPal payment cancelled", "info");
    },

    onError: function (err) {
      console.error(
        "[websdk-jsv5-paypal-vault-return-buyer] PayPal error",
        err,
      );
      setAmountLocked(false);
      clearResult();
      showResult(
        "✗ PayPal error: " + (err.message || JSON.stringify(err)),
        "error",
      );
    },
  })
    .render("#paypal-button-container")
    .then(function () {
      console.log(
        "[websdk-jsv5-paypal-vault-return-buyer] PayPal buttons rendered",
      );
    })
    .catch(function (err) {
      setAmountLocked(false);
      showResult(
        "✗ Failed to render PayPal button: " +
          (err.message || JSON.stringify(err)),
        "error",
      );
    });
}
```

**为什么金额变更不需要重建组件**：`createOrder` 是每次点击按钮时由 PayPal SDK 调用的回调；点击时从 DOM 读金额即可（同 onetime）。

**为什么显式 `fundingSource: PAYPAL`**：本 demo 只验证 PayPal 钱包的 returning-customer 体验；禁用 Venmo/Pay Later/卡后仍显式指定，避免 PayPal 渲染出其他按钮干扰测试。

**为什么不能手动设置 `data-user-id-token`**：Braintree `loadPayPalSDK` 文档注明——手动设置 `user-id-token` 会关闭 **view/edit FI flow**，而 Change payment method 正是该 flow。必须由 `autoSetDataUserIdToken: true` 自动注入。

## 6. 控件事件绑定（`wireControls`）

| 元素 | 事件 | 行为 |
|------|------|------|
| `#demo-currency` | change | `window.location.href = "?currency=" + encodeURIComponent(newCurrency) + "&amount=" + encodeURIComponent(amountInput.value \|\| currentAmount)`（reload，BT-2） |
| `#demo-amount` | change | 仅 `currentAmount = this.value`（createOrder 时读取/校验；支付期间 input disabled） |
| `#reset-btn` | click | `clearResult()`（清 response-data + result + 隐藏自身） |

**为什么币种切换要 reload**：`loadPayPalSDK({ currency })` 在初始化时固定；且不同币种对应不同 merchantAccountId 需要新 clientToken（BT-2）。金额则无需 reload。

**没有 Customer ID 输入**：customer 固定 `demo-cust-00008`；页面只读展示，不触发 reload。

## 7. 支付主流程（`submitTransaction`）

```js
function submitTransaction(payload) {
  // 使用 createOrder 时捕获的 approved 金额/币种；不读 live 变量
  var amountToCharge = pendingAmount || currentAmount;
  var currencyToCharge = pendingCurrency || currentCurrency;

  clearResult();

  var body = {
    nonce: payload.nonce,
    paymentType: payload.type, // 恒为 PayPalAccount
    amount: amountToCharge,
    currency: currencyToCharge,
    // PayPal：从 payload.details 提取买家联系方式传给后端（BT-6）
    payerEmail: (payload.details && payload.details.email) || undefined,
    payerPhone: (payload.details && payload.details.phone) || undefined,
    payerCountry: (payload.details && payload.details.countryCode) || undefined,
  };
  console.log(
    "[websdk-jsv5-paypal-vault-return-buyer] POST body:",
    body,
  );

  fetch(DEMO.urls.transaction, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
    .then(function (r) {
      return r.json();
    })
    .then(function (data) {
      inspect("transaction", data.transaction || data);
      if (data.transaction && data.transaction.paypal) {
        console.log(
          "[websdk-jsv5-paypal-vault-return-buyer] paypal payerId:",
          data.transaction.paypal.payerId,
          "paymentStatus:",
          data.transaction.paypal.paymentStatus,
        );
      }
      if (data.error) {
        clearResult();
        showResult("✗ " + data.error, "error");
      } else {
        var payerId =
          data.transaction &&
          data.transaction.paypal &&
          data.transaction.paypal.payerId;
        var buyerLabel = DEMO.returningBuyer
          ? " · Returning buyer: " + DEMO.customerId
          : "";
        showResult(
          "✓ " + data.status + " · TX: " + data.transactionId +
            buyerLabel +
            (payerId ? " · Payer: " + payerId : ""),
          "success",
        );
        showResponseData(data.transaction || data);
        document.getElementById("reset-btn").style.display = "block";
      }
    })
    .catch(function (e) {
      clearResult();
      showResult("✗ Network error: " + e.message, "error");
    })
    .finally(function () {
      setAmountLocked(false);
    });
}
```

- 成功判断：服务端 `result.success`（Braintree transaction.sale 网关结果）；响应含 `status` / `transactionId` / 完整 transaction
- `transaction.paypal.payerId` 应与状态卡的 `DFKK3Z9G7P8D4` 一致（R5），用于证明同一 vaulted 买家
- **不传 customerId**：服务端固定常量；交易不绑定 customer（避免重复入库，见 design-be §3.5/§6.1）

## 8. 辅助函数

- `showResult(msg, type)`：`#result` 设置文本 + className（`result-msg success|error|info`）
- `showResponseData(data)` / `clearResponseData()`：`#response-data` pre 展示 / 隐藏
- `clearResult()`：清 response-data + result + 隐藏 New Payment（所有错误路径/新支付尝试统一调用）
- `setAmountLocked(locked)`：支付期间禁用/恢复 `#demo-amount`，避免买家在 PayPal 弹窗打开后改金额
- `inspect(label, obj)`：探针（见下）
- `probePayPalScript()`：打印 `data-user-id-token` / `data-page-type`
- `probePayPalScript()`：打印 PayPal script 的 `data-user-id-token` / `data-page-type`

## 8a. Inspect/Probe 探针（本 demo 专属）

```js
function inspect(label, obj) {
  try {
    console.group("[websdk-jsv5-paypal-vault-return-buyer-PROBE] " + label);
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

| 时机 | 对象 | 关注点 | 对应待确认项 |
|------|------|--------|-------------|
| JS 文件加载 | — | 加载确认 | — |
| paypalCheckout 创建后 | paypalCheckoutInstance | 方法集（createPayment/tokenizePayment/loadPayPalSDK/teardown） | — |
| loadPayPalSDK 成功后 | `window.paypal` + `.version` | SDK 版本、Buttons 可用性 | — |
| loadPayPalSDK 成功后 | PayPal script 标签 | **`data-user-id-token` 是否存在** | **R1 / R2** |
| createOrder 调用时 | createPayment opts | flow/amount/currency/intent 一致性 | — |
| onApprove | data | orderID / payerID | — |
| tokenizePayment 成功后 | tokenizePayload | nonce、details（email/phone/countryCode/payerId）、type | — |
| 服务端响应 | transaction | status、`paypal.payerId`、`paypal.paymentStatus`、`customer` 是否存在 | **R5 / R6** |

### 各探针样本输出（正常路径，预期 — 非实测，见 req §5）

```
[websdk-jsv5-paypal-vault-return-buyer-PROBE] paypalCheckoutInstance
  proto methods: ["createPayment", "getClientId", "loadPayPalSDK", "teardown", "tokenizePayment", "updatePayment", ...]

[websdk-jsv5-paypal-vault-return-buyer-PROBE] PayPal SDK script
  src: https://www.paypal.com/sdk/js?client-id=...&currency=USD&intent=capture...
  data-user-id-token: "eyJhbGciOi..."   ← R2 期待非空
  data-page-type: null

[websdk-jsv5-paypal-vault-return-buyer-PROBE] tokenizePayload
  type: "PayPalAccount"
  nonce: "paypal_payer_xxxx"
  details: { email: "cwenup2025@personal.com", payerId: "DFKK3Z9G7P8D4", ... }

[websdk-jsv5-paypal-vault-return-buyer-PROBE] transaction
  status: "settled" | "settling"
  paymentInstrumentType: "paypal_account"
  paypal: { payerEmail: "cwenup2025@personal.com", payerId: "DFKK3Z9G7P8D4", paymentId: "...", paymentStatus: "SALE_COMPLETED" }
  customer: (expected absent — 本 demo 不传 customer/customerId)
```

## 9. PayPalCheckout 组件方法与参数速查

| 方法 | 用途 | 本 demo 使用 |
|------|------|-------------|
| `create({ client, autoSetDataUserIdToken })` | 创建组件 | ✅（`autoSetDataUserIdToken: DEMO.returningBuyer`） |
| `loadPayPalSDK({ currency, intent, ... })` | 加载 PayPal JS SDK | ✅（currency + intent + components + buyer-country + commit + disable-funding） |
| `createPayment({ flow, amount, currency, intent, ... })` | 创建支付 | ✅（createOrder 内） |
| `tokenizePayment(data, cb)` | 授权后拿 nonce | ✅（onApprove 内） |
| `updatePayment(...)` | 更新金额/明细 | ❌（金额动态读取，无需） |
| `getClientId(cb)` | 取 client-id | ❌ |
| `teardown(cb)` | 销毁 | ❌（无需重建） |

关键约束：

- `flow: 'checkout'`（必填）→ **One-time Payments flow**，不是 `flow: 'vault'`
- `amount` / `currency`（必填）；`currency`、`intent` 在 `loadPayPalSDK` 与 `createPayment` 两处必须一致
- `intent: 'capture'` → 授权 + 立即捕获
- `userAction: 'COMMIT'` → "Pay Now"
- **`autoSetDataUserIdToken: true`** → Braintree 自动注入 `data-user-id-token`，启用 returning-customer / view-edit-FI
- **不要手动设置 `dataAttributes: { 'user-id-token': ... }`** → 会关闭 view/edit FI flow
- **不使用** `purchase_units` / `referenceId`（Braintree 原生集成用 `createPayment` 封装）

## 10. 沙盒测试方法

1. **完整 returning-buyer 支付**：打开页面 → 状态卡应显示 `demo-cust-00008` / `cwenup2025@personal.com` / `DFKK3Z9G7P8D4` → 点 PayPal 金色按钮 → 用 **`cwenup2025@personal.com` 的 PayPal 沙盒账号**登录 → **弹窗内找 Change payment method 链接**（R3）→ 可直接继续，或点链接更换资金来源 → 同意 → 回跳 → 页面显示 ✓ + transactionId + status + Payer ID
2. **验证同一买家**：`transaction.paypal.payerId` = `DFKK3Z9G7P8D4`（R5）；Control Panel → Vault → Customers → 搜 `demo-cust-00008`，确认 PayPal 支付方式仍为 1 个（R6）
3. **取消**：弹窗内点击取消 → 页面显示「PayPal payment cancelled」（info 样式，非错误）
4. **金额变更**：修改金额 → 再次支付 → response-data 中 transaction.amount 与 lineItems.unitAmount 为新金额
5. **币种切换**：USD → EUR → 页面 reload → 按钮重新渲染 → 支付 → 走 EUR merchantAccountId（R7）
6. **降级路径**（可选，需临时改常量或手动移除 BA）：customer 不存在 / 无 vaulted PayPal → 显示警告，按钮仍可走普通 one-time；页面不 500
7. **探针**：Console 核对 `data-user-id-token`、`window.paypal.version`、createPayment opts、tokenizePayload、transaction；结论回填 `docs/debug-log.md`

测试账号：`cwenup2025@personal.com`（拥有 `demo-cust-00008` 的 vaulted PayPal Billing Agreement；密码由用户保管）。

## 11. 已知限制

| # | 限制 | 说明 |
|---|------|------|
| 1 | Change payment method 链接在 PayPal 弹窗内 | 页面无法控制其显示/样式；由 PayPal 根据 returning buyer 状态决定 |
| 2 | 必须登录拥有 vaulted BA 的 PayPal 账号 | 本 demo 对应 `cwenup2025@personal.com` |
| 3 | vaulted PayPal `default=false` | 官方不要求 default；若 R3 失败，手动设为 default 后复测（R4） |
| 4 | 只渲染 PayPal 钱包 | Venmo / Pay Later / 卡已 disable；Pay Later 若需要，官方要求同时渲染 Pay Later 按钮 |
| 5 | 无 3DS / deviceData | PayPal 无 3DS；本 demo 不采集 deviceData |
| 6 | 不写 Vault | 不调用 `storeInVaultOnSuccess` / `paymentMethod.create` |
| 7 | 不传 customer / customerId 到 sale | 避免重复入库；交易不绑定 Braintree customer |
| 8 | R1–R7 待实测 | 见 req §5；文档不预填结论 |

## 12. 成功标准（前端）

- [ ] 页面加载后状态卡/警告正确显示（由 GET 的 `returningBuyer` 决定）
- [ ] 页面加载后只渲染 PayPal 钱包按钮（`fundingSource: PAYPAL`）
- [ ] 点按钮 → 用 `cwenup2025@personal.com` 登录 → 弹窗内出现 **Change payment method**（R3）
- [ ] 授权回跳 → 自动 tokenize → 自动 POST → 展示 ✓ + transactionId + status + Payer ID
- [ ] 取消 → info 样式提示；错误 → error 样式提示
- [ ] 金额变更无需重建组件；币种切换 reload 后按钮正常渲染
- [ ] **金额锁定**：createOrder 捕获 `pendingAmount`/`pendingCurrency`，submitTransaction 只用这一份；支付期间 amount input disabled；非法金额被拒绝
- [ ] 支付成功 → 显示 New Payment；点击后复位；失败/取消不会残留旧成功数据
- [ ] 探针全部存在且输出关键对象（含 `data-user-id-token`、`paypal.payerId`）
- [ ] 无手动 PayPal script tag / 无 dataCollector
