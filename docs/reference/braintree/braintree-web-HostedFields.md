# HostedFields Class Reference

> Source: https://braintree.github.io/braintree-web/current/HostedFields.html
> Fetched: 2026-06-18

---

## Overview

**HostedFields** represents a Hosted Fields component created via `braintree-web/hosted-fields.create`. Instances provide methods for interacting with input fields inside Hosted Fields' iframes.

---

## Constructor

### `new HostedFields(options)`

**Do not use this constructor directly.** Use `braintree-web.hosted-fields.create` instead.

| Parameter | Type | Description |
|-----------|------|-------------|
| `options` | `object` | The Hosted Fields create options |

---

## Methods

### `addClass(field, classname, callback?)` → `Promise | void`

Adds a CSS class to a field.

```javascript
hostedFieldsInstance.addClass('number', 'custom-class', function (addClassErr) {
  if (addClassErr) { console.error(addClassErr); }
});
```

---

### `clear(field, callback?)` → `Promise | void`

Clears the value of a field.

```javascript
hostedFieldsInstance.clear('number', function (clearErr) {
  if (clearErr) { console.error(clearErr); }
});

// Clear multiple
hostedFieldsInstance.clear('number');
hostedFieldsInstance.clear('cvv');
hostedFieldsInstance.clear('expirationDate');
```

---

### `focus(field, callback?)` → `void`

Programmatically focuses a field.

```javascript
hostedFieldsInstance.focus('number', function (focusErr) {
  if (focusErr) { console.error(focusErr); }
});

// From an event listener
myElement.addEventListener('click', function (e) {
  e.preventDefault();
  hostedFieldsInstance.focus('number');
});
```

---

### `getChallenges(callback?)` → `Promise | void`

Gets card verification challenges, such as requirements for CVV and postal code.

```javascript
hostedFieldsInstance.getChallenges().then(function (challenges) {
  challenges // ['cvv', 'postal_code']
});
```

---

### `getState()` → `object`

Returns a state object that includes the state of all fields and possible card types.

```javascript
var state = hostedFieldsInstance.getState();

var formValid = Object.keys(state.fields).every(function (key) {
  return state.fields[key].isValid;
});
```

---

### `getSupportedCardTypes(callback?)` → `Promise | void`

Gets supported card types configured in the Braintree Control Panel.

```javascript
hostedFieldsInstance.getSupportedCardTypes().then(function (cardTypes) {
  cardTypes // ['Visa', 'American Express', 'Mastercard']
});
```

---

### `off(event, handler)` → `void`

Unsubscribes a handler function from a named event.

```javascript
var callback = function (event) { /* ... */ };
hostedFieldsInstance.on('focus', callback);

// later on
hostedFieldsInstance.off('focus', callback);
```

---

### `on(event, handler)` → `void`

Subscribes a handler function to a named event.

**Events emitting a `stateObject`:** `blur`, `focus`, `empty`, `notEmpty`, `cardTypeChange`, `validityChange`, `inputSubmitRequest`

**Other events:** `binAvailable` — emits a `binPayload`

```javascript
hostedFieldsInstance.on('focus', function (event) {
  console.log(event.emittedBy, 'has been focused');
});
```

---

### `removeAttribute(options, callback?)` → `Promise | void`

Removes a supported attribute from a field.

```javascript
hostedFieldsInstance.removeAttribute({
  field: 'number',
  attribute: 'placeholder'
}, function (attributeErr) {
  if (attributeErr) { console.error(attributeErr); }
});
```

---

### `removeClass(field, classname, callback?)` → `Promise | void`

Removes a CSS class from a field.

```javascript
hostedFieldsInstance.addClass('number', 'custom-class', function (addClassErr) {
  if (addClassErr) { return; }

  // some time later...
  hostedFieldsInstance.removeClass('number', 'custom-class');
});
```

---

### `setAttribute(options, callback?)` → `Promise | void`

Sets an attribute on a field. Supported attributes: `aria-invalid`, `aria-required`, `disabled`, and `placeholder`.

```javascript
// Set placeholder
hostedFieldsInstance.setAttribute({
  field: 'number',
  attribute: 'placeholder',
  value: '1111 1111 1111 1111'
}, function (attributeErr) { /* ... */ });

// Set aria-required
hostedFieldsInstance.setAttribute({
  field: 'number',
  attribute: 'aria-required',
  value: true
}, function (attributeErr) { /* ... */ });
```

---

### `setMessage(options)` → `void`

Sets a visually hidden message (for screen readers) on a field.

