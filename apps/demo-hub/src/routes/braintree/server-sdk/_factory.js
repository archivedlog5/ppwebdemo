/**
 * Route factory for Braintree server-sdk demos.
 *
 * GET  /{productKey}                     → generate clientToken → render EJS
 * POST /api/{productKey}/transaction     → nonce + amount → transaction.sale → result
 *
 * Each product file provides buildTransaction(nonce, amount, extra) with its own
 * transaction params — the factory only owns the scaffold.
 */
const { Router } = require('express')
const { getGateway } = require('./_config')
const { getProduct, getProviderProducts } = require('../../../config/products')

const PROVIDER    = 'braintree'
const SDK_VERSION = 'server-sdk'
const DEFAULT_AMOUNT = '10.00'

/**
 * @param {string}   config.productKey
 * @param {string}   config.view              EJS path, e.g. 'braintree/server-sdk/dropin-ui'
 * @param {function} config.buildTransaction  (nonce, amount, extra) => braintree sale params (sync or async)
 * @param {string}   [config.region]          Braintree account region, default 'us'
 * @param {object|function} [config.extraVars]  Extra vars injected into EJS render.
 *        May be a plain object, or a function (req) => object for dynamic vars
 *        (e.g. websdk-jsv5-paypal-onetime-direct-load builds paypalSdkUrl per currency).
 */
function createBraintreeRoute({ productKey, view, buildTransaction, region = 'us', extraVars, clientTokenOptions }) {
  const router = Router()

  router.get(`/${productKey}`, async (req, res) => {
    try {
      const gateway = getGateway(region)
      const tokenOpts = clientTokenOptions ? clientTokenOptions(req) : {}
      const { clientToken } = await gateway.clientToken.generate(tokenOpts)
      const product = getProduct(PROVIDER, SDK_VERSION, productKey)
      const extraVarsValue = typeof extraVars === 'function' ? extraVars(req) : (extraVars || {})
      res.render(view, {
        title:             product?.displayName ?? productKey,
        provider:          PROVIDER,
        sdkVersion:        SDK_VERSION,
        currentProductKey: productKey,
        currentSdkVersion: SDK_VERSION,
        sidebarProducts:   getProviderProducts(PROVIDER),
        showSidebar:       true,
        clientToken,
        defaultAmount:     req.query.amount || DEFAULT_AMOUNT,
        currency:          req.query.currency || 'USD',
        ...extraVarsValue,
      })
    } catch (err) {
      console.error(`[braintree/${productKey}] GET error:`, err.message)
      res.status(500).send('Failed to load demo: ' + err.message)
    }
  })

  router.post(`/api/${productKey}/transaction`, async (req, res) => {
    try {
      const { nonce, amount, ...extra } = req.body
      if (!nonce) return res.status(400).json({ error: 'nonce required' })
      const amt = parseFloat(amount) > 0 ? parseFloat(amount).toFixed(2) : DEFAULT_AMOUNT
      const gateway = getGateway(region)
      const params = await buildTransaction(nonce, amt, extra)
      const result = await gateway.transaction.sale(params)
      if (!result.success) {
        return res.status(400).json({ error: result.message })
      }
      const tx = result.transaction
      res.json({
        transactionId:         tx.id,
        status:                tx.status,
        paymentInstrumentType: tx.paymentInstrumentType,
        transaction:           tx,  // 完整 transaction 对象，前端 showResponseData + inspect 用
      })
    } catch (err) {
      console.error(`[braintree/${productKey}] transaction error:`, err.message)
      res.status(500).json({ error: err.message })
    }
  })

  return router
}

module.exports = { createBraintreeRoute, DEFAULT_AMOUNT }
