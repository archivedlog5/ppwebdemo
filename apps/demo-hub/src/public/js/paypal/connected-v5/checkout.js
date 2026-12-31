/**
 * Connected Path — Checkout（CP4 / CP3 共用）
 * 商户下拉框（所有商户，未就绪置灰）+ 7 个 radio 支付方式；切商户重载 SDK，切 radio 复用。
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
  var MAX_AMOUNT = 30000.00

  // SDK 每个商户只加载一次（全组件），radio 切换只是显示对应控件 / 首次选中懒初始化
  var GOOGLE_PAY_SCRIPT = 'https://pay.google.com/gp/p/js/pay.js'
  var googlePaySdkPromise = null
  var sdkLoadQueue = Promise.resolve()
  var PAYMENT_METHODS = {
    paypal:    { label: 'PayPal',     kind: 'buttons',    funding: 'paypal' },
    paylater:  { label: 'Pay Later',  kind: 'buttons',    funding: 'paylater' },
    venmo:     { label: 'Venmo',      kind: 'buttons',    funding: 'venmo' },
    bcdc:      { label: 'BCDC',       kind: 'buttons',    funding: 'card', expandCardForm: true },
    acdc:      { label: 'ACDC Card',  kind: 'cardfields' },
    applepay:  { label: 'Apple Pay',  kind: 'applepay' },
    googlepay: { label: 'Google Pay', kind: 'googlepay' },
  }

  var state = {
    merchantId: '',
    merchantGeneration: 0,
    orders: new Map(),
    applePayDomain: '',
    method: 'paypal',
    eligibleMethods: {},
    sdkMerchantId: '',   // 当前已加载 SDK 对应的商户（一个商户只加载一次全组件 SDK）
    sdkLoadingFor: '',
    sdkPromise: null,
    rendered: {},        // methodKey -> 是否已为该商户渲染过控件（radio 切换只切显示）
    cardFields: null,
    cardFieldsReady: false,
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

  function getDisbursementMode() {
    var select = $('disbursement-mode')
    return select && select.value === 'DELAYED' ? 'DELAYED' : 'INSTANT'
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
    } else if (num <= 2) {
      err = 'Amount must exceed the ' + (zd ? '2' : '2.00') + ' ' + cur + ' platform fee'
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
      url.searchParams.set('disbursementMode', getDisbursementMode())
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
    var ph = $('payment-placeholder')
    if (!ph) {
      ph = document.createElement('p')
      ph.id = 'payment-placeholder'
      ph.style.cssText = 'color:var(--fg-muted);font-size:13px;text-align:center;margin:24px 0'
      container.appendChild(ph)
    }
    ph.style.display = ''
    ph.textContent = text
    var slots = container.querySelectorAll('.cp-method-slot')
    for (var i = 0; i < slots.length; i++) slots[i].hidden = true
  }

  function hidePlaceholder() {
    var ph = $('payment-placeholder')
    if (ph) ph.style.display = 'none'
  }

  function showUnavailable(reason, slot, prefix) {
    console.warn('[CP-PROBE] unavailable:', reason)
    var host = slot || $('payment-container')
    if (!host) return
    host.innerHTML = ''
    var p = document.createElement('p')
    p.style.cssText = 'color:var(--fg-muted);font-size:13px;text-align:center;margin:24px 0'
    p.textContent = (prefix || 'Unavailable for this merchant: ') + reason
    host.appendChild(p)
  }

  // 每个支付方式一个持久 slot（同一商户内不重建）；radio 切换只切 hidden
  function clearSlots() {
    var container = $('payment-container')
    if (container) container.innerHTML = ''
    state.rendered = {}
    state.cardFieldsReady = false
    resetMethodEligibility()
  }

  function showMethod(methodKey) {
    var container = $('payment-container')
    var method = PAYMENT_METHODS[methodKey]
    if (!container || !method) return
    hidePlaceholder()
    var slots = container.querySelectorAll('.cp-method-slot')
    for (var i = 0; i < slots.length; i++) slots[i].hidden = true

    var slot = container.querySelector('.cp-method-slot[data-method="' + methodKey + '"]')
    if (!slot) {
      slot = document.createElement('div')
      slot.className = 'cp-method-slot'
      slot.setAttribute('data-method', methodKey)
      container.appendChild(slot)
    }
    slot.hidden = false

    if (!state.rendered[methodKey]) {
      state.rendered[methodKey] = true
      if (method.kind === 'buttons') renderButtons(method, slot, methodKey)
      else if (method.kind === 'cardfields') renderCardFields(slot)
      else if (method.kind === 'applepay') renderApplePay(slot)
      else if (method.kind === 'googlepay') renderGooglePay(slot)
    }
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
    for (var i = 0; i < inputs.length; i++) {
      inputs[i].disabled = !enabled || state.eligibleMethods[inputs[i].value] !== true
    }
  }

  function setMethodEligible(method, eligible) {
    state.eligibleMethods[method] = eligible
    var row = $('pm-' + method + '-row')
    var radio = $('pm-' + method)
    if (row) row.hidden = !eligible
    if (radio) radio.disabled = !eligible || !state.merchantId
  }

  function resetMethodEligibility() {
    Object.keys(PAYMENT_METHODS).forEach(function (method) { setMethodEligible(method, false) })
  }

  function selectEligibleMethod() {
    if (state.eligibleMethods[state.method] !== true) {
      state.method = Object.keys(PAYMENT_METHODS).find(function (method) { return state.eligibleMethods[method] === true }) || ''
    }
    var radios = document.querySelectorAll('input[name="payment-method"]')
    for (var i = 0; i < radios.length; i++) radios[i].checked = radios[i].value === state.method
  }

  function showEligibleMethod() {
    selectEligibleMethod()
    if (state.method) showMethod(state.method)
    else showPlaceholder('No eligible payment methods for this merchant.')
  }

  function hideIneligibleMethod(method) {
    if (!state.eligibleMethods[method]) return
    setMethodEligible(method, false)
    if (state.method === method) showEligibleMethod()
  }

  function buttonIsEligible(sdk, funding, expandCardForm) {
    if (!sdk || typeof sdk.Buttons !== 'function' || !sdk.FUNDING || !sdk.FUNDING[funding]) return false
    try {
      var opts = { fundingSource: sdk.FUNDING[funding] }
      if (expandCardForm) opts.expandCardForm = true
      return sdk.Buttons(opts).isEligible() === true
    } catch (err) {
      console.warn('[CP-PROBE] ' + funding + ' eligibility check failed:', err.message || String(err))
      return false
    }
  }

  async function checkPaymentEligibility(sdk) {
    var result = {
      paypal: buttonIsEligible(sdk, 'PAYPAL'),
      paylater: false,
      venmo: buttonIsEligible(sdk, 'VENMO'),
      bcdc: buttonIsEligible(sdk, 'CARD', true),
      acdc: false,
      applepay: false,
      googlepay: false,
    }
    var paylater = buttonIsEligible(sdk, 'PAYLATER')
    var credit = buttonIsEligible(sdk, 'CREDIT')
    result.paylater = paylater || credit
    try {
      if (sdk && typeof sdk.CardFields === 'function') {
        var generation = state.merchantGeneration
        var cardFields = createCardFields(sdk, function () {
          var button = $('acdc-pay-btn')
          if (button && state.cardFieldsReady && generation === state.merchantGeneration) button.disabled = false
        })
        if (cardFields.isEligible() === true) result.acdc = cardFields
      }
    } catch (err) {
      console.warn('[CP-PROBE] ACDC eligibility check failed:', err.message || String(err))
    }
    var wallets = await Promise.allSettled([prepareApplePay(sdk), prepareGooglePay(sdk)])
    wallets.forEach(function (wallet, index) {
      var method = index === 0 ? 'applepay' : 'googlepay'
      if (wallet.status === 'fulfilled') result[method] = wallet.value
      else console.warn('[CP-PROBE] ' + method + ' eligibility check failed:', wallet.reason)
    })
    return result
  }

  function applyPaymentEligibility(result) {
    state.cardFields = result.acdc || null
    if (result.applepay) {
      state.applepayInstance = result.applepay.instance
      state.applepayConfig = result.applepay.config
    }
    if (result.googlepay) {
      state.googlepayClient = result.googlepay.client
      state.googlepayConfig = result.googlepay.config
    }
    Object.keys(PAYMENT_METHODS).forEach(function (method) {
      var eligible = Boolean(result[method])
      console.log('[CP-PROBE] ' + method + ' radio isEligible:', eligible)
      setMethodEligible(method, eligible)
    })
    selectEligibleMethod()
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
        opt.setAttribute('data-applepay-domain', m.apple_pay_domain || '')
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
    resetMethodEligibility()
    setRadiosEnabled(false)
    showPlaceholder('Select a merchant first')
    var params = new URL(window.location.href).searchParams
    var requestedId = params.get('merchantId')
    if (ready.some(function (m) { return m.merchant_id === requestedId && m.apple_pay_domain === location.hostname })) {
      var method = params.get('method')
      if (Object.prototype.hasOwnProperty.call(PAYMENT_METHODS, method)) {
        var radio = document.querySelector('input[name="payment-method"][value="' + method + '"]')
        if (radio) {
          radio.checked = true
          state.method = method
        }
      }
      sel.value = requestedId
      sel.dispatchEvent(new Event('change'))
    } else if (isMerchantHost(location.hostname)) {
      window.location.assign(merchantCheckoutUrl('pp.cwen5.com'))
    }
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

  // ── Apple Pay domain registration probe (CP3 / CP4 share the API) ──
  function isMerchantHost(host) {
    return host === 'cpmerchant1.cwen5.com' || host === 'cpmerchant2.cwen5.com'
  }

  function merchantCheckoutUrl(host) {
    var url = new URL('https://' + (host || state.applePayDomain) + '/paypal/connected-v5/checkout-' + window.DEMO.mode)
    if (state.merchantId) url.searchParams.set('merchantId', state.merchantId)
    url.searchParams.set('currency', getCurrency())
    url.searchParams.set('amount', getAmount())
    url.searchParams.set('method', state.method)
    url.searchParams.set('disbursementMode', getDisbursementMode())
    return url.toString()
  }

  function updateApplePayDomain() {
    var panel = $('applepay-domain-panel')
    if (!panel) return
    var selected = $('merchant-select').selectedOptions[0]
    state.applePayDomain = state.merchantId && selected ? selected.getAttribute('data-applepay-domain') || '' : ''
    panel.hidden = !state.applePayDomain
    $('applepay-domain-status').textContent = ''
    $('applepay-domain-details').hidden = true
    $('applepay-domain-response').textContent = ''
    if (!state.applePayDomain) {
      if (isMerchantHost(location.hostname)) {
        window.location.assign(merchantCheckoutUrl('pp.cwen5.com'))
        return true
      }
      return false
    }
    $('applepay-domain-name').textContent = state.applePayDomain
    var url = merchantCheckoutUrl()
    $('applepay-domain-checkout').href = url
    var host = location.hostname
    if (host !== state.applePayDomain && (host === 'pp.cwen5.com' || isMerchantHost(host))) {
      setRadiosEnabled(false)
      showPlaceholder('Opening ' + state.applePayDomain + '...')
      window.location.assign(url)
      return true
    }
    if (host === state.applePayDomain && location.protocol === 'https:') window.history.replaceState(null, '', url)
    inspectApplePayDomain('check')
    return false
  }

  async function inspectApplePayDomain(action) {
    if (!state.merchantId || !state.applePayDomain) return
    var generation = state.merchantGeneration
    var merchantId = state.merchantId
    var endpoint = window.DEMO.urls.applePayDomains
    var status = $('applepay-domain-status')
    var checkButton = $('applepay-domain-check')
    var registerButton = $('applepay-domain-register')
    var unregisterButton = $('applepay-domain-unregister')
    var modifying = action === 'register' || action === 'unregister'
    var actionLabel = action === 'unregister' ? 'Unregister' : 'Register'
    var responses = {}
    checkButton.disabled = registerButton.disabled = unregisterButton.disabled = true
    status.textContent = modifying ? actionLabel + 'ing domain...' : 'Checking domain...'
    try {
      if (modifying) {
        var actionResponse = await fetch(action === 'unregister' ? endpoint + '/unregister' : endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ merchantId: merchantId }),
        })
        responses[action] = await actionResponse.json()
        if (state.merchantGeneration !== generation) return
        showDebug(responses[action].debugId)
        if (!actionResponse.ok) throw new Error(actionLabel + ' HTTP ' + (responses[action].apiStatus || actionResponse.status) + ' · ' + (responses[action].error || 'Request failed'))
      }
      var check = await fetch(endpoint + '?merchantId=' + encodeURIComponent(merchantId))
      responses.check = await check.json()
      if (state.merchantGeneration !== generation) return
      showDebug(responses.check.debugId)
      if (!check.ok) throw new Error('Check HTTP ' + (responses.check.apiStatus || check.status) + ' · ' + (responses.check.error || 'Request failed'))
      var registered = responses.check.registered
      var label = registered === true ? 'Registered' : registered === false ? 'Not registered' : 'Registration status unknown — inspect API response'
      var domains = responses.check.response && responses.check.response.wallet_domains
      var pageInfo = responses.check.pageSize ? ' · page_size=' + responses.check.pageSize : ''
      if (Array.isArray(domains)) pageInfo += ' · Domains returned: ' + domains.length
      status.textContent = (modifying ? actionLabel + ' HTTP ' + responses[action].apiStatus + ' · ' : '') +
        'Check HTTP ' + responses.check.apiStatus + ' · ' + label + pageInfo
    } catch (err) {
      if (state.merchantGeneration === generation) status.textContent = 'Apple Pay domain API error: ' + (err.message || String(err))
    } finally {
      if (state.merchantGeneration === generation) {
        $('applepay-domain-response').textContent = JSON.stringify(responses, null, 2)
        $('applepay-domain-details').hidden = Object.keys(responses).length === 0
        checkButton.disabled = registerButton.disabled = unregisterButton.disabled = false
      }
    }
  }

  // ── SDK 加载（切换商户时重载，失败可重试）─────────────────────────────
  function loadScript(src, attrs) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script')
      s.src = src
      if (attrs) Object.keys(attrs).forEach(function (k) { s.setAttribute(k, attrs[k]) })
      s.onload = function () { resolve() }
      s.onerror = function () {
        s.remove()
        reject(new Error('Failed to load script: ' + src))
      }
      document.head.appendChild(s)
    })
  }

  function removeSdk() {
    // PayPal SDK v5 会注册全局 custom element（paypal-buttons）和 zoid 监听；
    // 重载 SDK 前必须调用它自己的 __internal_destroy__ 清理，否则新 SDK bootstrap 会报
    // "Can not register multiple components with the same tag: paypal-buttons"
    try {
      if (window.paypal && typeof window.paypal.__internal_destroy__ === 'function') {
        window.paypal.__internal_destroy__()
      }
    } catch (e) {
      console.warn('[CP-PROBE] __internal_destroy__ failed:', e && e.message)
    }
    var old = document.querySelectorAll('script[data-cp-sdk]')
    for (var i = 0; i < old.length; i++) old[i].remove()
    window.paypal = undefined
    state.cardFields = null
    state.cardFieldsReady = false
    state.applepayInstance = null
    state.applepayConfig = null
    state.googlepayConfig = null
    state.googlepayClient = null
  }

  // 每个商户只加载一次「全组件」SDK（buttons + card-fields + applepay + googlepay），
  // radio 切换只切显示 / 懒初始化控件，不再重载 SDK；换商户才重载（先 __internal_destroy__）。
  function loadPaypalSdk(merchantId) {
    removeSdk()
    var params =
      'client-id=' + encodeURIComponent(window.DEMO.partnerClientId) +
      '&merchant-id=' + encodeURIComponent(merchantId) +
      '&components=buttons,card-fields,funding-eligibility,applepay,googlepay' +
      '&enable-funding=paylater,credit,venmo' +
      '&buyer-country=US' +
      '&currency=' + encodeURIComponent(getCurrency())
    var attrs = { 'data-cp-sdk': '1' }
    if (window.DEMO.bnCode) attrs['data-partner-attribution-id'] = window.DEMO.bnCode
    console.log('[CP-PROBE] load PayPal SDK (all components):', params, attrs)
    return loadScript('https://www.paypal.com/sdk/js?' + params, attrs)
  }

  function ensureSdkLoaded(merchantId) {
    if (state.sdkMerchantId === merchantId && window.paypal) return Promise.resolve()
    if (state.sdkLoadingFor === merchantId && state.sdkPromise) return state.sdkPromise
    state.sdkLoadingFor = merchantId
    state.sdkMerchantId = ''
    // SDK v5 使用全局 window.paypal，串行加载可防止切换商户时旧脚本覆盖新实例。
    var pending = sdkLoadQueue.then(function () {
      if (state.sdkPromise !== pending) return
      return loadPaypalSdk(merchantId)
    }).then(function () {
      if (state.sdkPromise !== pending) return
      if (!window.paypal) throw new Error('PayPal SDK failed to initialize')
      return checkPaymentEligibility(window.paypal)
    }).then(function (eligibility) {
      if (state.sdkPromise !== pending) return
      applyPaymentEligibility(eligibility)
      state.sdkMerchantId = merchantId
    }).catch(function (err) {
      if (state.sdkPromise === pending) {
        state.sdkPromise = null
        state.sdkLoadingFor = ''
        state.sdkMerchantId = ''
      }
      throw err
    })
    state.sdkPromise = pending
    sdkLoadQueue = pending.catch(function () {})
    return pending
  }

  // ── 后端 API ─────────────────────────────────────────────────────────
  function createOrderApi(extra) {
    if (!validateAmount()) return Promise.reject(new Error('Invalid amount'))
    var body = Object.assign({
      merchantId: state.merchantId,
      amount: getAmount(),
      currency: getCurrency(),
      paymentMethod: state.method,
      disbursementMode: getDisbursementMode(),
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
        state.orders.set(d.id, { merchantId: body.merchantId, mode: body.disbursementMode })
        return d.id
      })
  }

  function captureOrderApi(orderID) {
    return fetch(window.DEMO.urls.captureOrder, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ merchantId: state.orders.get(orderID)?.merchantId || state.merchantId, orderId: orderID }),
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
        return order
      })
  }

  function showDisbursementPanel() {
    var panel = $('disbursement-panel')
    if (panel) panel.hidden = getDisbursementMode() !== 'DELAYED'
  }

  function resetDisbursementResult() {
    var result = $('disbursement-result')
    if (result) {
      result.textContent = ''
      result.className = 'result-msg'
    }
    var debug = $('disbursement-debug')
    if (debug) debug.textContent = ''
    var details = $('disbursement-details')
    if (details) details.hidden = true
    var button = $('disburse-money')
    if (button) button.disabled = false
  }

  function completeCapture(order, orderID) {
    var unit = order.purchase_units && order.purchase_units[0]
    var capture = unit && unit.payments && unit.payments.captures && unit.payments.captures[0]
    if (!capture || capture.status !== 'COMPLETED') {
      showResult('✗ Capture failed · status: ' + (capture ? capture.status : 'unknown'), 'error')
      return false
    }
    var context = state.orders.get(orderID)
    var mode = unit.payment_instruction?.disbursement_mode || context?.mode
    var merchantId = context?.merchantId || state.merchantId
    var delayed = mode === 'DELAYED'
    showResult('✓ Payment captured · Order: ' + order.id + (delayed ? ' · Awaiting disbursement · Capture: ' + capture.id : ''), 'success')
    if (delayed && merchantId === state.merchantId && $('disbursement-order-id')) {
      $('disbursement-mode').value = 'DELAYED'
      $('disbursement-order-id').value = orderID
      resetDisbursementResult()
      showDisbursementPanel()
    }
    return true
  }

  function doCapture(orderID) {
    return captureOrderApi(orderID).then(function (order) { return completeCapture(order, orderID) })
  }

  async function disburseMoney() {
    var input = $('disbursement-order-id')
    var orderID = input.value.trim()
    var merchantId = state.merchantId
    var button = $('disburse-money')
    var result = $('disbursement-result')
    if (!merchantId || !orderID) {
      result.className = 'result-msg error'
      result.textContent = 'Select the merchant and enter a captured delayed Order ID.'
      return
    }
    resetDisbursementResult()
    button.disabled = true
    input.disabled = true
    result.textContent = 'Disbursing captured funds...'
    try {
      var response = await fetch(window.DEMO.urls.disburse, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ merchantId: merchantId, orderId: orderID }),
      })
      var data = await response.json()
      $('disbursement-debug').textContent = 'PayPal-Debug-Id: ' + (data.debugId || '—') + (data.orderDebugId ? ' · Order lookup: ' + data.orderDebugId : '')
      $('disbursement-response').textContent = JSON.stringify(data, null, 2)
      $('disbursement-details').hidden = false
      if (!response.ok || data.error) throw new Error(data.error || 'HTTP ' + response.status)
      result.className = 'result-msg success'
      result.textContent = '✓ Disbursement API HTTP ' + data.apiStatus + ' · Capture: ' + data.referenceId
    } catch (error) {
      result.className = 'result-msg error'
      result.textContent = '✗ Disbursement failed: ' + (error.message || String(error))
      button.disabled = false
    } finally {
      input.disabled = false
    }
  }

  function getOrderApi(orderID) {
    var url = window.DEMO.urls.getOrder.replace(':orderID', encodeURIComponent(orderID)) +
      '?merchantId=' + encodeURIComponent(state.orders.get(orderID)?.merchantId || state.merchantId)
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
    var merchantId = state.merchantId
    var merchantGeneration = state.merchantGeneration
    clearResult()

    // SDK 已为该商户加载过 → 直接显示对应控件（首次选中才初始化），不重载 SDK
    if (state.sdkMerchantId === merchantId && window.paypal) {
      showEligibleMethod()
      return
    }

    showPlaceholder('Checking payment method eligibility...')
    ensureSdkLoaded(merchantId)
      .then(function () {
        if (state.merchantGeneration !== merchantGeneration) return
        if (state.sdkMerchantId !== merchantId) return
        inspect('paypal SDK object (all components)', window.paypal)
        showEligibleMethod()
      })
      .catch(function (err) {
        if (state.merchantGeneration !== merchantGeneration) return
        showPlaceholder('PayPal SDK failed to load. ')
        var placeholder = $('payment-placeholder')
        if (placeholder) {
          var retry = document.createElement('button')
          retry.type = 'button'
          retry.textContent = 'Retry SDK loading'
          retry.addEventListener('click', renderCurrentMethod)
          placeholder.appendChild(retry)
        }
        showResult('✗ PayPal SDK load error: ' + (err.message || String(err)), 'error')
      })
  }

  // ── buttons：PayPal / Pay Later / Venmo / BCDC ───────────────────────
  async function renderButtons(method, slot, methodKey) {
    slot.innerHTML = ''
    var sources = [{ funding: method.funding, label: method.label }]
    if (method.funding === 'paylater') sources.push({ funding: 'credit', label: 'PayPal Credit' })
    var buttonSlots = []
    var results = await Promise.all(sources.map(function (source) {
      var btnSlot = document.createElement('div')
      btnSlot.className = 'cp-btn-slot'
      slot.appendChild(btnSlot)
      buttonSlots.push(btnSlot)
      return renderFundingButton(source, method, methodKey, btnSlot)
    }))
    if (!slot.isConnected) return
    if (results.every(function (result) { return result === 'ineligible' })) hideIneligibleMethod(methodKey)
    if (results.indexOf('rendered') !== -1) {
      results.forEach(function (result, index) {
        if (result === 'ineligible') buttonSlots[index].remove()
      })
    }
    if (results.some(function (result) { return result === 'error' })) {
      state.rendered[methodKey] = false
    }
  }

  async function renderFundingButton(source, method, methodKey, slot) {
    var prefix = source.label + ' unavailable: '
    var stage = 'PayPal Buttons initialization failed'
    var FUNDING_KEY = { paypal: 'PAYPAL', paylater: 'PAYLATER', credit: 'CREDIT', venmo: 'VENMO', card: 'CARD' }
    try {
      if (!window.paypal || typeof window.paypal.Buttons !== 'function') {
        throw new Error('PayPal SDK did not provide the Buttons component')
      }
      var fundingSource = window.paypal.FUNDING && window.paypal.FUNDING[FUNDING_KEY[source.funding]]
      if (!fundingSource) throw new Error('PayPal SDK did not provide the ' + FUNDING_KEY[source.funding] + ' funding source')
      var opts = {
        fundingSource: fundingSource,
        createOrder: function () { return createOrderApi({ paymentMethod: methodKey }) },
        onApprove: function (data) { return doCapture(data.orderID) },
        onCancel: function () { showResult('Payment cancelled.', 'error') },
        onError: function (err) { showResult('✗ ' + source.label + ' payment error: ' + (err.message || String(err)), 'error') },
      }
      if (method.expandCardForm) opts.expandCardForm = true
      var btn = window.paypal.Buttons(opts)
      inspect('Buttons(' + source.funding + ')', btn)
      stage = 'eligibility check failed'
      var eligible = btn.isEligible()
      console.log('[CP-PROBE] ' + source.label + ' isEligible:', eligible)
      if (!eligible) {
        var reason = 'not eligible for the current merchant or buyer environment (isEligible=false)'
        showUnavailable(reason, slot, prefix)
        return 'ineligible'
      }
      stage = 'button rendering failed'
      await btn.render(slot)
      return 'rendered'
    } catch (err) {
      if (slot.isConnected) showUnavailable(stage + ': ' + (err.message || String(err)), slot, prefix)
      return 'error'
    }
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

  function createCardFields(sdk, enablePayButton) {
    return sdk.CardFields({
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
          if (result.error) throw new Error(result.error)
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
      onError: function (err) {
        showResult('✗ ACDC payment error: ' + (err.message || String(err)), 'error')
        enablePayButton()
      },
      onCancel: function () {
        showResult('3D Secure cancelled — payment not completed.', 'error')
        enablePayButton()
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
  }

  async function renderCardFields(slot) {
    var prefix = 'ACDC Card unavailable: '
    var stage = 'CardFields initialization failed'
    if (!window.paypal || typeof window.paypal.CardFields !== 'function') {
      showUnavailable('PayPal SDK did not provide the CardFields component', slot, prefix)
      state.rendered.acdc = false
      return
    }
    slot.innerHTML =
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
      '<button id="acdc-pay-btn" class="pay-btn pay-btn-paypal" type="button" disabled>Pay Now</button>' +
      '<div class="test-hint">Test card: <strong>4032030176760800</strong> · Any future date · Any CVV</div>'

    var payBtn = slot.querySelector('#acdc-pay-btn')
    var fieldsReady = false
    state.cardFieldsReady = false
    try {
      var cardFields = state.cardFields || createCardFields(window.paypal, function () {
        if (payBtn && fieldsReady) payBtn.disabled = false
      })
      inspect('CardFields instance', cardFields)
      stage = 'CardFields eligibility check failed'
      var eligible = cardFields.isEligible()
      console.log('[CP-PROBE] ACDC isEligible:', eligible)
      if (!eligible) {
        showUnavailable('CardFields.isEligible() returned false for this merchant or buyer environment', slot, prefix)
        hideIneligibleMethod('acdc')
        return
      }
      stage = 'CardFields rendering failed'
      await Promise.all([
        cardFields.NumberField({ placeholder: '4032030176760800' }).render('#card-number-container'),
        cardFields.ExpiryField({ placeholder: 'MM / YY' }).render('#card-expiry-container'),
        cardFields.CVVField({ placeholder: '•••' }).render('#card-cvv-container'),
      ])
      if (!slot.isConnected) return
      state.cardFields = cardFields
      if (!payBtn) throw new Error('Pay Now button is missing')
      fieldsReady = true
      state.cardFieldsReady = true
      payBtn.disabled = false
      payBtn.addEventListener('click', async function () {
        if (payBtn.disabled || !validateAmount()) return
        payBtn.disabled = true
        clearResult()
        try {
          var form = await cardFields.getState()
          if (!slot.isConnected) return
          if (form && form.fields) updateFieldStates(form.fields)
          if (!form || form.isFormValid !== true) {
            var errors = form && form.errors && form.errors.length ? ' (' + form.errors.join(', ') + ')' : ''
            showResult('✗ Please complete valid card details' + errors + '.', 'error')
            return
          }
          var billing = window.DEMO.billing || {}
          await cardFields.submit({
            billingAddress: {
              addressLine1: billing.addressLine1 || '',
              addressLine2: billing.addressLine2 || '',
              adminArea1: billing.adminArea1 || '',
              adminArea2: billing.adminArea2 || '',
              countryCode: billing.countryCode || '',
              postalCode: billing.postalCode || '',
            },
          })
        } catch (err) {
          if (slot.isConnected) showResult('✗ ACDC payment error: ' + (err.message || String(err)), 'error')
        } finally {
          payBtn.disabled = false
        }
      })
    } catch (err) {
      if (!slot.isConnected) return
      state.cardFields = null
      state.cardFieldsReady = false
      state.rendered.acdc = false
      showUnavailable(stage + ': ' + (err.message || String(err)), slot, prefix)
    }
  }

  function escapeAttr(s) {
    return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
  }

  // ── Apple Pay（旧 pp 域名及当前商户的测试域名）────────────────────────
  async function prepareApplePay(sdk) {
    if (!sdk || typeof sdk.Applepay !== 'function') throw new Error('PayPal SDK did not provide the Applepay component')
    if (location.hostname !== 'pp.cwen5.com' && location.hostname !== state.applePayDomain) {
      throw new Error('Apple Pay requires the selected merchant domain')
    }
    if (!window.customElements || !window.customElements.get('apple-pay-button')) throw new Error('Apple Pay SDK was not loaded or initialized')
    if (!window.ApplePaySession) throw new Error('ApplePaySession is unavailable')
    if (!window.ApplePaySession.supportsVersion(4)) throw new Error('Apple Pay session version 4 is unsupported')
    if (!window.ApplePaySession.canMakePayments()) throw new Error('this device or browser cannot make Apple Pay payments')
    var instance = sdk.Applepay()
    var config = await instance.config()
    inspect('applepay.config()', config)
    if (!config || config.isEligible !== true) throw new Error('merchant is not eligible for Apple Pay')
    return { instance: instance, config: config }
  }

  function renderApplePay(slot) {
    if (!state.applepayInstance || !state.applepayConfig) {
      hideIneligibleMethod('applepay')
      return
    }
    var btn = document.createElement('apple-pay-button')
    btn.setAttribute('buttonstyle', 'black')
    btn.setAttribute('type', 'buy')
    btn.setAttribute('locale', 'en')
    btn.style.width = '100%'
    btn.style.height = '44px'
    btn.addEventListener('click', function () { onApplePayClick() })
    slot.innerHTML = ''
    slot.appendChild(btn)
  }

  function onApplePayClick() {
    if (!validateAmount()) return
    if (!state.applepayInstance || !state.applepayConfig) return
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
          return captureOrderApi(createdOrderId)
        })
        .then(function (order) {
          var completed = completeCapture(order, createdOrderId)
          session.completePayment({ status: completed ? ApplePaySession.STATUS_SUCCESS : ApplePaySession.STATUS_FAILURE })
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
  function hasGooglePaySdk() {
    return window.google && window.google.payments && window.google.payments.api &&
      typeof window.google.payments.api.PaymentsClient === 'function'
  }

  function ensureGooglePaySdk() {
    if (hasGooglePaySdk()) return Promise.resolve()
    if (!googlePaySdkPromise) {
      googlePaySdkPromise = loadScript(GOOGLE_PAY_SCRIPT, { 'data-cp-extra': '1' })
        .then(function () { googlePaySdkPromise = null })
        .catch(function (err) {
          googlePaySdkPromise = null
          throw err
        })
    }
    return googlePaySdkPromise
  }

  async function prepareGooglePay(sdk) {
    if (!sdk || typeof sdk.Googlepay !== 'function') throw new Error('PayPal SDK did not provide the Googlepay component')
    await ensureGooglePaySdk()
    if (!hasGooglePaySdk()) throw new Error('Google Pay PaymentsClient is unavailable')
    var client = new window.google.payments.api.PaymentsClient({ environment: 'TEST' })
    var config = await sdk.Googlepay().config()
    inspect('googlepay.config()', config)
    if (!config || !Array.isArray(config.allowedPaymentMethods) || !config.allowedPaymentMethods.length ||
        !config.merchantInfo || typeof config.merchantInfo !== 'object' || Array.isArray(config.merchantInfo)) {
      throw new Error('allowedPaymentMethods or merchantInfo is missing or invalid')
    }
    var resp = await client.isReadyToPay({
      apiVersion: 2,
      apiVersionMinor: 0,
      allowedPaymentMethods: config.allowedPaymentMethods,
    })
    console.log('[CP-PROBE] google isReadyToPay:', resp)
    if (!resp || resp.result !== true) throw new Error('this device or browser cannot make Google Pay payments with the supported payment methods')
    return { client: client, config: config }
  }

  function renderGooglePay(slot) {
    if (!state.googlepayClient || !state.googlepayConfig) {
      hideIneligibleMethod('googlepay')
      return
    }
    try {
      var btn = state.googlepayClient.createButton({
        buttonColor: 'black',
        buttonType: 'pay',
        buttonSizeMode: 'fill',
        onClick: function () { onGooglePayClick() },
      })
      slot.innerHTML = ''
      slot.appendChild(btn)
    } catch (err) {
      showUnavailable('button rendering failed: ' + (err.message || String(err)), slot, 'Google Pay unavailable: ')
      state.rendered.googlepay = false
    }
  }

  function onGooglePayClick() {
    if (!validateAmount()) return
    if (!state.googlepayConfig || !state.googlepayClient) return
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

    var disbursementSelect = $('disbursement-mode')
    if (disbursementSelect) disbursementSelect.addEventListener('change', showDisbursementPanel)
    var disbursementOrder = $('disbursement-order-id')
    if (disbursementOrder) disbursementOrder.addEventListener('input', resetDisbursementResult)
    var disbursementButton = $('disburse-money')
    if (disbursementButton) disbursementButton.addEventListener('click', disburseMoney)
    showDisbursementPanel()

    var merchantSel = $('merchant-select')
    if (merchantSel) {
      merchantSel.addEventListener('change', function () {
        state.merchantGeneration++
        if (disbursementOrder) disbursementOrder.value = ''
        resetDisbursementResult()
        if (!this.value) {
          state.merchantId = ''
          state.sdkMerchantId = ''
          state.sdkLoadingFor = ''
          state.sdkPromise = null
          clearSlots()
          setRadiosEnabled(false)
          showPlaceholder('Select a merchant first')
          updateApplePayDomain()
          return
        }
        state.merchantId = this.value
        state.sdkMerchantId = ''
        state.sdkLoadingFor = ''
        state.sdkPromise = null
        clearSlots()
        if (updateApplePayDomain()) return
        console.log('[CP-PROBE] merchant selected:', state.merchantId)
        setRadiosEnabled(true)
        renderCurrentMethod()
      })
    }

    var checkDomain = $('applepay-domain-check')
    var registerDomain = $('applepay-domain-register')
    var unregisterDomain = $('applepay-domain-unregister')
    if (checkDomain) checkDomain.addEventListener('click', function () { inspectApplePayDomain('check') })
    if (registerDomain) registerDomain.addEventListener('click', function () { inspectApplePayDomain('register') })
    if (unregisterDomain) unregisterDomain.addEventListener('click', function () { inspectApplePayDomain('unregister') })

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
