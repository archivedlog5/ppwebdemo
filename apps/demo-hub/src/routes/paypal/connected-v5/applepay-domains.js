const { Router } = require('express');
const merchants = require('../../../config/connected-merchants');
const { cpRequest } = require('../../../config/paypal-cp');
const { merchantDomain, isRegistered } = require('../../../config/connected-applepay-domains');

const router = Router();

async function walletDomains(req, res) {
  const modifying = req.method === 'POST';
  const unregistering = req.route.path === '/api/applepay/domains/unregister';
  const merchantId = modifying ? req.body && req.body.merchantId : req.query.merchantId;
  if (typeof merchantId !== 'string' || !merchantId) return res.status(400).json({ error: 'merchantId required' });
  try {
    if (!new URL(process.env.PAYPAL_API_BASE || 'https://api-m.sandbox.paypal.com').hostname.endsWith('.sandbox.paypal.com')) {
      return res.status(400).json({ error: 'Apple Pay domain probe is sandbox only' });
    }
    const merchant = await merchants.findByMerchantId(merchantId);
    if (!merchant || merchant.status !== 'ready') return res.status(400).json({ error: 'Merchant is not ready or not found' });
    const domain = merchantDomain(merchant);
    const pageSize = 50;
    const path = unregistering ? '/v1/customer/unregister-wallet-domain' :
      '/v1/customer/wallet-domains' + (modifying ? '' : `?page_size=${pageSize}`);
    const r = await cpRequest(path, {
      method: req.method,
      merchantId,
      ...(modifying ? { body: {
        provider_type: 'APPLE_PAY',
        domain: { name: domain },
        ...(unregistering ? { reason: 'Sandbox merchant requested to unregister the domain' } : {}),
      } } : {}),
    });
    const result = { domain, apiStatus: r.status, debugId: r.debugId, response: r.data };
    if (!r.ok) return res.status(r.status).json({ ...result, error: (r.data && r.data.message) || 'PayPal wallet-domains request failed' });
    if (!modifying) {
      result.pageSize = pageSize;
      result.registered = isRegistered(r.data, domain);
    }
    res.status(r.status === 204 ? 200 : r.status).json(result);
  } catch (err) {
    console.error('[connected-v5/applepay-domains]', err.message);
    res.status(500).json({ error: err.message });
  }
}

router.get('/api/applepay/domains', walletDomains);
router.post('/api/applepay/domains', walletDomains);
router.post('/api/applepay/domains/unregister', walletDomains);

module.exports = router;