```javascript
// Set error message
hostedFieldsInstance.setMessage({
  field: 'number',
  message: 'Invalid card number'
});

// Remove message
hostedFieldsInstance.setMessage({
  field: 'number',
  message: ''
});
```

---

### `setMonthOptions(options, callback?)` → `Promise | void`

Sets the month options for the expiration month select element.

```javascript
hostedFieldsInstance.setMonthOptions([
  '01 - enero', '02 - febrero', '03 - marzo', '04 - abril',
  '05 - mayo', '06 - junio', '07 - julio', '08 - agosto',
  '09 - septiembre', '10 - octubre', '11 - noviembre', '12 - diciembre'
]);
```

---

### `setPlaceholder(field, placeholder, callback?)` → `Promise | void`

> **Deprecated** since v3.8.0. Use `setAttribute` instead.

---

### `teardown(callback?)` → `Promise | void`

Cleanly removes everything set up by `create`.

```javascript
hostedFieldsInstance.teardown(function (teardownErr) {
  if (teardownErr) {
    console.error('Could not tear down Hosted Fields!');
  } else {
    console.info('Hosted Fields has been torn down!');
  }
});
```

---

### `tokenize(options?, callback?)` → `Promise | void`

Tokenizes fields and returns a nonce payload.

#### Options Properties

| Name | Type | Attributes | Default | Description |
|------|------|------------|---------|-------------|
| `vault` | `boolean` | optional | `false` | Vault the tokenized card. Requires client token with customer ID. |
| `authenticationInsight.merchantAccountId` | `string` | optional | — | Merchant account ID for authentication insight |
| `fieldsToTokenize` | `array` | optional | — | Which fields to tokenize: `'number'`, `'cvv'`, `'expirationDate'`, etc. |
| `cardholderName` | `string` | optional | — | Cardholder name to tokenize |
| `billingAddress.postalCode` | `string` | optional | — | Postal code (ignored if postal code field is configured) |
| `billingAddress.firstName` | `string` | optional | — | Customer first name |
| `billingAddress.lastName` | `string` | optional | — | Customer last name |
| `billingAddress.company` | `string` | optional | — | Company name |
| `billingAddress.streetAddress` | `string` | optional | — | Street address |
| `billingAddress.extendedAddress` | `string` | optional | — | Extended address |
| `billingAddress.locality` | `string` | optional | — | City/locality |
| `billingAddress.region` | `string` | optional | — | State/region |
| `billingAddress.countryCodeNumeric` | `string` | optional | — | Numeric country code |
| `billingAddress.countryCodeAlpha2` | `string` | optional | — | Alpha-2 country code |
| `billingAddress.countryCodeAlpha3` | `string` | optional | — | Alpha-3 country code |
| `billingAddress.countryName` | `string` | optional | — | Country name |

**Example — Basic tokenization with error handling:**

```javascript
hostedFieldsInstance.tokenize(function (tokenizeErr, payload) {
  if (tokenizeErr) {
    switch (tokenizeErr.code) {
      case 'HOSTED_FIELDS_FIELDS_EMPTY':
        console.error('All fields are empty! Please fill out the form.');
        break;
      case 'HOSTED_FIELDS_FIELDS_INVALID':
        console.error('Some fields are invalid:', tokenizeErr.details.invalidFieldKeys);
        break;
      case 'HOSTED_FIELDS_TOKENIZATION_FAIL_ON_DUPLICATE':
        console.error('This payment method already exists in your vault.');
        break;
      case 'HOSTED_FIELDS_TOKENIZATION_CVV_VERIFICATION_FAILED':
        console.error('CVV did not pass verification');
        break;
      case 'HOSTED_FIELDS_FAILED_TOKENIZATION':
        console.error('Tokenization failed server side. Is the card valid?');
        break;
      case 'HOSTED_FIELDS_TOKENIZATION_NETWORK_ERROR':
        console.error('Network error occurred when tokenizing.');
        break;
      default:
        console.error('Something bad happened!', tokenizeErr);
    }
  } else {
    console.log('Got nonce:', payload.nonce);
  }
});
```

**Example — Vault:**

```javascript
hostedFieldsInstance.tokenize({ vault: true }, function (tokenizeErr, payload) {
  // payload.nonce
});
```

**Example — Cardholder name:**

```javascript
hostedFieldsInstance.tokenize({ cardholderName: 'First Last' }, function (tokenizeErr, payload) {
  // payload.nonce
});
```

**Example — Full billing address:**

