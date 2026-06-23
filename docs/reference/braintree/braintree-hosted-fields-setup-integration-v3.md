# Setup and Integration — Braintree Hosted Fields (JavaScript v3)

> Source: https://developer.paypal.com/braintree/docs/guides/hosted-fields/setup-and-integration/javascript/v3/
> Fetched: 2026-06-18

---

## braintree.hostedFields.create

Before creating Hosted Fields, first set up the SDK and create a client instance. If you use other payment method types (e.g., PayPal), you can reuse the same client.

Pass the client to `braintree.hostedFields.create` inside the options object:

```javascript
braintree.client.create({
  authorization: 'CLIENT_AUTHORIZATION'
}, function (clientErr, clientInstance) {
  if (clientErr) {
    // Handle error in client creation
    return;
  }

  var options = {
    client: clientInstance,
    styles: {
      /* ... */
    },
    fields: {
      /* ... */
    }
  };

  braintree.hostedFields.create(options, function (hostedFieldsErr, hostedFieldsInstance) {
    if (hostedFieldsErr) {
      // Handle error in Hosted Fields creation
      return;
    }

    // Use the Hosted Fields instance here to tokenize a card
  });
});
```

The promise-based equivalent follows the same pattern.

---

## Basic Integration

To start using Hosted Fields, create a basic HTML checkout form. You define `<div>` containers in place of the `<input>` elements that would normally make up the credit card input fields — card number, expiration date, and CVV.

> **Note:** Depending on your AVS settings, you may also want to include a postal/ZIP code field for later use in server-side Transaction calls.

### Sample Form

```html
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8">
    <title>Checkout</title>
  </head>
  <body>
    <form action="/" id="my-sample-form" method="post">
      <label for="card-number">Card Number</label>
      <div id="card-number"></div>

      <label for="cvv">CVV</label>
      <div id="cvv"></div>

      <label for="expiration-date">Expiration Date</label>
      <div id="expiration-date"></div>

      <input type="submit" value="Pay" disabled />
    </form>

    <script src="https://js.braintreegateway.com/web/3.143.0/js/client.min.js"></script>
    <script src="https://js.braintreegateway.com/web/3.143.0/js/hosted-fields.min.js"></script>
    <script>
      var form = document.querySelector('#my-sample-form');
      var submit = document.querySelector('input[type="submit"]');

      braintree.client.create({
        authorization: 'CLIENT_AUTHORIZATION'
      }, function (clientErr, clientInstance) {
        if (clientErr) {
          console.error(clientErr);
          return;
        }

        // This example shows Hosted Fields, but you can also use this
        // client instance to create additional components here, such as
        // PayPal or Data Collector.

        braintree.hostedFields.create({
          client: clientInstance,
          styles: {
            'input': {
              'font-size': '14px'
            },
            'input.invalid': {
              'color': 'red'
            },
            'input.valid': {
              'color': 'green'
            }
          },
          fields: {
            number: {
              container: '#card-number',
              placeholder: '4111 1111 1111 1111'
            },
            cvv: {
              container: '#cvv',
              placeholder: '123'
            },
            expirationDate: {
              container: '#expiration-date',
              placeholder: '10/2022'
            }
          }
        }, function (hostedFieldsErr, hostedFieldsInstance) {
          if (hostedFieldsErr) {
            console.error(hostedFieldsErr);
            return;
          }

          submit.removeAttribute('disabled');

          form.addEventListener('submit', function (event) {
            event.preventDefault();

            hostedFieldsInstance.tokenize(function (tokenizeErr, payload) {
              if (tokenizeErr) {
                console.error(tokenizeErr);
                return;
              }

              // If this was a real integration, this is where you would
              // send the nonce to your server.
              console.log('Got a nonce: ' + payload.nonce);
            });
          }, false);
        });
      });
    </script>
  </body>
</html>
```

### How the Flow Works

1. The customer submits the form.
2. Hosted Fields securely collects and attempts to tokenize the card details.
3. If tokenization succeeds, the callback receives a **nonce**.
4. Send this nonce to your server, where you can use it to make a transaction.
5. If you want to store the card in your Vault, Braintree **strongly recommends** verifying the card while vaulting.

### Error Handling

If tokenization fails, you receive a `BraintreeError` with pertinent details. For a detailed example of handling tokenization errors, see the client reference.

---

## Customization

All Hosted Fields configuration options are documented in the JavaScript reference.

### Available Fields Configuration

The `fields` object in the options supports these keys:

| Field | Description |
|-------|-------------|
| `number` | Credit card number field |
| `cvv` | Card verification value |
| `expirationDate` | Combined expiration month/year |
| `expirationMonth` | Expiration month only |
| `expirationYear` | Expiration year only |
| `postalCode` | Billing postal/ZIP code |

Each field requires:
- **`container`** — A CSS selector string referencing the `<div>` element
- **`placeholder`** (optional) — Placeholder text shown inside the iframe

### Styles Configuration

The `styles` object uses CSS-like selectors to style the input elements within the Hosted Fields iframes:

| Selector | Description |
|----------|-------------|
| `input` | Applies to all input states |
| `input.invalid` | Applied when field validation fails |
| `input.valid` | Applied when field validation succeeds |

---

## SDK Version

The example loads version **3.143.0** of the Braintree web SDK:

- `https://js.braintreegateway.com/web/3.143.0/js/client.min.js`
- `https://js.braintreegateway.com/web/3.143.0/js/hosted-fields.min.js`

---

## See Also

- [JavaScript Client SDK guide](https://developer.paypal.com/braintree/docs/guides/client-sdk/setup)
- [Hosted Fields reference docs](https://braintree.github.io/braintree-web/current/index.html)
