---
title: Events
slug: /docs/guides/hosted-fields/events/javascript/v3/
createTime: '2025-04-01T21:59:16.822Z'
updateTime: '2025-04-01T21:59:16.871Z'
---



# Events

You can subscribe to [Hosted Fields events](https://braintree.github.io/braintree-web/3.92.1/HostedFields.html#event:blur) using an event listener.
This allows you to update the UI of your form based on the [state of the fields](https://braintree.github.io/braintree-web/3.92.1/HostedFields.html#~stateObject).
These events include:

| Event Name | Description |
| --- | --- |
| ``[focus](https://braintree.github.io/braintree-web/3.92.1/HostedFields.html#event:focus) | Emitted when a field gains focus. |
| ``[blur](https://braintree.github.io/braintree-web/3.92.1/HostedFields.html#event:blur) | Emitted when a field loses focus. |
| ``[empty](https://braintree.github.io/braintree-web/3.92.1/HostedFields.html#event:empty) | Emitted when a field transitions from having data to being empty. |
| ``[notEmpty](https://braintree.github.io/braintree-web/3.92.1/HostedFields.html#event:notEmpty) | Emitted when a field transitions from being empty to having data. |
| ``[cardTypeChange](https://braintree.github.io/braintree-web/3.92.1/HostedFields.html#event:cardTypeChange) | Emitted when the possible card type has changed. Only emitted from a change in thenumberfield. |
| ``[validityChange](https://braintree.github.io/braintree-web/3.92.1/HostedFields.html#event:validityChange) | Emitted when the validity of a field changes. |
| ``[inputSubmitRequest](https://braintree.github.io/braintree-web/3.92.1/HostedFields.html#event:inputSubmitRequest) | Emitted when the customer requests submission of an input field, such as by pressing the Enter or Return key on their keyboard or mobile equivalent. |

Set up an event listener using the Hosted Fields[`on`](https://braintree.github.io/braintree-web/3.92.1/HostedFields.html#on)function in yourcreatecallback. You can use the event object to get information about your fields and update your UI accordingly. Here's how you might usecardTypeChangeto update yourcvvlabel and placeholder.
### Callback
```javascript

braintree.hostedFields.create({ /* ... */ }, function (err, hostedFieldsInstance) {
  var cvvLabel = document.querySelector('label[for="cvv"]'); // The label for your CVV field

  hostedFieldsInstance.on('cardTypeChange', function (event) {
    // This event is fired whenever a change in card type is detected.
    // It will only ever be fired from the number field.
    var cvvText;

    if (event.cards.length === 1) {
      cvvText = event.cards[0].code.name;
    } else {
      cvvText = 'CVV';
    }

    cvvLabel.innerHTML = cvvText;
    hostedFieldsInstance.setAttribute({
      field: 'cvv',
      attribute: 'placeholder',
      value: cvvText
    });
  });
});

```

### Promise
```javascript

braintree.hostedFields.create({ /* ... */ }).then(function (hostedFieldsInstance) {
  var cvvLabel = document.querySelector('label[for="cvv"]'); // The label for your CVV field

  hostedFieldsInstance.on('cardTypeChange', function (event) {
    // This event is fired whenever a change in card type is detected.
    // It will only ever be fired from the number field.
    var cvvText;

    if (event.cards.length === 1) {
      cvvText = event.cards[0].code.name;
    } else {
      cvvText = 'CVV';
    }

    cvvLabel.innerHTML = cvvText;
    hostedFieldsInstance.setAttribute({
      field: 'cvv',
      attribute: 'placeholder',
      value: cvvText
    });
  });
});

```
If you want to get the state of your form without using events, use the[`getState`](https://braintree.github.io/braintree-web/3.92.1/HostedFields.html#getState)function.
This example usesgetStateto confirm that all of the provided fields are valid before form submission.
### Callback
```javascript

var form = document.querySelector('\#my-sample-form');

braintree.hostedFields.create({ /* ... */ }, function (err, hostedFieldsInstance) {
  form.addEventListener('submit', function (event) {
    var state = hostedFieldsInstance.getState();
    var formValid = Object.keys(state.fields).every(function (key) {
      return state.fields[key].isValid;
    });

    if (formValid) {
      // Tokenize Hosted Fields
    } else {
      // Let the customer know their fields are invalid
    }
  });
});

```

### Promise
```javascript

var form = document.querySelector('\#my-sample-form');

braintree.hostedFields.create({ /* ... */ }).then(function (hostedFieldsInstance) {
  form.addEventListener('submit', function (event) {
    var state = hostedFieldsInstance.getState();
    var formValid = Object.keys(state.fields).every(function (key) {
      return state.fields[key].isValid;
    });

    if (formValid) {
      // Tokenize Hosted Fields
    } else {
      // Let the customer know their fields are invalid
    }
  });
});

```
For more sample code, check out our [Hosted Fields examples](/braintree/docs/guides/hosted-fields/examples).

See the [Hosted Fields reference](https://braintree.github.io/braintree-web/3.92.1/HostedFields.html) for more details about events.

[Next Page: Troubleshooting and FAQ](/braintree/docs/guides/hosted-fields/faq)