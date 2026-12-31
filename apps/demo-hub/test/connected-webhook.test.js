const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.SUPABASE_URL = 'http://localhost:54321';
process.env.SUPABASE_SERVICE_KEY = 'test-service-key';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'connected-webhook-'));
process.env.PAYPAL_CP_WEBHOOK_FILE = path.join(dir, 'events.jsonl');
const products = require('../src/config/products');
const webhookProduct = { productKey: 'webhook-display', displayName: 'Connected Path · Webhook Display' };
products.getProviderProducts = () => ({ 'connected-v5': [webhookProduct] });
const cp = require('../src/config/paypal-cp');
const calls = [];
const refreshed = [];
cp.cpRequest = async (url, options) => {
  calls.push({ url, ...options });
  const successful = options.body.webhook_event.id === 'WH-verified';
  return { ok: true, status: 200, debugId: 'debug-webhook', data: { verification_status: successful ? 'SUCCESS' : 'FAILURE' } };
};
require('../src/routes/paypal/connected-v5/onboarding').handleOnboardingCompleted = async event => refreshed.push(event.id);
const { app } = require('../src/app');
const prefix = '/paypal/connected-v5';

test('Connected Path listener stores and displays independent events with verification status', async () => {
  const server = await new Promise((resolve, reject) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    listener.once('error', reject);
  });
  try {
    const base = `http://127.0.0.1:${server.address().port}${prefix}`;
    const display = () => fetch(base + '/webhook-display');
    const event = id => ({ id, event_type: 'MERCHANT.ONBOARDING.COMPLETED', resource: { tracking_id: 'test-merchant' } });
    const send = id => fetch(base + '/webhook-listener', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'paypal-transmission-id': 'transmission',
        'paypal-transmission-time': '2026-12-30T00:00:00Z',
        'paypal-cert-url': 'https://api.sandbox.paypal.com/cert',
        'paypal-auth-algo': 'SHA256withRSA',
        'paypal-transmission-sig': 'test-signature',
      },
      body: JSON.stringify(event(id)),
    });
    const empty = await display();
    assert.equal(empty.status, 200);
    assert.match(await empty.text(), /No webhooks received yet/);
    delete process.env.PAYPAL_CP_WEBHOOK_ID;
    assert.equal((await send('WH-unconfigured')).status, 200);
    assert.equal(calls.length, 0);
    process.env.PAYPAL_CP_WEBHOOK_ID = 'test-webhook-id';
    assert.equal((await send('WH-failed')).status, 200);
    assert.equal((await send('WH-verified')).status, 200);
    assert.deepEqual(refreshed, ['WH-verified']);
    assert.equal(calls[1].url, '/v1/notifications/verify-webhook-signature');
    assert.equal(calls[1].merchantId, undefined);
    assert.deepEqual(calls[1].body, {
      transmission_id: 'transmission', transmission_time: '2026-12-30T00:00:00Z',
      cert_url: 'https://api.sandbox.paypal.com/cert', auth_algo: 'SHA256withRSA',
      transmission_sig: 'test-signature', webhook_id: 'test-webhook-id', webhook_event: event('WH-verified'),
    });
    const saved = fs.readFileSync(process.env.PAYPAL_CP_WEBHOOK_FILE, 'utf8').trim().split('\n').map(JSON.parse);
    assert.deepEqual(saved.map(entry => entry.verification.status), ['NOT_CONFIGURED', 'FAILURE', 'SUCCESS']);
    assert.deepEqual(saved[2].body, event('WH-verified'));
    const page = await display();
    assert.equal(page.status, 200);
    assert.equal(page.headers.get('cache-control'), 'no-store');
    const html = await page.text();
    assert.match(html, /Connected Path · Webhook Display/);
    assert.match(html, /class="sidebar-item active"/);
    assert.match(html, /class="sidebar-mobile-tab active"/);
    const legacy = await fetch(`http://127.0.0.1:${server.address().port}/paypal/jssdk-v5/webhook-display`);
    assert.equal(legacy.status, 200);
    assert.match(await legacy.text(), /JSSDK v5 · Webhook Display/);
    assert.match(html, /debug-webhook/);
    assert.ok(html.indexOf('WH-verified') < html.indexOf('WH-failed'));
    assert.match(html, /NOT_CONFIGURED/);
    const invalid = await fetch(base + '/webhook-listener', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(invalid.status, 400);
  } finally {
    require('../src/config/supabase-keepalive').stopKeepAlive();
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
