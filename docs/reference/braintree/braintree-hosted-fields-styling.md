---
title: Styling
slug: /docs/guides/hosted-fields/styling/javascript/v3/
createTime: '2025-04-02T02:11:11.417Z'
updateTime: '2025-04-02T02:11:11.792Z'
---



# Styling

Hosted Fields defers as much of the styling of field components to you as possible. The layout, width, height, and outer styling ( border, box-shadow, background, etc.) are left completely in your control. This is done by targeting the elements you supply as containers (e.g. #card-number { border: 1px solid #333; } ) with your current stylesheets. In most cases you will style the containers using the same rules as other inputs on your page.

Typically, input elements calculate their height from font size and line height (and a few other properties), but Hosted Fields requires explicit configuration of height. Make sure you style the height of your containers in your stylesheets.

The "internal" styling of the field components (meaning the text) is configured via JavaScript. See the Hosted Fields reference for the [full list of supported CSS properties](https://braintree.github.io/braintree-web/3.92.1/module-braintree-web_hosted-fields.html#~styleOptions).


### Callback
```javascript

// ...
braintree.hostedFields.create({
  // ...
  styles: {
    // Style all elements
    'input': {
      'font-size': '16px',
      'color': '#3A3A3A'
    },

    // Styling a specific field
    // Custom web fonts are not supported. Only use system installed fonts.
    '.number': {
      'font-family': 'monospace'
    },

    // Styling element state
    ':focus': {
      'color': 'blue'
    },
    '.valid': {
      'color': 'green'
    },
    '.invalid': {
      'color': 'red'
    },

    // Media queries
    // Note that these apply to the iframe, not the root window.
    '@media screen and (max-width: 700px)': {
      'input': {
        'font-size': '14px'
      }
    }
  }
}, function (err, hostedFieldsInstance) { /* ... */ });

```

### Promise
```javascript

// ...
braintree.hostedFields.create({
  // ...
  styles: {
    // Style all elements
    'input': {
      'font-size': '16px',
      'color': '#3A3A3A'
    },

    // Styling a specific field
    // Custom web fonts are not supported. Only use system installed fonts.
    '.number': {
      'font-family': 'monospace'
    },

    // Styling element state
    ':focus': {
      'color': 'blue'
    },
    '.valid': {
      'color': 'green'
    },
    '.invalid': {
      'color': 'red'
    },

    // Media queries
    // Note that these apply to the iframe, not the root window.
    '@media screen and (max-width: 700px)': {
      'input': {
        'font-size': '14px'
      }
    }
  }
}).then(function (hostedFieldsInstance) { /* ... */ });

```

##### Custom classes

While Hosted Fields manages the internal state and styles of the input fields, we provide the ability to manage the visual state of your containers via your current stylesheets.

The following classes are toggled on the corresponding container based on their described events.

| Class name | Description |
| --- | --- |
| braintree-hosted-fields-focused | When the input receives and loses focus. |
| braintree-hosted-fields-invalid | When the value of the input changes between invalid and valid. |
| braintree-hosted-fields-valid | When the value of the input becomes complete and valid. For example, a card number of "4111111111111111". |

In your stylesheets, you can include:


### CSS
```css

#card-number {
  border: 1px solid #333;
  -webkit-transition: border-color 160ms;
  transition: border-color 160ms;
}

#card-number.braintree-hosted-fields-focused {
  border-color: #777;
}

#card-number.braintree-hosted-fields-invalid {
  border-color: tomato;
}

#card-number.braintree-hosted-fields-valid {
  border-color: limegreen;
}

```
Hosted Fields also allows you to provide CSS transitions for any allowed properties:


### Callback
```javascript

// ...
braintree.hostedFields.create({
  // ...
  styles: {
    'input': {
      'color': '#3A3A3A',
      'transition': 'color 160ms linear',
      '-webkit-transition': 'color 160ms linear'
    },
    ':focus': {
      'color': '#333333'
    },
    '.invalid': {
      'color': '#FF0000'
    }
  }
}, /* ... */);

```

### Promise
```javascript

// ...
braintree.hostedFields.create({
  // ...
  styles: {
    'input': {
      'color': '#3A3A3A',
      'transition': 'color 160ms linear',
      '-webkit-transition': 'color 160ms linear'
    },
    ':focus': {
      'color': '#333333'
    },
    '.invalid': {
      'color': '#FF0000'
    }
  }
});

```
[Next Page: Events](/braintree/docs/guides/hosted-fields/events)