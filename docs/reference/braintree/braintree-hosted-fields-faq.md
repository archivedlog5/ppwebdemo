---
title: Troubleshooting and FAQ
slug: /docs/guides/hosted-fields/faq/javascript/v3/
createTime: '2025-04-01T22:03:03.811Z'
updateTime: '2025-04-01T22:03:03.858Z'
---



# Troubleshooting and FAQ


#### Can I verify the CVV when a customer uses or updates a vaulted card?

Set up Hosted Fields as you normally would, but this time, only specify cvv in the [top-level options](https://braintree.github.io/braintree-web/3.92.1/module-braintree-web_hosted-fields.html#.create) :


### Callback
```javascript

// ...
braintree.hostedFields.create({
  // ...
  fields: {
    cvv: { container: '#cvv' }
  }
}, /* ... */);

```

### Promise
```javascript

// ...
braintree.hostedFields.create({
  // ...
  fields: {
    cvv: { container: '#cvv' }
  }
});

```
Upon tokenization, Hosted Fields will produce the`nonce_from_the_client`as it normally does, though the nonce data will include only a CVV value. Use this`nonce_from_the_client`in conjunction with`the_payment_method_token`representing your customer's card to validate it.To transact with a CVV-only nonce, see the [Transaction.Sale()examples](/braintree/docs/reference/request/transaction/sale#using-a-cvv-only-nonce).


#### Why are media queries not being applied inside the frames?

Media queries are injected as-is into the hosted fields. This means that any media queries will use the iframe viewport as their reference instead of the parent page.


#### Can I use a dropdown (&lt;select&gt;) for a field?

You can use dropdowns for expiration month and expiration year fields.


### Callback
```javascript

// ...

braintree.hostedFields.create({
  // ...
  fields: {
    // ...
    expirationMonth: {
      container: '#expiration-month',
      placeholder: 'Expiration month',
      select: {
        options: [
          '01 - January',
          '02 - February',
          '03 - March',
          '04 - April',
          '05 - May',
          '06 - June',
          '07 - July',
          '08 - August',
          '09 - September',
          '10 - October',
          '11 - November',
          '12 - December'
        ]
      }
    },
    expirationYear: {
      container: '#expiration-year',
      placeholder: 'Expiration year',
      select: true
    }
  }
}, /* ... */);

```

### Promise
```javascript

// ...

braintree.hostedFields.create({
  // ...
  fields: {
    // ...
    expirationMonth: {
      container: '#expiration-month',
      placeholder: 'Expiration month',
      select: {
        options: [
          '01 - January',
          '02 - February',
          '03 - March',
          '04 - April',
          '05 - May',
          '06 - June',
          '07 - July',
          '08 - August',
          '09 - September',
          '10 - October',
          '11 - November',
          '12 - December'
        ]
      }
    },
    expirationYear: {
      container: '#expiration-year',
      placeholder: 'Expiration year',
      select: true
    }
  }
});

```

#### Why do I need to use&lt;div&gt;elements in my form?

Hosted Fields provides synthetic input elements inside of iframes on your page. Using a &lt;div&gt; as opposed to an &lt;input&gt; allows us to inject iframes with limited side-effects.


#### Why does my field not look like a normal&lt;input&gt;?

Any styles applied to a &lt;div&gt; on your page will also be applied to your Hosted Fields. You might want to try adding a height or border value to your CSS to make each &lt;div&gt; look more like an &lt;input&gt;. For additional styling ideas, check out our [Hosted Fields examples](/braintree/docs/guides/hosted-fields/examples).


#### On iOS, why does clicking a label not focus the field?

Clicking on a &lt;label&gt; will still focus the input as usual on all browsers, except for iOS where we disable its buggy behavior.


## Frequent errors


#### Selector does not reference a valid DOM node

Hosted Fields requires valid CSS2 selectors or DOM nodes for each field declaration.


### Callback
```javascript

// ...
braintree.hostedFields.create({
  // ...
  fields: {
    number: { container: '#number' },
    expirationDate: { container: '#expiration-date' }
  }
}, /* ... */);

```

### Promise
```javascript

// ...
braintree.hostedFields.create({
  // ...
  fields: {
    number: { container: '#number' },
    expirationDate: { container: '#expiration-date' }
  }
});

```

#### Hosted Fields may exhibit unexpected behavior when testing in sites such as CodePen, JS Bin, JSFiddle and others

These sites are known to use [aggressive sandboxing for their iframes](http://blog.codepen.io/2014/02/17/can-iframes-annoying-free/) (not a bad thing), which can potentially restrict many functions of Hosted Fields.

We recommend testing your integration outside of these JS sandbox sites to see if the unwanted behavior persists.

[Next Page: Examples](/braintree/docs/guides/hosted-fields/examples)