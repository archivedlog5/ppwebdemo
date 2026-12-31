const express = require('express');
const fs = require('fs').promises;
const path = require('path');
const { getProduct, getProviderProducts } = require('../../../config/products');
const { cpRequest } = require('../../../config/paypal-cp');
const { handleOnboardingCompleted } = require('./onboarding');

const router = express.Router();
const DATA_FILE = process.env.PAYPAL_CP_WEBHOOK_FILE ||
  path.join(__dirname, '../../../../data/webhooks/connected-v5-webhooks.jsonl');

async function verify(headers, event) {
  const webhookId = process.env.PAYPAL_CP_WEBHOOK_ID;
  if (!webhookId) return { status: 'NOT_CONFIGURED', error: 'PAYPAL_CP_WEBHOOK_ID is not configured' };

  const signature = {};
  for (const field of ['transmission_id', 'transmission_time', 'cert_url', 'auth_algo', 'transmission_sig']) {
    signature[field] = headers['paypal-' + field.replace(/_/g, '-')];
  }
  if (Object.values(signature).some(value => !value)) {
    return { status: 'FAILURE', error: 'Missing required PayPal signature headers' };
  }
  try {
    const result = await cpRequest('/v1/notifications/verify-webhook-signature', {
      method: 'POST',
      body: { ...signature, webhook_id: webhookId, webhook_event: event },
    });
    return {
      status: result.ok && result.data.verification_status === 'SUCCESS' ? 'SUCCESS' : 'FAILURE',
      http_status: result.status,
      debug_id: result.debugId,
      response: result.data,
    };
  } catch (error) {
    return { status: 'FAILURE', error: error.message };
  }
}

router.post('/webhook-listener', async (req, res, next) => {
  const event = req.body;
  if (!event || typeof event !== 'object' || Array.isArray(event) || !event.id || !event.event_type) {
    return res.status(400).send('Invalid webhook event');
  }
  const receivedAt = new Date().toISOString();
  const headers = Object.fromEntries(Object.entries(req.headers).filter(([name]) => name.startsWith('paypal-')));
  const verification = await verify(headers, event);
  const entry = {
    id: event.id,
    received_at: receivedAt,
    event_type: event.event_type,
    headers,
    body: event,
    verification,
  };
  try {
    await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
    await fs.appendFile(DATA_FILE, JSON.stringify(entry) + '\n');
  } catch (error) {
    return next(error);
  }

  if (verification.status === 'SUCCESS' && event.event_type === 'MERCHANT.ONBOARDING.COMPLETED') {
    try {
      await handleOnboardingCompleted(event);
    } catch (error) {
      console.error('[connected-v5 webhook] onboarding refresh failed:', error.message);
    }
  }
  res.sendStatus(200);
});

router.get('/webhook-display', async (req, res, next) => {
  let webhooks = [];
  try {
    const content = await fs.readFile(DATA_FILE, 'utf8');
    webhooks = content.split('\n').filter(line => line.trim()).map(line => JSON.parse(line)).reverse();
  } catch (error) {
    if (error.code !== 'ENOENT') return next(error);
  }
  res.set('Cache-Control', 'no-store');
  res.render('paypal/jssdk-v5/webhook-display', {
    pageTitle: getProduct('paypal', 'connected-v5', 'webhook-display')?.displayName ?? 'Connected Path · Webhook Display',
    provider: 'paypal',
    sdkVersion: 'connected-v5',
    currentSdkVersion: 'connected-v5',
    currentProductKey: 'webhook-display',
    sidebarProducts: getProviderProducts('paypal'),
    showSidebar: true,
    providerBadge: 'PayPal · Connected Path · Webhook Display',
    listenerUrl: 'https://pp.cwen5.com/paypal/connected-v5/webhook-listener',
    webhooks,
  });
});

module.exports = router;
