# braintree-web/hosted-fields Module Reference

> Source: https://braintree.github.io/braintree-web/current/module-braintree-web_hosted-fields.html
> Fetched: 2026-06-18

---

## Overview

This module provides a `create` factory method and static utility method, plus the `HostedFields` class.

---

## Static Members

### `VERSION` : `string`

The current version of the SDK, e.g., `3.143.0`.

---

## Static Methods

### `.create(options, [callback])` → `void`

Creates a new Hosted Fields component instance.

#### Options Properties

| Property | Type | Attributes | Default | Description |
|----------|------|------------|---------|-------------|
| `client` | `Client` | optional | — | A `Client` instance |
| `authorization` | `string` | optional | — | A tokenizationKey or clientToken (alternative to `client`) |
| `fields` | `fieldOptions` | required | — | Configuration for each field |
| `styles` | `styleOptions` | optional | — | Styles applied to each field |
| `preventAutofill` | `boolean` | optional | `false` | When true, browsers will not prompt autofill |
| `binVerificationLength` | `number` | optional | `6` | Digits for BIN verification; must be 6 or 8 |
| `sessionId` | `string` | optional | — | For associating SDK events with an external ID |

**Example — Basic setup:**

```javascript
braintree.hostedFields.create({
  client: clientInstance,
  styles: {
    'input': {
      'font-size': '16pt',
      'color': '#3A3A3A'
    },
    '.number': {
      'font-family': 'monospace'
    },
    '.valid': {
      'color': 'green'
    }
  },
  fields: {
    number: {
      container: '#card-number'
    },
    cvv: {
      container: '#cvv',
      placeholder: '•••'
    },
    expirationDate: {
      container: '#expiration-date'
    }
  }
}, callback);
```

**Example — With cardholder name:**

```javascript
braintree.hostedFields.create({
  client: clientInstance,
  fields: {
    number: {
      container: '#card-number'
    },
    cardholderName: {
      container: '#cardholder-name'
    },
    cvv: {
      container: '#cvv',
    },
    expirationDate: {
      container: '#expiration-date'
    }
  }
}, callback);
```

**Example — Applying styles with class names:**

```html
<style>
  .braintree-input-class { color: black; }
  .braintree-valid-class { color: green; }
  .braintree-invalid-class { color: red; }
</style>
```

```javascript
braintree.hostedFields.create({
  client: clientInstance,
  styles: {
    'input': 'braintree-input-class',
    '.invalid': 'braintree-invalid-class',
    '.valid': {
      color: green;
    }
  },
  fields: {
    number: { container: '#card-number' },
    // etc...
  }
}, callback);
```

**Example — Right-to-left language support:**

```javascript
braintree.hostedFields.create({
  client: clientInstance,
  styles: {
    'input': { direction: 'rtl' },
  },
  fields: {
    number: {
      container: '#card-number',
      formatInput: false
    },
    cvv: { container: '#cvv', placeholder: '•••' },
    expirationDate: { container: '#expiration-date', type: 'month' }
  }
}, callback);
```

> Credit card formatting is not currently supported with RTL languages, so we need to turn it off for the number input.

**Example — CVV-only tokenization:**

```javascript
braintree.hostedFields.create({
  client: clientInstance,
  fields: {
    cvv: { container: '#cvv', placeholder: '•••' }
  }
}, callback);
```

**Example — Prefilled expiration date:**

```javascript
braintree.hostedFields.create({
  client: clientInstance,
  fields: {
    expirationMonth: {
      container: '#expiration-month',
      prefill: '09'
    },
    expirationYear: {
      container: '#expiration-year',
      prefill: '2017'
    }
  }
}, callback);
```

**Example — Supported card brands:**

```javascript
braintree.hostedFields.create({
  client: clientInstance,
  fields: {
    number: {
      container: '#card-number',
      supportedCardBrands: {
        visa: false,
        'diners-club': true
      }
    },
    cvv: { container: '#cvv', placeholder: '•••' },
    expirationDate: { container: '#expiration-date', type: 'month' }
  },
}, callback);
```

**Example — 8-digit BIN support:**

