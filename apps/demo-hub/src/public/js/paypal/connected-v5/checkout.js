/**
 * Connected Path — Checkout（CP4 / CP3 共用）
 * 商户下拉框（所有商户，未就绪置灰）+ 7 个 radio 支付方式；切商户 / 切 radio 重载 SDK。
 *
 * window.DEMO = {
 *   mode: 'cp4' | 'cp3',
 *   partnerClientId, bnCode, defaultAmount, currency,
 *   urls: { createOrder, captureOrder, getOrder, merchants },
 *   billing, shipping, phone, cardholderName,
 * }
 */
;(function () {
  'use strict'

  var ZERO_DECIMAL = ['JPY', 'KRW', 'TWD', 'CLP', 'IDR']
  var MIN_AMOUNT = 1.00
  var MAX_AMOUNT = 30000.00

  var PAYMENT_METHODS = {
    paypal:    { label: 'PayPal',     kind: 'buttons',    funding: 'paypal',   components: 'buttons',    enableFunding: 'paylater,venmo' },
    paylater:  { label: 'Pay Later',  kind: 'buttons',    funding: 'paylater', components: 'buttons',    enableFunding: 'paylater,venmo' },
    venmo:     { label: 'Venmo',      kind: 'buttons',    funding: 'venmo',    components: 'buttons',    enableFunding: 'paylater,venmo' },
    bcdc:      { label: 'BCDC',       kind: 'buttons',    funding: 'card',     components: 'buttons',    enableFunding: 'paylater,venmo', expandCardForm: true },
    acdc:      { label: 'ACDC Card',    kind: 'cardfields', components: 'card-fields' },
    applepay:  { label: 'Apple Pay',  kind: 'applepay',   components: 'applepay' },
    googlepay: { label: 'Google Pay', kind: 'googlepay',  components: 'googlepay', extraScript: 'https://pay.google.com/gp/p/js/pay.js' },
  }

  var state = {
    merchantId: '',
    method: 'paypal',
    renderSeq: 0,
    cardFields: null,
    applepayInstance: null,
    applepayConfig: null,
    googlepayClient: null,
    googlepayConfig: null,
  }

  function $(id) { return document.getElementById(id) }

  function inspect(label, obj) {
    try {
      console.group('[CP-PROBE] ' + label)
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

  // ── 金额 / 币种 ──────────────────────────────────────────────────────
  function getCurrency() {
    var sel = $('demo-currency')
    return sel ? sel.value : (window.DEMO && window.DEMO.currency) || 'USD'
  }

  function isZeroDecimal(currency) { return ZERO_DECIMAL.indexOf(currency) !== -1 }

  function getAmount() {
    var input = $('demo-amount')
    return input ? input.value.trim() : (window.DEMO && window.DEMO.defaultAmount) || '100.00'
  }

  function validateAmount() {
    var input = $('demo-amount')
    var errEl = $('amount-error')
    if (!input) return true
    var val = input.value.trim()
    var num = parseFloat(val)
    var cur = getCurrency()
    var zd = isZeroDecimal(cur)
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

  // 币种切换 → 带 ?currency=&amount= 重载页面（沿用现有规则）
  document.addEventListener('DOMContentLoaded', function () {
    var currencySel = $('demo-currency')
    if (!currencySel) return
    currencySel.addEventListener('change', function () {
      var amtInput = $('demo-amount')
      var url = new URL(window.location.href)
      url.searchParams.set('currency', this.value)
      if (amtInput) url.searchParams.set('amount', amtInput.value.trim())
      window.location.replace(url.toString())
    })
    var amountInput = $('demo-amount')
    if (amountInput) {
      amountInput.addEventListener('blur', function () {
        var num = parseFloat(this.value)
        if (!isNaN(num) && num > 0) {
          this.value = isZeroDecimal(getCurrency()) ? String(Math.round(num)) : num.toFixed(2)
        }
        validateAmount()
      })
    }
  })

  // ── 结果 / 调试 ──────────────────────────────────────────────────────
  function showResult(text, type) {
    var el = $('result')
    if (!el) return
    el.className = 'result-msg ' + type
    el.textContent = text
  }

  function clearResult() {
    var el = $('result')
    if (!el) return
    el.className = 'result-msg'
    el.textContent = ''
  }

  function showDebug(debugId) {
    var el = $('debug-id')
    if (el) el.textContent = 'PayPal-Debug-Id: ' + (debugId || '—')
  }

  function showPlaceholder(text) {
    var container = $('payment-container')
    if (!container) return
    container.innerHTML = ''
    var p = document.createElement('p')
    p.style.cssText = 'color:var(--fg-muted);font-size:13px;text-align:center;margin:24px 0'
    p.textContent = text
    container.appendChild(p)
  }

  function showUnavailable(reason) {
    var container = $('payment-container')
    if (!container) return
    container.innerHTML = ''
    var p = document.createElement('p')
    p.style.cssText = 'color:var(--fg-muted);font-size:13px;text-align:center;margin:24px 0'
    p.textContent = 'Unavailable for this merchant: ' + reason
    container.appendChild(p)
    console.warn('[CP-PROBE] unavailable:', reason)
  }

  // ── 商户下拉框（2026-12-29 设计）─────────────────────────────────────
  function notReadyReason(m) {
    if (m.primary_email_confirmed === false) return 'email unconfirmed'
    if (m.payments_receivable === false) return 'not receivable yet'
    return 'not ready'
  }

  function optionLabel(m) {
    var base = (m.tracking_id || m.merchant_id || 'unknown') + ' · '
    if (m.status === 'ready') return base + 'ready'
    if (m.status === 'pending') return base + 'pending (awaiting merchant authorization)'
    if (m.status === 'not_ready') return base + 'not_ready (' + notReadyReason(m) + ')'
    return base + String(m.status || 'unknown')
  }

  function byCreatedDesc(a, b) {
    return String(b.created_at || '').localeCompare(String(a.created_at || ''))
  }

  function setRadiosEnabled(enabled) {
    var inputs = document.querySelectorAll('input[name="payment-method"]')
    for (var i = 0; i < inputs.length; i++) inputs[i].disabled = !enabled
  }

  function renderMerchantSelect(merchants) {
    var sel = $('merchant-select')
    if (!sel) return
    sel.innerHTML = ''

    var placeholder = document.createElement('option')
    placeholder.value = ''
    placeholder.textContent = 'Select a merchant'
    sel.appendChild(placeholder)

    var ready = []
    var notReady = []
    merchants.forEach(function (m) {
      if (m.status === 'ready' && m.merchant_id) ready.push(m)
      else notReady.push(m)
    })
    ready.sort(byCreatedDesc)
    notReady.sort(byCreatedDesc)

    if (ready.length > 0) {
      var g1 = document.createElement('optgroup')
      g1.label = 'Ready'
      ready.forEach(function (m) {
        var opt = document.createElement('option')
        opt.value = m.merchant_id
        opt.textContent = optionLabel(m)
        opt.setAttribute('data-tracking-id', m.tracking_id || '')
        g1.appendChild(opt)
      })
      sel.appendChild(g1)
    }
    if (notReady.length > 0) {
      var g2 = document.createElement('optgroup')
      g2.label = 'Not ready'
      notReady.forEach(function (m) {
        var opt = document.createElement('option')
        opt.value = ''
        opt.disabled = true
        opt.textContent = optionLabel(m)
        g2.appendChild(opt)
      })
      sel.appendChild(g2)
    }

    var hint = $('merchant-hint')
    if (hint) {
      hint.innerHTML = ''
      if (merchants.length === 0) {
        hint.appendChild(document.createTextNode('No merchants yet — go to the '))
        var a = document.createElement('a')
        a.href = '/paypal/connected-v5/onboarding'
        a.textContent = 'onboarding page'
        a.style.textDecoration = 'underline'
        hint.appendChild(a)
        hint.appendChild(document.createTextNode(' to onboard one first'))
      }
    }

    sel.value = ''
    state.merchantId = ''
    setRadiosEnabled(false)
    showPlaceholder('Select a merchant first')
  }

  function loadMerchants() {
    return fetch(window.DEMO.urls.merchants)
      .then(function (r) { return r.json() })
      .then(function (d) {
        var list = (d && d.merchants) || []
        console.log('[CP-PROBE] merchants loaded:', list.length)
        renderMerchantSelect(list)
        return list
      })
      .catch(function (err) {
        var hint = $('merchant-hint')
        if (hint) hint.textContent = 'Failed to load merchants: ' + (err.message || String(err))
      })
  }

  // ── SDK 加载（每次切换商户 / radio 重载）─────────────────────────────
  function loadScript(src, attrs) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script')
      s.src = src
      if (attrs) Object.keys(attrs).forEach(function (k) { s.setAttribute(k, attrs[k]) })
      s.onload = function () { resolve() }
      s.onerror = function () { reject(new Error('Failed to load script: ' + src)) }
      document.head.appendChild(s)
    })
  }

  function removeSdk() {
    var old = document.querySelectorAll('script[data-cp-sdk]')
    for (var i = 0; i < old.length; i++) old[i].remove()
    window.paypal = undefined
    state.cardFields = null
    state.applepayInstance = null
    state.applepayConfig = null
    state.googlepayConfig = null
    state.googlepayClient = null
  }

  function loadPaypalSdk(method, merchantId) {
    removeSdk()
    var params =
      'client-id=' + encodeURIComponent(window.DEMO.partnerClientId) +
      '&merchant-id=' + encodeURIComponent(merchantId) +
      '&components=' + method.components +
      '&currency=' + encodeURIComponent(getCurrency())
    if (method.enableFunding) params += '&enable-funding=' + method.enableFunding
    var attrs = { 'data-cp-sdk': '1' }
    if (window.DEMO.bnCode) attrs['data-partner-attribution-id'] = window.DEMO.bnCode
    console.log('[CP-PROBE] load PayPal SDK:', params, attrs)
    return loadScript('https://www.paypal.com/sdk/js?' + params, attrs)
  }

  // ── 后端 API ─────────────────────────────────────────────────────────
  function createOrderApi(extra) {
    if (!validateAmount()) return Promise.reject(new Error('Invalid amount'))
    var body = Object.assign({
      merchantId: state.merchantId,
      amount: getAmount(),
      currency: getCurrency(),
      paymentMethod: state.method,
    }, extra || {})
    console.log('[CP-PROBE] create-order request:', body)
    return fetch(window.DEMO.urls.createOrder, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
      .then(function (r) { return r.json() })
      .then(function (d) {
        console.group('[CP-PROBE] create-order response')
        console.log('id      :', d.id)
        console.log('debugId :', d.debugId)
        console.log('full    :', d)
        console.groupEnd()
        if (d.debugId) showDebug(d.debugId)
        if (d.error) throw new Error(d.error + (d.debugId ? ' · debug_id: ' + d.debugId : ''))
        return d.id
      })
  }

  function doCapture(orderID) {
    return fetch(window.DEMO.urls.captureOrder, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ merchantId: state.merchantId, orderId: orderID }),
    })
      .then(function (r) { return r.json() })
      .then(function (order) {
        console.group('[CP-PROBE] capture-order response')
        console.log('orderId :', orderID)
        console.log('debugId :', order.debugId)
        console.log('full    :', order)
        console.groupEnd()
        if (order.debugId) showDebug(order.debugId)
        if (order.error) throw new Error(order.error)
        var capture = order.purchase_units &&
                      order.purchase_units[0] &&
                      order.purchase_units[0].payments &&
                      order.purchase_units[0].payments.captures &&
                      order.purchase_units[0].payments.captures[0]
        if (!capture || capture.status !== 'COMPLETED') {
          showResult('✗ Capture failed · status: ' + (capture ? capture.status : 'unknown'), 'error')
          return
        }
        showResult('✓ Payment captured · Order: ' + order.id, 'success')
      })
  }

  function getOrderApi(orderID) {
    var url = window.DEMO.urls.getOrder.replace(':orderID', encodeURIComponent(orderID)) +
      '?merchantId=' + encodeURIComponent(state.merchantId)
    return fetch(url)
      .then(function (r) { return r.json() })
      .then(function (d) {
        if (d.debugId) showDebug(d.debugId)
        return d
      })
  }

  // ── 渲染入口 ─────────────────────────────────────────────────────────
  function renderCurrentMethod() {
    if (!state.merchantId) return
    var methodKey = state.method
    var method = PAYMENT_METHODS[methodKey]
    if (!method) return
    var seq = ++state.renderSeq
    clearResult()
    showPlaceholder('Loading ' + method.label + '...')

    Promise.resolve()
      .then(function () {
        var loads = [loadPaypalSdk(method, state.merchantId)]
        if (method.extraScript && !(window.google && window.google.payments)) {
          loads.push(loadScript(method.extraScript, { 'data-cp-extra': '1' }))
        }
        return Promise.all(loads)
      })
      .then(function () {
        if (seq !== state.renderSeq) return
        if (typeof window.paypal === 'undefined') throw new Error('PayPal SDK failed to load')
        inspect('paypal SDK object (' + methodKey + ')', window.paypal)
        if (method.kind === 'buttons') return renderButtons(method, seq)
        if (method.kind === 'cardfields') return renderCardFields(seq)
        if (method.kind === 'applepay') return renderApplePay(seq)
        if (method.kind === 'googlepay') return renderGooglePay(seq)
      })
      .catch(function (err) {
        if (seq !== state.renderSeq) return
        showResult('✗ ' + (err.message || String(err)), 'error')
      })
  }

  // ── buttons：PayPal / Pay Later / Venmo / BCDC ───────────────────────
  function renderButtons(method, seq) {
    var container = $('payment-container')
    container.innerHTML = '<div id="paypal-button-container" class="sdk-loading"><div class="sdk-spinner"></div><span>Loading ' + method.label + '...</span></div>'

    var FUNDING_KEY = { paypal: 'PAYPAL', paylater: 'PAYLATER', venmo: 'VENMO', card: 'CARD' }
    var fundingSource = window.paypal.FUNDING && window.paypal.FUNDING[FUNDING_KEY[method.funding]]
    var opts = {
      fundingSource: fundingSource,
      createOrder: function () { return createOrderApi({}) },
      onApprove: function (data) { return doCapture(data.orderID) },
      onCancel: function () { showResult('Payment cancelled.', 'error') },
      onError: function (err) { showResult('✗ ' + (err.message || String(err)), 'error') },
    }
    if (method.expandCardForm) opts.expandCardForm = true

    var btn = window.paypal.Buttons(opts)
    inspect('Buttons(' + method.funding + ')', btn)
    var eligible = false
    try { eligible = btn.isEligible() } catch (e) { eligible = false }
    console.log('[CP-PROBE] ' + method.label + ' isEligible:', eligible)
    if (seq !== state.renderSeq) return
    if (!eligible) {
      showUnavailable(method.label + ' unavailable: not supported for this merchant or buyer environment (isEligible=false)')
      return
    }
    var slot = $('paypal-button-container')
    slot.classList.remove('sdk-loading')
    slot.innerHTML = ''
    btn.render('#paypal-button-container')
  }

  // ── ACDC（CardFields）────────────────────────────────────────────────
  function updateFieldStates(fields) {
    var map = {
      cardNumberField: 'card-number-container',
      cardExpiryField: 'card-expiry-container',
      cardCvvField: 'card-cvv-container',
    }
    Object.keys(map).forEach(function (key) {
      var el = $(map[key])
      var f = fields[key]
      if (!el || !f) return
      el.classList.remove('field-host--valid', 'field-host--invalid')
      if (!f.isEmpty) {
        if (f.isValid) el.classList.add('field-host--valid')
        else if (!f.isPotentiallyValid) el.classList.add('field-host--invalid')
      }
    })
  }

  function renderCardFields(seq) {
    var container = $('payment-container')
    container.innerHTML =
      '<div class="field-group">' +
        '<label class="field-label">Name on Card</label>' +
        '<input id="card-name" type="text" class="field-host" value="' + escapeAttr(window.DEMO.cardholderName || '') + '" ' +
          'style="width:100%;box-sizing:border-box;font-family:var(--font-mono);font-size:13px;color:var(--fg);outline:none;" />' +
      '</div>' +
      '<div class="field-group">' +
        '<label class="field-label" for="card-number-container">Card Number</label>' +
        '<div class="field-host" id="card-number-container"></div>' +
      '</div>' +
      '<div class="field-row">' +
        '<div class="field-group"><label class="field-label">Expiry</label><div class="field-host" id="card-expiry-container"></div></div>' +
        '<div class="field-group"><label class="field-label">CVV</label><div class="field-host" id="card-cvv-container"></div></div>' +
      '</div>' +
      '<button id="acdc-pay-btn" class="pay-btn pay-btn-paypal" type="button">Pay Now</button>' +
      '<div class="test-hint">Test card: <strong>4032030176760800</strong> · Any future date · Any CVV</div>'

    var cardFields = window.paypal.CardFields({
      createOrder: function () {
        return createOrderApi({
          scaMethod: 'SCA_WHEN_REQUIRED',
          cardholderName: ($('card-name') && $('card-name').value.trim()) || '',
          billingAddress: window.DEMO.billing || {},
        })
      },
      onApprove: function (data) {
        var liabilityShift = data.liabilityShift
        console.log('[CP-PROBE] ACDC 3DS liabilityShift (client):', liabilityShift)
        if (!liabilityShift || liabilityShift === 'POSSIBLE') return doCapture(data.orderID)
        return getOrderApi(data.orderID).then(function (result) {
          var authResult = (result.payment_source && result.payment_source.card && result.payment_source.card.authentication_result) || {}
          var threeDS = authResult.three_d_secure || {}
          var ls = authResult.liability_shift
          var enrollment = threeDS.enrollment_status
          var authStatus = threeDS.authentication_status
          if (ls === 'NO' && (enrollment === 'N' || enrollment === 'U' || enrollment === 'B')) {
            return doCapture(data.orderID)
          }
          if (ls === 'UNKNOWN') showResult('✗ 3D Secure unavailable — please retry.', 'error')
          else showResult('✗ 3D Secure declined (enrollment: ' + enrollment + ', auth: ' + authStatus + ') — please try another card.', 'error')
        })
      },
      onError: function (err) { showResult('✗ ' + (err.message || String(err)), 'error') },
      onCancel: function () {
        showResult('3D Secure cancelled — payment not completed.', 'error')
        var b = $('acdc-pay-btn')
        if (b) b.disabled = false
      },
      style: {
        input: { 'font-family': "'Space Mono', monospace", 'font-size': '13px', color: 'inherit' },
        '.invalid': { color: '#EF4455' },
      },
      inputEvents: {
        onChange: function (data) {
          if (data && data.fields) updateFieldStates(data.fields)
        },
      },
    })
    inspect('CardFields instance', cardFields)
    state.cardFields = cardFields

    var eligible = false
    try { eligible = cardFields.isEligible() } catch (e) { eligible = false }
    console.log('[CP-PROBE] ACDC isEligible:', eligible)
    if (seq !== state.renderSeq) return
    if (!eligible) {
      showUnavailable('ACDC Card unavailable: CardFields.isEligible() returned false')
      return
    }
    cardFields.NumberField({ placeholder: '4032030176760800' }).render('#card-number-container')
    cardFields.ExpiryField({ placeholder: 'MM / YY' }).render('#card-expiry-container')
    cardFields.CVVField({ placeholder: '•••' }).render('#card-cvv-container')

    var payBtn = $('acdc-pay-btn')
    if (payBtn) {
      payBtn.addEventListener('click', function () {
        if (!validateAmount()) return
        payBtn.disabled = true
        var billing = window.DEMO.billing || {}
        cardFields.submit({
          billingAddress: {
            addressLine1: billing.addressLine1 || '',
            addressLine2: billing.addressLine2 || '',
            adminArea1: billing.adminArea1 || '',
            adminArea2: billing.adminArea2 || '',
            countryCode: billing.countryCode || '',
            postalCode: billing.postalCode || '',
          },
        }).catch(function (err) {
          showResult('✗ ' + (err.message || String(err)), 'error')
          payBtn.disabled = false
        })
      })
    }
  }

  function escapeAttr(s) {
    return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
  }

  // ── Apple Pay（仅 pp.cwen5.com）──────────────────────────────────────
  function renderApplePay(seq) {
    var container = $('payment-container')
    if (location.hostname !== 'pp.cwen5.com') {
      showUnavailable('Apple Pay is only supported on the pp.cwen5.com domain (current host: ' + location.hostname + ')')
      return
    }
    if (!window.ApplePaySession) {
      showUnavailable('Apple Pay unavailable: this browser does not support ApplePaySession (requires Safari)')
      return
    }
    if (!window.paypal.Applepay) {
      showUnavailable('Apple Pay unavailable: PayPal SDK did not provide the Applepay component')
      return
    }
    container.innerHTML = '<div id="applepay-button-container" class="sdk-loading"><div class="sdk-spinner"></div><span>Loading Apple Pay...</span></div>'

    var applepay = window.paypal.Applepay()
    applepay.config().then(function (config) {
      if (seq !== state.renderSeq) return
      inspect('applepay.config()', config)
      state.applepayInstance = applepay
      state.applepayConfig = config
      var slot = $('applepay-button-container')
      slot.classList.remove('sdk-loading')
      slot.innerHTML = ''
      var btn = document.createElement('apple-pay-button')
      btn.setAttribute('buttonstyle', 'black')
      btn.setAttribute('type', 'buy')
      btn.setAttribute('locale', 'en')
      btn.style.width = '100%'
      btn.style.height = '44px'
      btn.addEventListener('click', function () { onApplePayClick(seq) })
      slot.appendChild(btn)
    }).catch(function (err) {
      if (seq !== state.renderSeq) return
      showResult('✗ Apple Pay config error: ' + (err.message || String(err)), 'error')
    })
  }

  function onApplePayClick(seq) {
    if (!validateAmount()) return
    if (seq !== state.renderSeq || !state.applepayInstance || !state.applepayConfig) return
    var amount = getAmount()
    var currency = getCurrency()
    var zd = isZeroDecimal(currency)
    var value = zd ? String(Math.round(parseFloat(amount))) : parseFloat(amount).toFixed(2)
    var cfg = state.applepayConfig
    var paymentRequest = {
      countryCode: cfg.countryCode,
      currencyCode: currency,
      merchantCapabilities: cfg.merchantCapabilities,
      supportedNetworks: cfg.supportedNetworks,
      requiredBillingContactFields: ['name', 'phone', 'email', 'postalAddress'],
      total: { label: 'Total', amount: value, type: 'final' },
    }
    var session = new ApplePaySession(4, paymentRequest)
    var applepayInstance = state.applepayInstance

    session.onvalidatemerchant = function (event) {
      applepayInstance.validateMerchant({ validationUrl: event.validationURL })
        .then(function (payload) { session.completeMerchantValidation(payload.merchantSession) })
        .catch(function (err) {
          session.abort()
          showResult('✗ Merchant validation failed: ' + (err.message || String(err)), 'error')
        })
    }
    session.onpaymentmethodselected = function () {
      session.completePaymentMethodSelection({ newTotal: { label: 'Total', amount: value, type: 'final' } })
    }
    session.onpaymentauthorized = function (event) {
      var paymentData = event.payment
      var createdOrderId = null
      createOrderApi({})
        .then(function (orderId) {
          createdOrderId = orderId
          return applepayInstance.confirmOrder({
            orderId: createdOrderId,
            token: paymentData.token,
            billingContact: paymentData.billingContact,
            shippingContact: paymentData.shippingContact || null,
          })
        })
        .then(function (confirmResult) {
          var approved = confirmResult && confirmResult.approveApplePayPayment
          if (!approved || approved.status !== 'APPROVED') {
            throw new Error('Apple Pay not approved · status: ' + (approved ? approved.status : 'undefined'))
          }
          return fetch(window.DEMO.urls.captureOrder, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ merchantId: state.merchantId, orderId: createdOrderId }),
          }).then(function (r) { return r.json() })
        })
        .then(function (order) {
          if (order.debugId) showDebug(order.debugId)
          if (order.error) throw new Error(order.error)
          var capture = order.purchase_units &&
                        order.purchase_units[0] &&
                        order.purchase_units[0].payments &&
                        order.purchase_units[0].payments.captures &&
                        order.purchase_units[0].payments.captures[0]
          if (!capture || capture.status !== 'COMPLETED') {
            session.completePayment({ status: ApplePaySession.STATUS_FAILURE })
            showResult('✗ Capture failed · status: ' + (capture ? capture.status : 'unknown'), 'error')
            return
          }
          session.completePayment({ status: ApplePaySession.STATUS_SUCCESS })
          showResult('✓ Payment captured · Order: ' + order.id, 'success')
        })
        .catch(function (err) {
          session.completePayment({ status: ApplePaySession.STATUS_FAILURE })
          showResult('✗ ' + (err.message || String(err)), 'error')
        })
    }
    session.oncancel = function () { console.log('[CP-PROBE] Apple Pay session cancelled by user') }
    session.begin()
  }

  // ── Google Pay ───────────────────────────────────────────────────────
  function renderGooglePay(seq) {
    if (typeof google === 'undefined' || !google.payments) {
      showUnavailable('Google Pay unavailable: the Google Pay SDK is not loaded')
      return
    }
    if (!window.paypal.Googlepay) {
      showUnavailable('Google Pay unavailable: PayPal SDK did not provide the Googlepay component')
      return
    }
    var container = $('payment-container')
    container.innerHTML = '<div id="googlepay-button-container" class="sdk-loading"><div class="sdk-spinner"></div><span>Loading Google Pay...</span></div>'

    var client = new google.payments.api.PaymentsClient({ environment: 'TEST' })
    state.googlepayClient = client

    window.paypal.Googlepay().config().then(function (config) {
      if (seq !== state.renderSeq) return
      inspect('googlepay.config()', config)
      state.googlepayConfig = config
      return client.isReadyToPay({
        apiVersion: 2,
        apiVersionMinor: 0,
        allowedPaymentMethods: config.allowedPaymentMethods,
        existingPaymentMethodRequired: true,
      }).then(function (resp) {
        if (seq !== state.renderSeq) return
        console.log('[CP-PROBE] google isReadyToPay:', resp)
        if (!resp.result) {
          showUnavailable('Google Pay unavailable: Google Pay is not set up on this device or Google account')
          return
        }
        var slot = $('googlepay-button-container')
        slot.classList.remove('sdk-loading')
        slot.innerHTML = ''
        var btn = client.createButton({
          buttonColor: 'black',
          buttonType: 'pay',
          buttonSizeMode: 'fill',
          onClick: function () { onGooglePayClick(seq) },
        })
        slot.appendChild(btn)
      })
    }).catch(function (err) {
      if (seq !== state.renderSeq) return
      showResult('✗ Google Pay config error: ' + (err.message || String(err)), 'error')
    })
  }

  function onGooglePayClick(seq) {
    if (!validateAmount()) return
    if (seq !== state.renderSeq || !state.googlepayConfig || !state.googlepayClient) return
    var config = state.googlepayConfig
    var amount = getAmount()
    var currency = getCurrency()
    var paymentDataRequest = {
      apiVersion: 2,
      apiVersionMinor: 0,
      allowedPaymentMethods: config.allowedPaymentMethods,
      merchantInfo: config.merchantInfo,
      transactionInfo: {
        countryCode: 'US',
        currencyCode: currency,
        totalPriceStatus: 'FINAL',
        totalPrice: amount,
        totalPriceLabel: 'Total',
      },
      shippingAddressRequired: false,
      emailRequired: true,
    }
    var currentOrderID = null

    state.googlepayClient.loadPaymentData(paymentDataRequest)
      .then(function (paymentData) {
        console.log('[CP-PROBE] loadPaymentData resolved, email:', paymentData.email)
        return createOrderApi({
          email: paymentData.email || null,
          scaMethod: 'SCA_WHEN_REQUIRED',
        }).then(function (orderId) {
          currentOrderID = orderId
          console.log('[CP-PROBE] googlepay confirmOrder orderId:', currentOrderID)
          return window.paypal.Googlepay().confirmOrder({
            orderId: currentOrderID,
            paymentMethodData: paymentData.paymentMethodData,
          })
        })
      })
      .then(function (result) {
        inspect('googlepay confirmOrder result', result)
        if (result.status === 'PAYER_ACTION_REQUIRED') {
          return window.paypal.Googlepay().initiatePayerAction({ orderId: currentOrderID })
            .then(function () { return getOrderApi(currentOrderID) })
            .then(function (order) { return handleGooglePay3DS(order, currentOrderID) })
        }
        return doCapture(currentOrderID)
      })
      .catch(function (err) {
        if (err && err.statusCode === 'CANCELED') {
          console.log('[CP-PROBE] user cancelled Google Pay sheet')
          return
        }
        showResult('✗ ' + (err.message || String(err)), 'error')
      })
  }

  function handleGooglePay3DS(order, orderID) {
    var authResult = (order.payment_source && order.payment_source.google_pay && order.payment_source.google_pay.card && order.payment_source.google_pay.card.authentication_result) || {}
    var threeDS = authResult.three_d_secure || {}
    var ls = authResult.liability_shift
    var enrollment = threeDS.enrollment_status
    var authStatus = threeDS.authentication_status
    console.log('[CP-PROBE] Google Pay 3DS:', { liability_shift: ls, enrollment: enrollment, auth: authStatus })
    if (ls === 'POSSIBLE') return doCapture(orderID)
    if (ls === 'NO') {
      if (enrollment === 'N' || enrollment === 'U' || enrollment === 'B') return doCapture(orderID)
      showResult('✗ 3DS rejected · enrollment: ' + enrollment + ' · authStatus: ' + authStatus, 'error')
      return
    }
    if (ls === 'UNKNOWN') {
      showResult('✗ 3DS result unknown · Please retry', 'error')
      return
    }
    showResult('✗ 3DS error · liability_shift: ' + (ls || 'undefined'), 'error')
  }

  // ── 初始化 ───────────────────────────────────────────────────────────
  document.addEventListener('DOMContentLoaded', function () {
    console.log('[connected-v5] checkout.js loaded · mode:', window.DEMO && window.DEMO.mode)
    if (!window.DEMO) return

    var merchantSel = $('merchant-select')
    if (merchantSel) {
      merchantSel.addEventListener('change', function () {
        if (!this.value) {
          state.merchantId = ''
          setRadiosEnabled(false)
          showPlaceholder('Select a merchant first')
          return
        }
        state.merchantId = this.value
        console.log('[CP-PROBE] merchant selected:', state.merchantId)
        setRadiosEnabled(true)
        renderCurrentMethod()
      })
    }

    var radios = document.querySelectorAll('input[name="payment-method"]')
    for (var i = 0; i < radios.length; i++) {
      radios[i].addEventListener('change', function () {
        if (!this.checked) return
        state.method = this.value
        console.log('[CP-PROBE] payment method selected:', state.method)
        renderCurrentMethod()
      })
    }

    loadMerchants()
  })
})()