```javascript
hostedFieldsInstance.tokenize({
  billingAddress: {
    firstName: 'First',
    lastName: 'Last',
    company: 'Company',
    streetAddress: '123 Street',
    extendedAddress: 'Unit 1',
    countryName: 'United States',
    countryCodeAlpha2: 'US',
    countryCodeAlpha3: 'USA',
    countryCodeNumeric: '840'
  }
}, function (tokenizeErr, payload) { /* ... */ });
```

**Example — Exclude empty cardholder name:**

```javascript
var state = hostedFieldsInstance.getState();
var fields = Object.keys(state.fields);

if (state.fields.cardholderName.isEmpty) {
  fields = fields.filter(function (field) { return field !== 'cardholderName'; });
}

hostedFieldsInstance.tokenize({ fieldsToTokenize: fields }, function (err, payload) { /* ... */ });
```

---

## Type Definitions

### `binPayload` : `object`

| Name | Type | Description |
|------|------|-------------|
| `bin` | `string` | The first 6 or 8 digits (BIN) of the card number |

---

### `hostedFieldsCard` : `object`

| Name | Type | Description |
|------|------|-------------|
| `type` | `string` | Code-friendly card type. One of: `american-express`, `diners-club`, `discover`, `elo`, `hiper`, `hipercard`, `jcb`, `maestro`, `master-card`, `unionpay`, `visa` |
| `niceType` | `string` | Pretty-printed card type |
| `code.name` | `string` | `"CVV"`, `"CID"`, or `"CVC"` |
| `code.size` | `number` | Expected length of the security code (3 or 4) |

---

### `hostedFieldsFieldData` : `object`

| Name | Type | Description |
|------|------|-------------|
| `container` | `HTMLElement` | Reference to the container DOM element |
| `isFocused` | `boolean` | Whether the input is currently focused |
| `isEmpty` | `boolean` | Whether the user has entered a value |
| `isPotentiallyValid` | `boolean` | Future validity — `"41"` is potentially valid, `"4x"` is not |
| `isValid` | `boolean` | Whether the value is fully qualified for submission |

---

### `stateObject` : `object`

| Name | Type | Description |
|------|------|-------------|
| `cards` | `Array.<hostedFieldsCard>` | Array of potential cards |
| `emittedBy` | `string` | Field name associated with the event |
| `fields.number` | `hostedFieldsFieldData` | Number field data, if present |
| `fields.cvv` | `hostedFieldsFieldData` | CVV field data, if present |
| `fields.expirationDate` | `hostedFieldsFieldData` | Expiration date data, if present |
| `fields.expirationMonth` | `hostedFieldsFieldData` | Expiration month data, if present |
| `fields.expirationYear` | `hostedFieldsFieldData` | Expiration year data, if present |
| `fields.postalCode` | `hostedFieldsFieldData` | Postal code data, if present |
| `fields.cardholderName` | `hostedFieldsFieldData` | Cardholder name data, if present |

---

### `tokenizePayload` : `object`

| Name | Type | Description |
|------|------|-------------|
| `nonce` | `string` | The payment method nonce |
| `authenticationInsight.regulationEnvironment` | `string` | Regulation environment for the tokenized card |
| `details.bin` | `string` | BIN number of the card |
| `details.cardType` | `string` | Type of card (e.g., Visa) |
| `details.expirationMonth` | `string` | Expiration month |
| `details.expirationYear` | `string` | Expiration year |
| `details.cardholderName` | `string` | Cardholder name |
| `details.lastFour` | `string` | Last four digits |
| `details.lastTwo` | `string` | Last two digits |
| `details.type` | `string` | Always `CreditCard` |
| `binData` | `object` | BIN information — `commercial`, `countryOfIssuance`, `debit`, `durbinRegulated`, `healthcare`, `issuingBank`, `payroll`, `prepaid`, `productId`, `business`, `consumer`, `purchase`, `corporate` (all `'Yes'`/`'No'`/`'Unknown'` strings) |

---

## Events

| Event | Payload | Description |
|-------|---------|-------------|
| `binAvailable` | `binPayload` | First 6/8 digits (BIN) entered |
| `blur` | `stateObject` | Field lost focus |
| `cardTypeChange` | `stateObject` | Possible card type changed |
| `empty` | `stateObject` | Field became empty |
| `focus` | `stateObject` | Field gained focus |
| `inputSubmitRequest` | `stateObject` | User pressed Enter/Return |
| `notEmpty` | `stateObject` | Field has data |
| `validityChange` | `stateObject` | Field validity changed |
