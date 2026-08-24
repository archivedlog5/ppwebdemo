'use strict'

/* Custom: Branded / Basic Apple Pay (v6) — PayPal-hosted popup.
   Auth = HK client token (intent=sdk_init). CN account's merchant country config returns an
   invalid country code (e.g. "C2"), which breaks Apple's ApplePaySession inside PayPal's hosted
   bundle — using dedicated HK sandbox account for this demo. Bare create-order body per PDF
   (no payment_source). */
const { Router }                               = require('express')
const fetch                                    = require('node-fetch')
const { getProduct, getProviderProducts }      = require('../../../config/products')
const { getHKToken, getHKClientToken, API, getHeaders } = require('../../../config/paypal')
const C                                        = require('../../../config/constants')

function resolveCurrency(v) {
  return C.SUPPORTED_CURRENCIES.includes(v) ? v : C.DEFAULT_CURRENCY
}

const router   = Router()
const PROVIDER = 'paypal'
const SDK      = 'jssdk-v6'
const KEY      = 'applepay-branded-ecm'

// GET page
router.get(`/${KEY}`, (req, res) => {
  const product  = getProduct(PROVIDER, SDK, KEY)
  const currency = resolveCurrency(req.query.currency)
  const addr     = C.SANDBOX_SHIPPING.address
  res.render(`${PROVIDER}/jssdk-v6/${KEY}`, {
    title:             product?.displayName ?? 'Apple Pay (Branded / Hosted)',
    provider:          PROVIDER,
    sdkVersion:        SDK,
    currentProductKey: KEY,
    currentSdkVersion: SDK,
    sidebarProducts:   getProviderProducts(PROVIDER),
    showSidebar:       true,
    supportedCurrencies: C.SUPPORTED_CURRENCIES,
    defaultAmount:     req.query.amount || C.DEFAULT_AMOUNT,
    currency,
    sandboxShipping: {
      name:         C.SANDBOX_SHIPPING.name.full_name,
      addressLine1: addr.address_line_1,
      adminArea2:   addr.admin_area_2,
      adminArea1:   addr.admin_area_1,
      postalCode:   addr.postal_code,
      countryCode:  addr.country_code,
    },
  })
})

// Browser-safe HK client token (intent=sdk_init)
router.get(`/api/${KEY}/client-token`, async (req, res) => {
  try {
    const clientToken = await getHKClientToken({ intent: 'sdk_init' })
    res.json({ clientToken })
  } catch (err) {
    console.error('[applepay-branded-ecm] client-token error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

// create-order (bare order per PDF: no payment_source — hosted Apple Pay session attaches it)
router.post(`/api/${KEY}/create-order`, async (req, res) => {
  try {
    const amount    = req.body.amount || C.DEFAULT_AMOUNT
    const currency  = resolveCurrency(req.body.currency)
    const amountErr = C.validateAmount(amount, currency)
    if (amountErr) return res.status(400).json({ error: amountErr })

    const token = await getHKToken()
    const zd    = C.isZeroDecimal(currency)
    const val   = zd ? String(Math.round(parseFloat(amount))) : parseFloat(amount).toFixed(2)
    const amt   = (c) => ({ currency_code: c, value: val })

    const body = {
      intent: C.INTENT.CAPTURE,
      purchase_units: [{
        reference_id:    C.DEMO_REFERENCE_ID,
        description:     C.DEMO_DESCRIPTION,
        invoice_id:      `INV-${Date.now()}`,
        custom_id:       C.DEMO_CUSTOM_ID,
        soft_descriptor: C.DEMO_SOFT_DESCRIPTOR,
        amount: { currency_code: currency, value: val, breakdown: { item_total: amt(currency) } },
        items:    [{ ...C.DEMO_ITEM, unit_amount: amt(currency) }],
        shipping: C.SANDBOX_SHIPPING,
      }],
    }

    const r     = await fetch(`${API}/v2/checkout/orders`, {
      method:  'POST',
      headers: getHeaders(token),
      body:    JSON.stringify(body),
    })
    const order = await r.json()
    if (!r.ok) return res.status(r.status).json({ error: order.message, details: order })
    res.json({ orderId: order.id })  // V6-1: lowercase d
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// capture-order
router.post(`/api/${KEY}/capture-order`, async (req, res) => {
  try {
    const { orderId } = req.body  // V6-1: lowercase d
    if (!orderId) return res.status(400).json({ error: 'orderId required' })
    const token = await getHKToken()
    const r     = await fetch(`${API}/v2/checkout/orders/${orderId}/capture`, {
      method:  'POST',
      headers: getHeaders(token),
    })
    const data = await r.json()
    if (!r.ok) return res.status(r.status).json({ error: data.message, details: data })
    res.json(data)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

module.exports = router
