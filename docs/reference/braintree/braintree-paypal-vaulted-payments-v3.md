# Braintree PayPal Vaulted Payments (JavaScript v3) — Reference

> Source: https://developer.paypal.com/braintree/docs/guides/paypal/vault/javascript/v3/
> Fetched: 2026-09-04

---

## Overview

将 PayPal 账号存入 Vault 后,可在客户不在场或无需再次认证的情况下向该账号发起扣款。Vault 支持循环扣款与不定期交易,适用于:

- 老客户快速复购
- 订阅
- 循环扣款(自动充值、按用量计费)

Vault flow 授权弹窗中允许买家:

- 在 PayPal 账号中选择或添加收货地址
- 在 PayPal 账号中选择或添加资金来源(funding instrument)
- 双因素认证(当前仅 US、UK、CA、DE、AT、AU)

**注意**:Vault flow 不支持 Pay Later 优惠。需要 Pay Later 的商家应改用 [Checkout with Vault](https://developer.paypal.com/braintree/docs/guides/paypal/checkout-with-vault)(`flow: 'checkout'` + `requestBillingAgreement: true` + amount/currency)。Vault flow 本身**不显示金额与币种**(currency presentment N/A)——金额/币种必须由商家在自己的结账页展示。

## 前置条件

- Braintree JavaScript SDK **3.90.0 或更高**
- 弃用的 `checkout.js` 用户参考 [PayPal SDK migration guide](https://developer.paypal.com/braintree/docs/guides/paypal/paypal-sdk-migration-guide)

## Invoking the Vault flow(核心流程)

Vault 集成通常伴随普通 PayPal Checkout flow,Vault flow 与一次性支付的差异**只在 PayPal JS SDK 的加载方式与 tokenize 选项**:

1. `loadPayPalSDK({ vault: true })` 加载 PayPal JS SDK(v3 组件路径)
2. `paypal.Buttons` 使用 **`createBillingAgreement`**(不是 `createOrder`)创建资源
3. `createPayment({ flow: 'vault', ... })`——必填 `flow: 'vault'`
4. `onApprove` → `tokenizePayment(data)` 返回 **payment method nonce**
5. nonce 提交服务端 → `PaymentMethod.create` 存入 Vault,**或** 直接 `Transaction.sale`

完整代码示例(指南原样,Promise 风格等价):

```javascript
// Create a client.
braintree.client.create({
  authorization: CLIENT_AUTHORIZATION
}, function (clientErr, clientInstance) {
  if (clientErr) {
    console.error('Error creating client:', clientErr);
    return;
  }

  // Create a PayPal Checkout component.
  braintree.paypalCheckout.create({
    client: clientInstance
  }, function (paypalCheckoutErr, paypalCheckoutInstance) {
    paypalCheckoutInstance.loadPayPalSDK({
      vault: true
    }, function () {
      paypal.Buttons({
        fundingSource: paypal.FUNDING.PAYPAL,

        createBillingAgreement: function () {
          return paypalCheckoutInstance.createPayment({
            flow: 'vault', // Required

            // The following are optional params
            billingAgreementDescription: 'Your agreement description',
            enableShippingAddress: true,
            shippingAddressEditable: false,
            shippingAddressOverride: {
              recipientName: 'Scruff McGruff',
              line1: '1234 Main St.',
              line2: 'Unit 1',
              city: 'Chicago',
              countryCode: 'US',
              postalCode: '60652',
              state: 'IL',
              phone: '123.456.7890'
            }
          });
        },

        onApprove: function (data, actions) {
          return paypalCheckoutInstance.tokenizePayment(data, function (err, payload) {
            // Submit 'payload.nonce' to your server
          });
        },

        onCancel: function (data) {
          console.log('PayPal payment canceled', JSON.stringify(data, 0, 2));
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
});
```

买家完成 consent flow、弹窗关闭后,`onApprove` 内用 `paypalCheckoutInstance` tokenize PayPal 账号,成功返回 single-use payment method nonce。提交服务端后用 Braintree server SDK 调 `PaymentMethod.create` 在 Vault 中创建 PayPal 支付方式,**或**直接用 `Transaction.sale` 发起交易。

### ⚠️ 参数名坑(brainstorm 2026-09-04 记录)

指南示例在 `createPayment` 里直接写 `billingAgreementDescription: 'Your agreement description'`;但 braintree-web 3.144 API reference(`braintree-web-PayPalCheckout.md`)的 createPayment options 里 billing agreement 参数是嵌套对象 **`billingAgreementDetails: { description: '...' }`**。实现时以 API reference 为准(build 参数后 console 探针打印核对),若报参数错误再切换写法。

## Returning customer experience(扩展,本 demo 首版不做)

已 vault 的老客户可点击按钮里的 "Change payment method" 链接更换之前选的资金来源:

1. 改用 One-time Payments flow(不再用 Vault flow)
2. client token 用**带 customer ID** 生成,且该客户已有 vaulted PayPal Billing Agreement
3. 初始化 `paypalCheckout` 时 `autoSetDataUserIdToken: true`
4. `loadPayPalSDK` 可选 `dataAttributes`(如 `amount`)

## Collecting device data(官方要求提示)

从 Vault 记录发起**非定期交易(non-recurring transactions from Vault records)时,必须采集 device data**,可降低拒付率。用 `dataCollector` 组件:

```html
<script src="https://js.braintreegateway.com/web/3.145.0/js/data-collector.min.js"></script>
```

```javascript
var myDeviceData;

braintree.client.create({
  authorization: 'TOKEN',
}, function (err, clientInstance) {
  braintree.dataCollector.create({
    client: clientInstance,
  }, function (err, dataCollectorInstance) {
    if (err) return; // Handle error
    myDeviceData = dataCollectorInstance.deviceData; // 提交给服务端
  });

  // Initialize your PayPal Checkout component here
  braintree.paypalCheckout.create(/* ... */);
});
```

重置集成时调用 `dataCollectorInstance.teardown()`。

> 纯 Vault 存储(本 demo 范围)不发起交易,**不需要**采集 deviceData;留待后续「从 Vault 扣款」类 demo。

## Shipping address

Vault flow 中由 PayPal 收集收货地址(买家在 PayPal 内选/填)。若商家自己收集地址,可在服务端 `Transaction.Sale` 时传 shipping 参数(见 [Server-side guide](https://developer.paypal.com/braintree/docs/guides/paypal/server-side#shipping-addresses))。

## Country and language support

PayPal 适用于所有受支持国家的商家与 140+ 国家的买家。locale 参数见 [JavaScript PayPal client reference](https://braintree.github.io/braintree-web/3.34.0/PayPalCheckout.html#createPayment)。

## Currency presentment

Vault flow 自身**不向客户展示交易币种与金额**——商家必须在自己的结账流程(购物车页、订单确认页)中展示这些信息。[Server-Side guide](https://developer.paypal.com/braintree/docs/guides/paypal/server-side#currency-support) 列出 PayPal 交易支持的币种。

## Next page

[Next Page: Recurring Payments](https://developer.paypal.com/braintree/docs/guides/paypal/recurring-payments)

---

## 关联参考

- `braintree-paypal-client-side-javascript-v3.md` — v3 组件初始化/加载总览(loadPayPalSDK 细节)
- `braintree-web-PayPalCheckout.md` — `createPayment` / `tokenizePayment` API 参数表(3.144)
- `braintree-paypal-one-time-payments-v3.md` — 一次性支付指南(vault flow 的对偶流程)
- `braintree-paypal-checkout-with-vault-flow-v3.md` — Checkout with Vault(含 amount 的 vault 变体)