```javascript
braintree.hostedFields.create({
  client: clientInstance,
  binVerificationLength: 8,
  fields: {
    number: { container: '#card-number' },
    cvv: { container: '#cvv', placeholder: '•••' },
    expirationDate: { container: '#expiration-date' }
  }
}, function(err, hostedFieldsInstance) {
  hostedFieldsInstance.on('binAvailable', function(event) {
    console.log('BIN:', event.bin);
  });
});
```

---

### `.supportsInputFormatting()` → `Boolean`

Returns `false` if input formatting will be automatically disabled due to browser incompatibility; otherwise `true`.

**Example — Conditional split expiration inputs:**

```javascript
var canFormat = braintree.hostedFields.supportsInputFormatting();
var fields = {
  number: { container: '#card-number' },
  cvv: { container: '#cvv' }
};

if (canFormat) {
  fields.expirationDate = { selection: '#expiration-date' };
} else {
  fields.expirationMonth = { selection: '#expiration-month' };
  fields.expirationYear = { selection: '#expiration-year' };
}

braintree.hostedFields.create({ client: clientInstance, fields: fields }, callback);
```

---

## Type Definitions

### `~field` : `object`

| Name | Type | Attributes | Default | Description |
|------|------|------------|---------|-------------|
| `selector` | `string` | — | — | **Deprecated.** Alias for `container`. |
| `container` | `string\|HTMLElement` | — | — | DOM node or CSS selector for the hosted field |
| `placeholder` | `string` | optional | — | `placeholder` attribute of the input |
| `type` | `string` | optional | — | `type` attribute (e.g., `"password"` to mask CVV) |
| `iframeTitle` | `string` | optional | — | Title for the iframe |
| `internalLabel` | `string` | optional | — | Hidden label for screen readers |
| `formatInput` | `boolean` | optional | `true` | Enable/disable automatic formatting |
| `maskInput` | `object\|boolean` | optional | `false` | Enable input masking. `{ character: '•', showLastFour: false }` |
| `select` | `object\|boolean` | optional | — | Makes field a `<select>` (only `expirationMonth`/`expirationYear`) |
| `maxCardLength` | `number` | optional | — | Limit card number length (number field only) |
| `maxlength` | `number` | optional | — | `maxlength` attribute (CVV & postal code only) |
| `minlength` | `number` | optional | `3` | `minlength` attribute |
| `prefill` | `string` | optional | — | Prefill the field |
| `rejectUnsupportedCards` | `boolean` | optional | `false` | **Deprecated** — use `supportedCardBrands` |
| `supportedCardBrands` | `object` | optional | — | Pass `'card-brand-id': true/false` |

Valid card brand IDs: `visa`, `mastercard`, `american-express`, `diners-club`, `discover`, `jcb`, `union-pay`, `maestro`, `elo`, `mir`, `hiper`, `hipercard`

---

### `~fieldOptions` : `object`

| Name | Type | Attributes | Description |
|------|------|------------|-------------|
| `number` | `field` | optional | Card number field |
| `expirationDate` | `field` | optional | Combined MM/YYYY — do not use with `expirationMonth`/`expirationYear` |
| `expirationMonth` | `field` | optional | Month in MM format — use with `expirationYear` |
| `expirationYear` | `field` | optional | Year in YYYY or YY format — use with `expirationMonth` |
| `cvv` | `field` | optional | 3- or 4-digit CVV |
| `postalCode` | `field` | optional | Postal or region code field |
| `cardholderName` | `field` | optional | Cardholder name field |

---

### `~styleOptions` : `object`

CSS styles applied to each hosted field. Class name strings (from your stylesheet) or inline style objects are supported.

**Supported CSS Properties:**

```
appearance, box-shadow, color, direction, font-family, font-size-adjust, font-size,
font-stretch, font-style, font-variant-alternates, font-variant-caps,
font-variant-east-asian, font-variant-ligatures, font-variant-numeric, font-variant,
font-weight, font, letter-spacing, line-height, opacity, outline, margin,
margin-top/right/bottom/left, padding, padding-top/right/bottom/left, text-align,
text-shadow, transition, -moz-appearance, -moz-box-shadow, -moz-osx-font-smoothing,
-moz-tap-highlight-color, -moz-transition, -webkit-appearance, -webkit-box-shadow,
-webkit-font-smoothing, -webkit-tap-highlight-color, -webkit-transition
```
