# Braintree PayPal Client-Side Integration (JavaScript v3) — Reference

> Source: https://developer.paypal.com/braintree/docs/guides/paypal/client-side/javascript/v3/
> Fetched: 2026-08-25

---

## Overview

Braintree Web SDK 的 PayPal Client-Side 集成指南，覆盖两条路径：

1. **JavaScript v3（本文主题）**：`braintree.paypalCheckout` 组件（`paypal-checkout.min.js`）+ PayPal JS SDK 按钮，旧版 deprecated 的 checkout.js 不在此列
2. **PayPal JS SDK v6**（页面新增部分）：`paypal-checkout-v6.min.js` + `createOneTimePaymentSession`，需要 **client token**（不是 tokenization key）

版本要求：示例需要 Braintree JavaScript SDK **3.90.0 或更高**。

## 前置条件

1. 在 Braintree Control Panel 中创建、验证并关联 PayPal 账户
2. 在服务端生成 client token（`CLIENT_AUTHORIZATION`），初始化组件时使用

## Script 标签加载方式

### 方式一：仅加载 Braintree 组件，由 SDK 动态加载 PayPal 脚本（推荐）

```html
<!-- Load the client component. -->
<script src="https://js.braintreegateway.com/web/3.144.0/js/client.min.js"></script>
<!-- Load the PayPal Checkout component. -->
<script src="https://js.braintreegateway.com/web/3.144.0/js/paypal-checkout.min.js"></script>
```

按钮挂载点：

```html
<div id="paypal-button"></div>
```

### 方式二：手动加载 PayPal JS SDK + Braintree 组件

```html
<!-- Load the PayPal JS SDK with your PayPal Client ID-->
<script src="https://www.paypal.com/sdk/js?client-id=your-sandbox-or-prod-client-id"></script>

<!-- Load the Braintree components -->
<script src="https://js.braintreegateway.com/web/3.144.0/js/client.min.js"></script>
<script src="https://js.braintreegateway.com/web/3.144.0/js/paypal-checkout.min.js"></script>
```

PayPal Client ID 在 Braintree Control Panel 的 **Settings > Account Settings > PayPal > Options > PayPal Client ID** 获取，沙盒与生产环境 ID 不同。

## 组件初始化（Callback 风格）

```javascript
// Create a client.
braintree.client.create({
  authorization: CLIENT_AUTHORIZATION
}, function (clientErr, clientInstance) {

  // Stop if there was a problem creating the client.
  // This could happen if there is a network error or if the authorization
  // is invalid.
  if (clientErr) {
    console.error('Error creating client:', clientErr);
    return;
  }

  // Create a PayPal Checkout component.
  braintree.paypalCheckout.create({
    client: clientInstance
  }, function (paypalCheckoutErr, paypalCheckoutInstance) {

    // Stop if there was a problem creating PayPal Checkout.
    // This could happen if there was a network error or if it's incorrectly
    // configured.
    if (paypalCheckoutErr) {
      console.error('Error creating PayPal Checkout:', paypalCheckoutErr);
      return;
    }

    // Load the PayPal JS SDK (see Load the PayPal JS SDK section)
  });

});
```

要点：`braintree.client.create` 接收 `authorization`（client token 或 tokenization key），创建成功后传入 `braintree.paypalCheckout.create`。

## loadPayPalSDK 与按钮渲染（v3）

创建 PayPal Checkout 组件后，用 `loadPayPalSDK` 加载 PayPal JavaScript SDK：

```javascript
paypalCheckoutInstance.loadPayPalSDK(function (loadSDKErr) {
  // The PayPal script is now loaded on the page and
  // window.paypal.Buttons is now available to use

  // render the PayPal button (see Render the PayPal Button section)
});
```

**可选配置对象**（对应 PayPal JS SDK 查询参数）：

```javascript
paypalCheckoutInstance.loadPayPalSDK({
  // Must be set to true when using the Vault flow
  // vault: true

  // Defaults to USD, but must match the value used in 'createPayment'
  // currency: 'USD'
}, function (loadSDKErr) {
  // Render the PayPal button (see Render the PayPal Button section)
});
```

默认 `client-id` 取当前环境（沙盒/生产）的商家 PayPal Client ID。其他配置取决于选择 Vault 还是 Checkout 集成。

按钮渲染：加载完成后按集成流程配置按钮，分别对应 One-Time Payments、Vaulted Payments 或 Recurring Payments（One-Time Payments 的具体 createOrder 代码见单独的 One-Time Payments 指南页面）。

## PayPal JS SDK v6 集成（页面新增部分，非本文目标）

> 本 demo 使用 v3（paypal-checkout），v6 内容仅存档备查。v6 需要 **client token**（不是 tokenization key），SDK 版本要求 PayPal Web SDK v6、`@paypal/paypal-js` 9.3.0+。

必需 script 标签：

```html
<script src="https://js.braintreegateway.com/web/3.x.x/js/client.min.js"></script>
<script src="https://js.braintreegateway.com/web/3.x.x/js/paypal-checkout-v6.min.js"></script>
```

**自动环境检测**：v6 wrapper 根据 Braintree 环境自动加载对应 PayPal SDK——Live 环境从 `paypal.com` 加载，沙盒从 `sandbox.paypal.com` 加载，无需额外配置。

