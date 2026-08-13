---
title: Checkout with Vault
slug: /docs/guides/paypal/checkout-with-vault/javascript/v3/
createTime: "2025-04-02T01:28:53.320Z"
updateTime: "2026-02-03T11:55:50.315Z"
---

# Checkout with Vault

Checkout with Vault is a one-time PayPal Checkout experience that includes vaulting capabilities. It automatically creates a PayPal Billing Agreement and stores a customer's PayPal account in the Braintree Vault, allowing you to charge the account in the future without requiring your customer to re-authenticate with PayPal and choose a payment method within their wallet.

**NOTE**
If you are integrating [Pay Later offers](/braintree/docs/guides/paypal/pay-later-offers) , you'll need to render the Pay Later button in addition to the PayPal button.

Checkout with Vault supports the following features:

- Select or add shipping addresses to the PayPal account
- Select or add funding instruments to the PayPal account
- Two-factor authentication support (currently only for US, UK, CA, DE, AT, and AU)
- Allow authorization from the customer to store the PayPal wallet in the Vault

Typical use cases for the Checkout with Vault flow are similar to those of [One-time Payments](/braintree/docs/guides/paypal/checkout-with-paypal), but with the added benefit of storing the PayPal Wallet to reduce friction when the customer returns for a repeat purchase. Common use cases include:

- Checkout from Cart or Product pages
- Checkout page replacement
- As a payment source

## Invoking the Checkout with Vault flow

To request a Checkout with Vault payment, set flow to checkout, requestBillingAgreement to true and include amount and currency options in your createPayment call. The value of currency must match the value passed into loadPayPalSDK. If intent is used, the value must match in both loadPayPalSDK and createPayment.

Additional options to include:

- billingAgreementDetails.description : description of the billing agreement to display to the customer

- Use a createOrder function to create the payment resource:

- Use the onShippingChange function from the PayPal JavaScript SDK setup method to [listen for shipping changes](https://developer.paypal.com/sdk/js/reference/#onshippingchange) that occur within the PayPal pop-up. Use the updatePayment [function](https://braintree.github.io/braintree-web/3.90.0/PayPalCheckout.html#updatePayment), part of the Braintree JS SDK's paypalCheckoutInstance, to update the PayPal checkout flow with modified order line items or shipping options. Note that updatePayment replaces the use of actions.order.patch.

- Use the paypalCheckoutInstance in the onApprove function of the PayPal JS SDK setup method to [tokenize the PayPal account](/braintree/docs/guides/paypal/client-side/javascript/v3#initialize-components). After the customer completes the consent flow and the PayPal pop-up closes, successful tokenization will return a payment method single-use token.

- Send the single-use token to your server and use a Braintree server SDK to call Transaction.sale to create a transaction. When creating a Transaction.sale using a single-use token from the Checkout with Vault flow, the result will contain a PayPal details object with an implicitlyVaultedPaymentMethodToken property. You can then [associate this payment method token with your customer](/braintree/docs/reference/request/customer/update#update-default-payment-method) for future transactions.

## Returning customer

**NOTE**
If you are integrating Pay Later offers, this step is mandatory as it allows returning consumers to choose a Pay Later offer should they see PayPal Pay Later Messaging in their shopping experience. It is also mandatory to render the Pay Later button in addition to the PayPal button for the Returning customer experience.

To enable Pay Later offers in your Checkout with Vault integration, reach out to your PayPal account manager or [contact us](/braintree/help?issue=acceptPaymentTypes).

Enabling this option gives a returning customer who has previously stored the PayPal Wallet within the Vault, the flexibility to change the payment method that they had previously selected within the PayPal Wallet.

Customers can choose to change the payment method by clicking on the PayPal button and clicking the link Change payment method. If they do not want to do so they can select the PayPal button and continue with the transaction.

The PayPal button can be rendered as a Change payment method button for vaulted customers.

- Be sure to use the[One-time Payments flow](/braintree/docs/guides/paypal/checkout-with-paypal)instead of the Checkout with Vault flow
- Use a[client token generated with a customer ID](/braintree/docs/reference/request/client-token/generate#customer_id)that has a vaulted PayPal Billing Agreement when initializing the Braintree client instance
- SetautoSetDataUserIdToken: truewhen initializing the Braintree PayPal Checkout instance
- Optionally set additionaldataAttributes, such as data-page-type, when using the Braintree PayPal Checkout instance to load the PayPal SDK. For details, see the[PayPal docs](https://developer.paypal.com/docs/regional/th/checkout/reference/customize-sdk/#link-scriptparameters).

## Country support

PayPal is available to merchants in [all countries that we support](https://www.braintreepayments.com/country-selection) and to customers in 140+ countries. Ensure you are using a locale code as outlined in our [JavaScript Paypal client reference](/braintree/docs/reference/client-reference/javascript/v2/paypal#createPayment).

## Currency presentment

The currency of the transaction is presented to the customer in the Checkout with Vault flow. We support [all currencies that PayPal REST APIs support](https://developer.paypal.com/docs/integration/direct/rest/currency-codes/#paypal-account-payments).

See the [server-side section](/braintree/docs/guides/paypal/server-side#currency-support) for details on charging a transaction in a specific currency.

[Next Page: Pay Later Offers](/braintree/docs/guides/paypal/pay-later-offers)
