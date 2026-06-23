---
title: Overview
slug: /docs/guides/hosted-fields/overview/javascript/v3/
createTime: '2025-04-01T22:10:44.755Z'
updateTime: '2026-01-05T10:44:45.534Z'
---



# Overview

In order to be eligible for the easiest level of PCI compliance - [SAQ A](https://www.pcisecuritystandards.org/pci_security/completing_self_assessment) - certain payment fields on the checkout page must be hosted securely. This requires you to host the information on an external payment gateway's domain and present the fields to your users in a frame or with a redirect.

Our Hosted Fields solution accomplishes this by rendering an iframe to handle input of the following payment fields on your checkout page:


- Card number
- CVV
- Expiration date
- Postal code

This provides you with the ability to customize the look and feel of your web page while ensuring that you are compliant with PCI requirements.


## Demo

Here's an example of a configured Hosted Fields integration. Hosted Fields is incredibly flexible and can be styled an infinite number of ways.

[See more examples of Hosted Fields integrations.](/braintree/docs/guides/hosted-fields/examples/javascript/v3)

See the Pen Hosted Fields is built for merchants who want SAQ A eligibility and control over the styling and layout of their page. If you are looking for a quicker way to start accepting payments and are not concerned with customizability, see our [Drop-in integration](/braintree/docs/guides/drop-in/overview).


## Hosted Fields vs. Drop-in

Here's a general overview of the differences between Hosted Fields and the [Drop-in](/braintree/docs/guides/drop-in/overview) integration.

| **Hosted Fields** | ****[Drop-in](/braintree/docs/guides/drop-in/overview) |
| - SAQ A PCI compliant
- Create your own payment form using your existing styles and layout
- Customize the behavior and experience of your checkout
- Use alongside the[PayPal Checkout component](/braintree/docs/guides/paypal/client-side/javascript/v3)to accept PayPal
- Use alongside the[Payment Request component](/braintree/docs/guides/payment-request/overview)to accept cards when the Payment Request API isn't supported | - SAQ A PCI compliant
- Fastest way to integrate with Braintree
- Allows customization of UI with custom CSS
- Supports[23 languages](https://github.com/braintree/braintree-web-drop-in/tree/master/src/translations)
- Includes PayPal button**¹** |
| **¹**When[enabled in your Control Panel](/braintree/articles/guides/payment-methods/paypal/setup-guide#enter-your-paypal-credentials-in-the-braintree-control-panel)and[configured in Drop-in](/braintree/docs/guides/drop-in/overview). |


## Browser support

Learn more about [browser support for v3 of our JavaScript SDK](https://braintree.github.io/braintree-web/current/).


## Notice of Collection

PayPal is a data controller and Business for the provision of the payment processing services. In order to satisfy PayPal’s transparency obligations to be known to buyers, you must include the below languages in your own privacy notice, which must be presented to the buyers at or before the point of collection:

We use PayPal for payments and other services. If you wish to use one of these services and pay on our website, PayPal may collect the personal data you provide, such as payment and other identifying information. PayPal uses this information to operate and improve the services it provides to us and others, including for fraud detection, harm and loss prevention, authentication, analytics related to the performance of its services, and to comply with applicable legal requirements. The processing of this information will be subject to PayPal’s privacy policy at [https://www.paypal.com/us/legalhub/privacy-full](https://www.paypal.com/us/legalhub/privacy-full).

[Next Page: Setup and Integration](/braintree/docs/guides/hosted-fields/setup-and-integration)