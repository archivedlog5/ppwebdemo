---
title: Apple Pay
slug: /articles/guides/payment-methods/apple-pay/
createTime: "2025-04-01T22:01:12.564Z"
updateTime: "2025-07-16T15:51:01.131Z"
---

# Apple Pay

Apple Pay allows customers to make secure purchases using a credit or debit card associated with a supported Apple mobile device. Businesses can accept Apple Pay on newer versions of iOS and Safari, making it quick and easy for customers to buy on both mobile and the web.

Behind the scenes, Apple uses a tokenization service and encrypts the customer's card number, assigning it a device-specific identifier called a DPAN. Braintree and the processing banks then use this DPAN in place of the real card number to securely handle transactions.

## Availability

Where your business is located dictates your ability to accept Apple Pay. Most merchants based in the following regions – contingent on their processing settings – can accept Apple Pay transactions from [eligible customers](#customer-availability) with the indicated card types:

- APAC - Visa, Mastercard, American Express\*
- Australia - Visa, Mastercard, American Express\*
- Canada - Visa, Mastercard, American Express\*
- Europe - Visa, Mastercard, American Express\*
- New Zealand - Visa, Mastercard, American Express\*
- United States - Visa, Mastercard, American Express, Discover

\*To be eligible to accept Apple Pay with American Express in this region, you must be processing with your own Amex account.

If you are unsure of your setup, [contact us](/braintree/help/acceptPaymentTypes) for assistance.

### Customer availability

#### Device requirements

To pay with Apple Pay, customers must have devices with the following specifications.

For in-app purchases:

- iOS 8+
- Touch ID or Face ID

For mobile web purchases:

- iOS 10+
- Touch ID or Face ID

For desktop web purchases:

- An iPhone, iPad, Apple Watch, or Mac that can authorize the payment
- macOS Sierra 10.12+
- Safari.With the[latest Apple Pay SDK](http://applepay.cdn-apple.com/jsapi/1.latest/apple-pay-sdk.js), customers can also pay using non-Safari browsers.

#### iframe support

PayPal also provides iframe support for ApplePay. To use ApplePay within an iframe:

- The iframe tag must have the attributeallow="payment".
- The parent domain hosting the iframe needs to have it's domain validated by following the usual process with PayPal

#### Location requirements

At this time, our eligible merchants can accept Apple Pay from customers in all countries and regions supported by Apple Pay. For a complete list of locations where customers can pay with Apple Pay, [see Apple's documentation](https://www.apple.com/ios/feature-availability/#apple-pay).

**IMPORTANT**
Apple's documentation only identifies the countries where customers can pay with this payment method. To accept Apple Pay, merchants must be domiciled in a country that is [eligible to onboard with Braintree](https://www.braintreepayments.com/country-selection) and [compatible with Apple Pay](#availability).

## Processing

Apple Pay transactions process and settle just like credit card transactions, but can be identified in the Control Panel by their unique payment type logo.

### Fees

There are no additional fees for processing Apple Pay transactions – pricing for Apple Pay is the same as your other credit card transactions.

### Disputes

Chargebacks, retrievals, and pre-arbitrations on Apple Pay transactions behave in the same way as your credit card disputes, and should be responded to according to your merchant account setup. If you’re unsure how to handle a dispute, [contact our Disputes team](/braintree/help/ChargebackDisputeInfo).

### Liability Shift

Apple Pay supports liability shift for all the major networks (Mastercard, Discover and Amex) with the following exceptions:

- For Visa, liability shift is supported globally for devices running iOS 16.2 and above.

- For Visa, liability shift support is only available for cards issued in Europe for devices running on versions below iOS 16.2.

### Fraud tools

Apple uses a tokenization system to encrypt card information and reduce the risk of fraud. As a result, our [Basic Fraud Tools](/braintree/articles/guides/fraud-tools/basic/overview) are not compatible with Apple Pay.

We do still recommend collecting and passing billing address information, at miniumum billing postal code, and passing that billing postal code with all Apple Pay transactions as a best practice.

Apple Pay transactions are compatible with our [Premium Fraud Management Tools](/braintree/articles/guides/fraud-tools/premium/overview).

### Recurring billing and vaulting

Apple Pay cards can be vaulted and used for [recurring billing](/braintree/articles/guides/recurring-billing/overview) and split shipment transactions.

Vaulting Apple Pay cards should only be used when the customer consents to future merchant-initiated transactions during checkout. It should not be used for future transactions where the customer is present and available to authorize payments during the time of transaction; doing so will result in declines and is not recommended.

## Setup

Before getting started, you'll need to work with us and Apple to configure your Apple Pay certificates and Merchant IDs. Then you can complete your client (iOS and/or JavaScript v3) and server integrations. Full instructions are available in our [developer docs](/braintree/docs/guides/apple-pay/overview).

### Certificate renewal

If you integrate with Apple Pay using our iOS client SDK, you will be required to configure an Apple Pay certificate before completing your integration. This certificate expires after 25 months and must be kept up-to-date to avoid any disruptions in your processing. For full instructions on how to generate a new certificate and upload it to the Control Panel, see our [developer docs](/braintree/docs/guides/apple-pay/configuration/#certificate-renewal).
