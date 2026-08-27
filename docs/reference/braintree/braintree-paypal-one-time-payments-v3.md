# Braintree PayPal One-Time Payments (JavaScript v3) — Reference

> Source: https://developer.paypal.com/braintree/docs/guides/paypal/checkout-with-paypal/javascript/v3/
> Fetched: 2026-08-25

---

## Overview

一次性支付（One-Time Checkout）完整指南。要求 Braintree JavaScript SDK **3.90.0 或更高**。

## 完整工作流

创建 `braintree.paypalCheckout` 组件 → `loadPayPalSDK()` 加载 PayPal SDK → 在 `paypal.Buttons()` 中实现 `createOrder` / `onApprove` / `onCancel` / `onError` → `.render('#paypal-button')` → tokenize 拿到 nonce → 服务端 `Transaction.sale`。

## 完整代码示例（Callback 风格，原文）

```javascript
// Create a PayPal Checkout component.
  braintree.paypalCheckout.create({
    client: clientInstance
  }, function (paypalCheckoutErr, paypalCheckoutInstance) {
    // Base PayPal SDK script options
    var loadPayPalSDKOptions = {
      currency: 'USD',  // Must match the currency passed in with createPayment
      intent: 'capture' // Must match the intent passed in with createPayment
    }

    paypalCheckoutInstance.loadPayPalSDK(loadPayPalSDKOptions, function () {
      paypal.Buttons({
        fundingSource: paypal.FUNDING.PAYPAL,

        createOrder: function () {
          // Base payment request options for one-time payments
          var createPaymentRequestOptions = {
            flow: 'checkout', // Required
            amount: 10.00, // Required
            currency: 'USD', // Required, must match the currency passed in with loadPayPalSDK

            intent: 'capture', // Must match the intent passed in with loadPayPalSDK
          };

          return paypalCheckoutInstance.createPayment(createPaymentRequestOptions);
        },

        onApprove: function (data, actions) {
          return paypalCheckoutInstance.tokenizePayment(data, function (err, payload) {
            // Submit 'payload.nonce' to your server
          });
        },

        onCancel: function (data) {
          console.log('PayPal payment cancelled', JSON.stringify(data, 0, 2));
        },

        onError: function (err) {
          console.error('PayPal error', err);
        }
      }).render('#paypal-button').then(function () {
        // The PayPal button will be rendered in an html element with the ID
        // 'paypal-button'. This function will be called when the PayPal button
        // is set up and ready to be used
      });
    });
  });
```

## createOrder 回调

> ⚠️ 重要：此指南 **不使用** `purchase_units`、`referenceId` 或 `paypal.checkout.createOrder`（那是非 Braintree 原生 PayPal JS SDK 的写法）。Braintree 采用封装模式：`createOrder` 内直接 `return paypalCheckoutInstance.createPayment(options)`。

必填/约束项：

| 参数 | 必填 | 说明 |
|------|------|------|
| `flow: 'checkout'` | ✅ | 一次性支付 |
| `amount` | ✅ | 金额（数字或字符串） |
| `currency` | ✅ | 须与 `loadPayPalSDK` 中传入的 currency 一致 |
| `intent` | — | 如使用，在 `loadPayPalSDK` 与 `createPayment` 两处必须一致 |

## onApprove 回调

在 `onApprove` 中调用 `paypalCheckoutInstance.tokenizePayment(data, callback)`。客户完成授权、PayPal 弹窗关闭后，"successful tokenization will return a payment method nonce"，即 `payload.nonce`，将其提交到服务端。

## onCancel / onError

```javascript
onCancel: function (data) {
  console.log('PayPal payment cancelled', JSON.stringify(data, 0, 2));
},

onError: function (err) {
  console.error('PayPal error', err);
}
```

## flow: 'checkout' 与 flow: 'vault' 的区别

> "Unlike Vaulted Payments, One-time payments do not provide the ability to store a customer's PayPal account in the Vault."

一次性支付不能将 PayPal 账号存入 Vault；如需在一次性支付时同时 vault，须改用 Checkout with Vault 集成指南。

## 服务端 capture

> "Send the nonce to your server and use a Braintree server SDK to call Transaction.sale to create a transaction."

即服务端直接调用 `Transaction.sale` 创建交易（settlement 细节见 Server-side 指南）。

## 可自定义项

### Contact Module（仅美国可用）

> "This feature is currently **available in the US only.**"

```javascript
createPaymentRequestOptions.shippingAddressOverride = {
  recipientEmail: "[email protected]",
  internationalPhone: {
    countryCode: "1",
    nationalNumber: "2345678910",
  }
};
```

三种模式：`NO_CONTACT_INFO`（默认，隐藏）、`UPDATE_CONTACT_INFO`（可编辑）、`RETAIN_CONTACT_INFO`（只读，须提供联系方式否则回退为隐藏）。

### Shipping Module

设置 `createPaymentRequestOptions.shippingCallbackUrl = "https://www.example.com/"`。使用前必须在沙箱和生产控制面板分别注册域名（齿轮图标 → Account Settings → Payment Methods → PayPal → Options → View Domain Names → Specify Your Domain Names → Add Domain Names）。域名规则：不能带 scheme、4–255 字符、不含空格或通配符、各级域名须以点分隔。

### Line-item 明细

```javascript
createPaymentRequestOptions.lineItems = [
  {
    name: "Example item", // Item name. Maximum 127 characters.
    quantity: "1", // Number of units of the item purchased. This value must be a whole number and can't be negative or zero.
    unitAmount: "21.00", // Per-unit price of the item. Can include up to 2 decimal places. This value can't be negative or zero.
    kind: "debit", // Indicates whether the line item is a debit (sale) or credit (refund) to the customer. Accepted values: `debit` and `credit`.
    unitTaxAmount: "7.00", //Per-unit tax price of the item. Can include up to 2 decimal places. This value can't be negative or zero.
    description: "Example description", // Item description.Maximum 127 characters.
    productCode: "Example product code", // Product or UPC code for the item. Maximum 127 characters.
  }
]
```

### Pass Buyer Identifier

```javascript
createPaymentRequestOptions.userAuthenticationEmail = "[email protected]"
```

### Pay Now / Continue（userAction）

```javascript
paypalCheckoutInstance.createPayment({
      userAction: 'COMMIT'
      ...otherOptions
    });
```

- `COMMIT` = Pay Now（在 PayPal 页面完成交易，适合商品/购物车页前置按钮）
- `CONTINUE`（默认）= Continue（买家返回商家站点完成交易，适合最终金额可能变化的情况）

## 沙箱与金额格式说明

- 金额格式：主示例 `amount: 10.00` 为数字；lineItems 中 `unitAmount` / `unitTaxAmount` 为字符串，可含至多 2 位小数、不能为负或零；`quantity` 必须为不为零的整数
- 沙箱：涉及域名注册步骤（需在沙箱和生产两套控制面板分别操作）
- 支持双因素认证（目前仅 US、UK、CA、DE、AT、AU）
- 币种支持 PayPal REST API 支持的全部币种；PayPal 覆盖 140+ 国家的买家
