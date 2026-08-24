;(function () {
  'use strict'

  console.log('[Apple-Pay-Branded-ECM-v6] applepay-branded-ecm.js loaded')

  var ZERO_DECIMAL = ['JPY', 'KRW', 'TWD', 'CLP', 'IDR']

  // ── Helpers ────────────────────────────────────────────────────────────────

  function getCurrency() {
    var sel = document.getElementById('demo-currency')
    return sel ? sel.value : 'USD'
  }

  function getAmount() {
    var inp = document.getElementById('demo-amount')
    return inp ? inp.value.trim() : (window.DEMO && window.DEMO.defaultAmount) || '100.00'
  }

  function isZeroDecimal(currency) {
    return ZERO_DECIMAL.indexOf(currency) !== -1
  }

  function showResult(text, type) {
    var el = document.getElementById('result')
    if (!el) return
    el.className = 'result-msg ' + type
    el.textContent = text
  }

  function clearLoading() {
    var container = document.getElementById('paypal-button-container')
    if (container) {
      container.classList.remove('sdk-loading')
      container.innerHTML = ''
    }
    return container
  }

  var MIN_AMOUNT = 1.0
  var MAX_AMOUNT = 30000.0

  function validateAmount() {
    var input = document.getElementById('demo-amount')
    var errEl = document.getElementById('amount-error')
    if (!input) return true
    var val = input.value.trim()
    var num = parseFloat(val)
    var cur = getCurrency()
    var zd  = isZeroDecimal(cur)
    var err = ''
    if (!val || isNaN(num) || !/^\d+(\.\d{1,2})?$/.test(val)) {
      err = 'Please enter a valid number'
    } else if (num < MIN_AMOUNT) {
      err = 'Minimum amount is ' + MIN_AMOUNT.toFixed(zd ? 0 : 2)
    } else if (num > MAX_AMOUNT) {
      err = 'Maximum amount is ' + MAX_AMOUNT.toLocaleString()
    } else if (zd && val.indexOf('.') !== -1 && parseFloat(val) !== Math.round(parseFloat(val))) {
      err = cur + ' does not support decimal amounts'
    }
    if (err) {
      if (errEl) errEl.textContent = err
      input.classList.add('amount-input--error')
      return false
    }
    if (errEl) errEl.textContent = ''
    input.classList.remove('amount-input--error')
    return true
  }

  // ── Debug probe ────────────────────────────────────────────────────────────

  function inspect(label, obj) {
    try {
      console.group('[APPLEPAY-BRANDED-PROBE] ' + label)
      console.log('value:', obj)
      console.dir(obj)
      if (obj && typeof obj === 'object') {
        console.log('own keys     :', Object.keys(obj))
        console.log('own props    :', Object.getOwnPropertyNames(obj))
        var proto = Object.getPrototypeOf(obj)
        console.log('proto        :', proto)
        if (proto) console.log('proto methods:', Object.getOwnPropertyNames(proto))
      }
    } finally { console.groupEnd() }
  }

  // ── Client token (CN, intent=sdk_init) ───────────────────────────────────────

  function getClientToken() {
    var urls = (window.DEMO || {}).urls
    return fetch(urls.clientToken)
      .then(function (r) { return r.json() })
      .then(function (d) {
        // P0: confirm token retrieval (print only a prefix, never the full token)
        console.log('[Apple-Pay-Branded-ECM-v6] client-token head:', d.clientToken ? d.clientToken.slice(0, 24) + '…' : d)
        if (d.error) throw new Error(d.error)
        return d.clientToken
      })
  }

  // ── create-order (paypal-ecm body, CN account) ───────────────────────────────

  function createOrder() {
    var urls     = (window.DEMO || {}).urls
    var amount   = getAmount()
    var currency = getCurrency()
    return fetch(urls.createOrder, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ amount: amount, currency: currency }),
    })
      .then(function (r) { return r.json() })
      .then(function (d) {
        inspect('createOrder response', d)
        if (d.error) throw new Error(d.error)
        return d.orderId  // V6-1: lowercase d
      })
  }

  // ── paymentSessionOptions: onApprove / onCancel / onError ─────────────────────

  var paymentSessionOptions = {
    onApprove: function (data) {
      inspect('onApprove data', data)  // P6: confirm key is orderId (lowercase d)
      var urls = (window.DEMO || {}).urls
      return fetch(urls.captureOrder, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ orderId: data.orderId }),  // V6-1: lowercase d
      })
        .then(function (r) { return r.json() })
        .then(function (order) {
          inspect('captureOrder response', order)  // P7
          if (order.error) throw new Error(order.error)

          var capture = order.purchase_units &&
                        order.purchase_units[0] &&
                        order.purchase_units[0].payments &&
                        order.purchase_units[0].payments.captures &&
                        order.purchase_units[0].payments.captures[0]

          if (!capture || capture.status !== 'COMPLETED') {
            var status = capture ? capture.status : 'unknown'
            showResult('✗ Capture failed · status: ' + status, 'error')
            return
          }

          console.log('[Apple-Pay-Branded-ECM-v6] ===== capture COMPLETED ===== orderId:', order.id)
          showResult('✓ Payment captured · Order: ' + order.id, 'success')
        })
        .catch(function (err) {
          console.error('[Apple-Pay-Branded-ECM-v6] onApprove error:', err)
          showResult('✗ ' + (err.message || String(err)), 'error')
        })
    },
    onCancel: function () {
      showResult('Payment cancelled.', 'error')  // V6-10: red
    },
    onError: function (err) {
      console.error('[Apple-Pay-Branded-ECM-v6] onError:', err)
      showResult('✗ ' + (err.message || String(err)), 'error')
    },
  }

  // ── Click handler (shared by official + custom button) ────────────────────────

  function onBrandedApplePayClick(session) {
    console.log('[Apple-Pay-Branded-ECM-v6] ===== button clicked =====')
    if (!validateAmount()) {
      console.warn('[Apple-Pay-Branded-ECM-v6] amount validation failed — aborting')
      return
    }
    // V6-2: pass the Promise reference itself, do not await — otherwise the
    // hosted popup loses the click's transient activation and gets blocked.
    var orderPromise = createOrder().then(function (id) { return { orderId: id } })
    try {
      // P5: confirm session.start({}, promise) opens the PayPal-hosted popup
      session.start({}, orderPromise)
    } catch (err) {
      console.error('[Apple-Pay-Branded-ECM-v6] session.start() threw:', err)
      showResult('✗ ' + (err.message || String(err)), 'error')
    }
  }

  // ── Render official (<apple-pay-mark> + checkout button) + custom button ──────

  function renderButtons(session) {
    var container = clearLoading()
    if (!container) return

    // P8: <apple-pay-mark> comes from the `brand` bundle; if it renders blank,
    // the brand bundle may not have registered yet — see debug-log.md.
    var markRow = document.createElement('div')
    markRow.style.cssText = 'display:flex;align-items:center;gap:10px'

    // Decorative only — simulates Apple Pay being the selected payment option.
    var radio = document.createElement('input')
    radio.type    = 'radio'
    radio.checked = true
    radio.disabled = true
    radio.setAttribute('aria-hidden', 'true')
    radio.style.cssText = 'width:16px;height:16px;flex-shrink:0;accent-color:#000'
    markRow.appendChild(radio)

    var mark = document.createElement('apple-pay-mark')
    markRow.appendChild(mark)

    container.appendChild(markRow)

    var checkoutBtn = document.createElement('button')
    checkoutBtn.type = 'button'
    checkoutBtn.textContent = 'Checkout with Apple Pay'
    checkoutBtn.style.cssText = 'width:100%;min-height:44px;margin-top:8px;padding:0 16px;' +
      'background:#000;border:none;border-radius:8px;color:#fff;font-size:14px;font-weight:600;' +
      'font-family:inherit;cursor:pointer'
    checkoutBtn.addEventListener('click', function () { onBrandedApplePayClick(session) })
    container.appendChild(checkoutBtn)

    var customBtn = document.getElementById('custom-applepay-btn')
    if (customBtn) {
      customBtn.disabled      = false
      customBtn.style.opacity = '1'
      customBtn.style.cursor  = 'pointer'
      customBtn.addEventListener('mouseenter', function () {
        this.style.background  = 'var(--border)'
        this.style.borderColor = 'var(--border-hi)'
      })
      customBtn.addEventListener('mouseleave', function () {
        this.style.background  = 'var(--surface2)'
        this.style.borderColor = 'var(--border-hi)'
      })
      customBtn.addEventListener('mousedown', function () { this.style.transform = 'scale(0.98)' })
      customBtn.addEventListener('mouseup',   function () { this.style.transform = 'scale(1)' })
      customBtn.addEventListener('click', function () { onBrandedApplePayClick(session) })
      console.log('[Apple-Pay-Branded-ECM-v6] custom button enabled and listeners attached')
    }
  }

  // ── SDK entry ──────────────────────────────────────────────────────────────

  function onPayPalWebSdkLoaded() {
    console.log('[Apple-Pay-Branded-ECM-v6] onPayPalWebSdkLoaded()')

    var clientMetadataId = crypto.randomUUID()  // one per page load (PDF Step 3, "Recommended")

    getClientToken()
      .then(function (clientToken) {
        return paypal.createInstance({
          clientToken: clientToken,
          clientMetadataId: clientMetadataId,
          components:  (window.DEMO && window.DEMO.components) || ['applepay-payments'],
          pageType:    (window.DEMO && window.DEMO.pageType) || 'checkout',
          testBuyerCountry: 'US',
        })
      })
      .then(function (instance) {
        inspect('instance', instance)  // P1

        return instance.findEligibleMethods({ currencyCode: getCurrency() })
          .then(function (eligibility) {
            inspect('eligibility', eligibility)  // P2

            if (!eligibility.isEligible('basic_apple_pay')) {
              clearLoading()
              showResult('Apple Pay not eligible for this account.', 'error')
              return
            }

            var session = instance.createBasicApplePayOneTimePaymentSession(paymentSessionOptions)
            inspect('session', session)  // P3

            var canMakePaymentsResult = session.canMakePayments()
            return Promise.resolve(canMakePaymentsResult).then(function (canPay) {
              console.log('[Apple-Pay-Branded-ECM-v6] canMakePayments():', canPay)  // P4
              if (!canPay) {
                clearLoading()
                showResult('Apple Pay is not available. Use Safari on a supported Apple device.', 'error')
                return
              }
              renderButtons(session)
            })
          })
      })
      .catch(function (err) {
        console.error('[Apple-Pay-Branded-ECM-v6] error:', err)
        clearLoading()
        showResult('✗ ' + (err.message || String(err)), 'error')
      })
  }

  // ── Currency selector ──────────────────────────────────────────────────────

  document.addEventListener('DOMContentLoaded', function () {
    var currSel = document.getElementById('demo-currency')
    if (currSel) {
      currSel.addEventListener('change', function () {
        var url = new URL(window.location.href)
        url.searchParams.set('currency', this.value)
        var amt = document.getElementById('demo-amount')
        if (amt) url.searchParams.set('amount', amt.value.trim())
        window.location.replace(url.toString())
      })
    }
  })

  // ── window.load ────────────────────────────────────────────────────────────

  window.addEventListener('load', function () {
    console.log('[Apple-Pay-Branded-ECM-v6] window.load, typeof paypal =', typeof paypal)
    if (typeof paypal === 'undefined') {
      showResult('✗ PayPal SDK failed to load', 'error')
      return
    }

    var amountInput = document.getElementById('demo-amount')
    if (amountInput) {
      amountInput.addEventListener('blur', function () {
        var num = parseFloat(this.value)
        if (!isNaN(num) && num > 0) {
          this.value = isZeroDecimal(getCurrency()) ? String(Math.round(num)) : num.toFixed(2)
        }
        validateAmount()
      })
    }

    onPayPalWebSdkLoaded()
  })
})()
