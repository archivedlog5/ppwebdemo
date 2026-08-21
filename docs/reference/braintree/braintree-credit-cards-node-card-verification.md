---
title: Server-Side Implementation
slug: /docs/guides/credit-cards/server-side/node/
createTime: "2025-04-02T02:07:52.754Z"
updateTime: "2025-04-02T02:07:52.835Z"
---

# Server-Side Implementation

**NOTIFICATION**
[Click here](/braintree/graphql/integration_guides/credit_cards/) to view the server-side implementation using GraphQL.

## Creating transactions

Using [`Transaction:Sale`](/braintree/docs/reference/request/transaction/sale) is the simplest way to create a credit card transaction.

You can create a transaction with just an [`amount`](/braintree/docs/reference/request/transaction/sale/node#amount) and a [`paymentMethodNonce`](/braintree/docs/reference/request/transaction/sale/node#payment_method_nonce) relayed from your client and immediately submit it for settlement.

[Collect device data](/braintree/docs/guides/premium-fraud-management-tools/client-side) from the client and include the `deviceDataFromTheClient` in the transaction.

### Callback

```javascript
gateway.transaction.sale(
  {
    amount: "10.00",
    paymentMethodNonce: nonceFromTheClient,
    deviceData: deviceDataFromTheClient,
    options: {
      submitForSettlement: true,
    },
  },
  (err, result) => {
    if (result.success) {
      // See result.transaction for details
    } else {
      // Handle errors
    }
  },
);
```

### Promise

```javascript
gateway.transaction
  .sale({
    amount: "10.00",
    paymentMethodNonce: nonceFromTheClient,
    deviceData: deviceDataFromTheClient,
    options: {
      submitForSettlement: true,
    },
  })
  .then((result) => {
    if (result.success) {
      // See result.transaction for details
    } else {
      // Handle errors
    }
  });
```

If you want to[create a new payment method in the Vault upon a successful transaction](/braintree/docs/reference/request/transaction/sale/node#storing-in-vault), use the[`options.storeInVaultOnSuccess`](/braintree/docs/reference/request/transaction/sale/node#options-store_in_vault_on_success)option. If a`customerId`is not included, a new customer will be created.

## Card verification

When a payment method is a credit or debit card, you can use card verification to verify that the card data matches a valid, open account before storing or updating it in the Vault.

Braintree strongly recommends verifying all cards before they are stored in your Vault by [enabling card verification in the Control Panel](/braintree/articles/control-panel/vault/card-verification#enabling-card-verification).

If you do not want to verify all cards by default, you can run one-time requests using [`options.verifyCard`](https://developer.paypal.com/braintree/docs/reference/request/payment-method/create/node#options-verify_card) when:

- [Creating a payment method](/braintree/docs/reference/request/payment-method/create/node#card-verification)
- [Updating a payment method](/braintree/docs/reference/request/payment-method/update/node#card-verification)
- [Creating a customer](/braintree/docs/reference/request/customer/create/node#card-verification)
- [Updating a customer](/braintree/docs/reference/request/customer/update/node#card-verification)

In both cases, the gateway verifies cards by running either a $0 or $1 authorization and then automatically voiding it. If you'd like, you can specify a different[`options.verificationAmount`](/braintree/docs/reference/request/payment-method/create/node#options-verification_amount)to use for the authorization.

### Callback

```javascript
gateway.paymentMethod.create(
  {
    customerId: "theCustomerId",
    paymentMethodNonce: nonceFromTheClient,
    options: {
      verifyCard: true,
      verificationMerchantAccountId: "theMerchantAccountId",
      verificationAmount: "2.00",
    },
  },
  (err, result) => {},
);
```

### Promise

```javascript
gateway.paymentMethod
  .create({
    customerId: "theCustomerId",
    paymentMethodNonce: nonceFromTheClient,
    options: {
      verifyCard: true,
      verificationMerchantAccountId: "theMerchantAccountId",
      verificationAmount: "2.00",
    },
  })
  .then((result) => {});
```

**IMPORTANT**
If you are using our Premium Fraud Management Tools, we strongly recommend passing [`deviceData`](/braintree/docs/guides/premium-fraud-management-tools/server-side/node#using-device-data) each time you verify a card.

### Verification results

If verification was successful, the result will contain a[`CreditCard`](/braintree/docs/reference/response/credit-card)response object, which will contain a[`CreditCardVerification`](/braintree/docs/reference/response/credit-card-verification)response object.

### Node

```javascript
gateway.paymentMethod.create(
  {
    customerId: "theCustomerId",
    paymentMethodNonce: nonceFromTheClient,
    options: {
      verifyCard: true,
    },
  },
  (err, result) => {
    if (result.success) {
      verification = result.paymentMethod.verification;
    }
  },
);
```

Otherwise, you'll receive a[`CreditCardVerification`](/braintree/docs/reference/response/credit-card-verification)response object directly on a[`Customer`](/braintree/docs/reference/response/customer)or[`PaymentMethod`](/braintree/docs/reference/response/payment-method)result. This occurs if:

- A verification ran, and
- It was returned with a[`status`](/braintree/docs/reference/response/credit-card-verification/node#status)of`processorDeclined`or`gatewayRejected`

#### Reasons for unsuccessful verification results

You can check the[`processorResponseCode`](/braintree/docs/reference/response/credit-card-verification/node#processor_response_code)and[`processorResponseText`](/braintree/docs/reference/response/credit-card-verification/node#processor_response_text)for the specific reason that a verification was`processorDeclined`

### Callback

```javascript
gateway.paymentMethod.create(
  {
    customerId: "the_customer_id",
    paymentMethodNonce: nonceFromTheClient,
    options: {
      verifyCard: true,
    },
  },
  (err, result) => {
    result.success; // false
    result.verification.status; // "processor_declined"
    result.verification.processorResponseType; // "soft_declined"
    result.verification.processorResponseCode; // "2000"
    result.verification.processorResponseText; // "Do Not Honor"
  },
);
```

### Promise

```javascript
gateway.paymentMethod
  .create({
    customerId: "the_customer_id",
    paymentMethodNonce: nonceFromTheClient,
    options: {
      verifyCard: true,
    },
  })
  .then((result) => {
    result.success; // false
    result.verification.status; // "processor_declined"
    result.verification.processorResponseType; // "soft_declined"
    result.verification.processorResponseCode; // "2000"
    result.verification.processorResponseText; // "Do Not Honor"
  });
```

If the status is`gatewayRejected`, you can check the[`gatewayRejectionReason`](/braintree/docs/reference/response/credit-card-verification/node#gateway_rejection_reason)for the specific reason.[Learn more about gateway rejections.](/braintree/articles/control-panel/transactions/gateway-rejections)

### Node

```javascript
result.success; // false
result.verification.status; // "gateway_rejected"
result.verification.gatewayRejectionReason; // "cvv"
```

### Verifications on sub-merchant accounts

For those using[Braintree Marketplace](/braintree/docs/guides/braintree-marketplace/overview), verifications can't be done using sub-merchant accounts. See[Braintree Marketplace Verifications](/braintree/docs/guides/braintree-marketplace/create/node#verifications)for more details.

## See Also

- [Creating transactions](/braintree/docs/guides/transactions)
- [Creating and updating customers](/braintree/docs/guides/customers)
- [Creating and updating payment methods](/braintree/docs/guides/payment-methods)
- [Credit card verification](/braintree/docs/reference/response/credit-card-verification)
- [Verifying cards with Hosted Fields](/braintree/docs/guides/hosted-fields/faq)