### 一次性支付（One-Time Payment）完整示例（v6）

```html
<paypal-button type="pay" id="paypal-one-time-payment-button"></paypal-button>
```

```javascript
braintree.client
  .create({
      authorization: "CLIENT_TOKEN",
  })
  .then(function (client) {
      return braintree.paypalCheckoutV6.create({ client: client });
  })
  .then(function (paypal) {
      return paypal.loadPayPalSDK().then(function () {
        return paypal;
    });
  })
  .then(function (paypal) {
    var session = paypal.createOneTimePaymentSession({
      amount: "10.00",
      currency: "USD",
      intent: "capture",
      onApprove: function (data) {
        return paypal
            .tokenizePayment({
                payerID: data.payerId,
                orderID: data.orderId,
          })
          .then(function (payload) {
              console.log("Nonce:", payload.nonce);
          });
      },
    });
    document
      .getElementById("paypal-one-time-payment-button")
      .addEventListener("click", function () {
          session.start();
      });
  });
```

### 其他 v6 会话类型（存档）

均遵循「创建 client → `paypalCheckoutV6.create` → `loadPayPalSDK()` → 创建 session → 按钮 click 调 `session.start()`」模式：

- **Vault Flow**：`createBillingAgreementSession({ billingAgreementDescription, onApprove })`，onApprove 中 `tokenizePayment({ billingToken: data.billingToken })` 获取 vaulted nonce，不产生扣款
- **Recurring**：`planType: "RECURRING"`，含 `amount`、`currency`、`planMetadata`（`billingCycles` 数组含 `billingFrequency`、`billingFrequencyUnit`、`numberOfExecutions`、`sequence`、`startDate`、`trial`、`pricingScheme` 等，以及 `name`、`productDescription`、`productQuantity`、`productPrice`、`totalAmount`）
- **Subscription**：`planType: "SUBSCRIPTION"`，`planMetadata` 额外支持 `oneTimeFeeAmount`、`shippingAmount`、`taxAmount`
- **Unscheduled**：`planType: "UNSCHEDULED"`，适用于按用量计费，tokenize billing token 后可随时扣款
- **Checkout with Vault**：`createCheckoutWithVaultSession({ amount, currency, intent, billingAgreementDetails: { description }, onApprove })`，一次流程同时完成支付与账号保存

### Line Items 与运费选项（v6）

```javascript
var session = paypal.createOneTimePaymentSession({
  amount: "40.00",
  currency: "USD",
  intent: "capture",
  lineItems: [
    { quantity: "2", unitAmount: "15.00", name: "Widget", kind: "debit" },
    { quantity: "1", unitAmount: "10.00", name: "Gadget", kind: "debit" },
    { quantity: "1", unitAmount: "5.00", name: "Discount", kind: "credit" },
  ],
  shippingOptions: [
    {
      id: "standard",
      label: "Standard (5-7 days)",
      selected: true,
      type: "SHIPPING",
      amount: { currency: "USD", value: "5.00" },
    },
    {
      id: "express",
      label: "Express (2-3 days)",
      selected: false,
      type: "SHIPPING",
      amount: { currency: "USD", value: "12.00" },
    },
  ],
  amountBreakdown: {
    itemTotal: "40.00",
    shipping: "5.00",
    discount: "5.00",
  },
  onApprove: function (data) {
    return paypal
      .tokenizePayment({
        payerID: data.payerId,
        orderID: data.orderId,
      })
      .then(function (payload) {
        console.log("Nonce:", payload.nonce);
      });
  },
});
```

### 动态金额更新（`onShippingAddressChange`，v6）

```javascript
onShippingAddressChange: function (data) {
  var newShipping =
    data.shippingAddress.city === "Chicago" ? "10.00" : "5.00";
  return paypal.updatePayment({
    paymentId: data.orderId,
    amount: (10 + parseFloat(newShipping)).toFixed(2),
    currency: "USD",
  });
},
```

### Pay Later（v6）

用 `findEligibleMethods({ amount, currency, countryCode })` 检查资格，`eligibility.getDetails("paylater")` 获取按钮配置（`countryCode`、`productCode`），再 `createPayLaterSession` 启用分期。

### commit 参数控制按钮文案

- 默认 `commit: true` 显示 "Pay Now"
- `commit: false` 显示 "Continue"，适用于 PayPal 批准后仍需回到自己站点完成确认步骤的场景

### 服务端运费回调

`shippingCallbackUrl: "https://yourserver.com/api/paypal/shipping-callback"` 可将运费计算交给后端 HTTPS 端点，替代客户端 JavaScript 回调。

## 错误处理要点

- `clientErr`：网络错误或 authorization 无效（invalid authorization）时触发，需 `console.error` 并 `return` 终止
- `paypalCheckoutErr`：网络错误或 PayPal Checkout 组件配置不正确时触发
- `loadSDKErr`：PayPal SDK 加载失败回调，成功后 `window.paypal.Buttons` 才可用
- 官方代码中错误分支统一先打印错误再 `return`，避免在组件未就绪时继续执行

## 场景选择

- 购物车/商品页结账 → One-Time Payments
- 需要组合功能与 Pay Later → Vaulted Payments
- 回头客一键支付或订阅模式 → Recurring Payments
