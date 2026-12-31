const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

process.env.SUPABASE_URL = 'http://localhost:54321';
process.env.SUPABASE_SERVICE_KEY = 'test-service-key';
process.env.PAYPAL_API_BASE = 'https://api-m.sandbox.paypal.com';

const merchants = require('../src/config/connected-merchants');
const cp = require('../src/config/paypal-cp');
const { TEST_DOMAINS, merchantDomain, isRegistered } = require('../src/config/connected-applepay-domains');
const records = [
  { tracking_id: 'demo-20251229-001', merchant_id: 'A', status: 'ready' },
  { tracking_id: 'demo-20251230-002', merchant_id: 'B', status: 'ready' },
  { tracking_id: 'pending', merchant_id: 'P', status: 'pending' },
];
merchants.findByMerchantId = async id => records.find(m => m.merchant_id === id);
merchants.findByTrackingId = async id => records.find(m => m.tracking_id === id);
merchants.list = async () => records;
merchants.upsertByTrackingId = async patch => {
  const existing = records.find(m => m.tracking_id === patch.tracking_id);
  if (existing) return Object.assign(existing, patch);
  const created = { status: 'pending', merchant_id: null, ...patch };
  records.push(created);
  return created;
};
const calls = [];
const registered = new Map();
cp.cpRequest = async (url, opts) => {
  calls.push({ url, ...opts });
  if (url === '/v2/checkout/orders') return { ok: true, status: 201, debugId: 'debug-create', data: { id: 'ORDER-created' } };
  if (url.startsWith('/v2/checkout/orders/')) {
    const id = url.split('/').at(-1);
    return { ok: true, status: 200, debugId: 'debug-order', data: { purchase_units: [{
      payee: { merchant_id: id === 'wrong-merchant' ? 'B' : 'A' },
      payment_instruction: { disbursement_mode: id === 'instant' ? 'INSTANT' : 'DELAYED' },
      payments: { captures: [{ id: 'CAPTURE-1', status: id === 'pending' ? 'PENDING' : 'COMPLETED' }] },
    }] } };
  }
  if (url === '/v1/payments/referenced-payouts-items') return { ok: true, status: 200, debugId: 'debug-payout', data: { item_id: 'PAYOUT-1' } };

  if (url === '/v2/customer/partner-referrals') return { ok: true, status: 201, debugId: 'debug-referral', data: { links: [
    { rel: 'self', href: 'https://api-m.sandbox.paypal.com/v2/customer/partner-referrals/referral-id%3D' },
    { rel: 'action_url', href: 'https://www.sandbox.paypal.com/bizsignup/partner/entry?referralToken=referral-token%3D' },
  ] } };
  if (url.startsWith('/v2/customer/partner-referrals/')) {
    if (url.endsWith('denied')) return { ok: false, status: 403, debugId: 'debug-denied', data: { message: 'Referral access denied' } };
    return { ok: true, status: 200, debugId: 'debug-referral-data', data: { referral_data: { tracking_id: records[0].tracking_id } } };
  }
  if (opts.merchantId === 'B' && opts.method === 'POST') {
    return { ok: false, status: 422, data: { message: 'Test domain validation failed' }, debugId: 'debug-b' };
  }
  if (url === '/v1/customer/unregister-wallet-domain') {
    registered.delete(opts.merchantId);
    return { ok: true, status: 200, data: opts.body, debugId: 'debug-unregister' };
  }
  if (opts.method === 'POST') {
    registered.set(opts.merchantId, opts.body.domain.name);
    return { ok: true, status: 201, data: opts.body, debugId: 'debug-post' };
  }
  const domain = registered.get(opts.merchantId);
  return { ok: true, status: 200, data: { wallet_domains: domain ? [{ provider_type: 'APPLE_PAY', domain_name: domain }] : [] }, debugId: 'debug-get' };
};

const { app } = require('../src/app');
let server;
before(async () => {
  await new Promise((resolve, reject) => { server = app.listen(0, '127.0.0.1', resolve); server.once('error', reject); });
});
after(async () => {
  require('../src/config/supabase-keepalive').stopKeepAlive();
  if (server) await new Promise(resolve => server.close(resolve));
});

function request(host, url, options = {}) {
  return new Promise((resolve, reject) => {
    const body = options.body ? JSON.stringify(options.body) : undefined;
    const req = http.request({ hostname: '127.0.0.1', port: server.address().port, path: url, method: options.method || 'GET', headers: { Host: host, ...(body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } : {}) } }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end(body);
  });
}
const prefix = '/paypal/connected-v5';
const endpoint = prefix + '/api/applepay/domains';
const association = '/.well-known/apple-developer-merchantid-domain-association';
const json = response => JSON.parse(response.body.toString());

for (const host of ['pp.cwen5.com', ...TEST_DOMAINS]) {
  test(`${host} serves the same exact sandbox association file without redirect`, async () => {
    const result = await request(host, association);
    assert.equal(result.status, 200);
    assert.equal(result.headers['content-type'], 'application/octet-stream');
    assert.deepEqual(result.body, fs.readFileSync(path.join(__dirname, '../.well-known/apple-developer-merchantid-domain-association')));
  });
}
for (const [mode, host, merchantId] of [['cp3', TEST_DOMAINS[0], 'A'], ['cp4', TEST_DOMAINS[1], 'B']]) {
  test(`${mode} checkout on merchant host includes the domain probe`, async () => {
    const result = await request(host, prefix + '/checkout-' + mode + '?merchantId=' + merchantId);
    assert.equal(result.status, 200);
    assert.match(result.body.toString(), /id="applepay-domain-panel"/);
    assert.match(result.body.toString(), /id="applepay-domain-unregister"/);
    assert.match(result.body.toString(), /\/api\/applepay\/domains/);
    assert.match(result.body.toString(), /id="method-radios" class="cp-method-options"/);
    for (const method of ['paypal', 'paylater', 'venmo', 'bcdc', 'acdc', 'applepay', 'googlepay']) {
      assert.match(result.body.toString(), new RegExp(`id="pm-${method}-row" class="cp-method-option" hidden`));
    }
    assert.ok(result.body.toString().indexOf('id="payment-container"') > result.body.toString().indexOf('id="pm-googlepay"'));
  });
  test(`${mode} checkout without a merchant redirects to the partner host`, async () => {
    const url = prefix + '/checkout-' + mode + '?currency=EUR&amount=42.50';
    const result = await request(host, url);
    assert.equal(result.status, 302);
    assert.equal(result.headers.location, 'https://pp.cwen5.com' + url);
  });
  test(`${host} other demo navigation returns to the partner host`, async () => {
    for (const url of ['/paypal/jssdk-v5/applepay-ecm?currency=USD', '/paypal/jssdk-v6/paypal-ecm', prefix + '/onboarding']) {
      const result = await request(host, url);
      assert.equal(result.status, 302);
      assert.equal(result.headers.location, 'https://pp.cwen5.com' + url);
    }
  });
}
test('merchant list gives existing and subsequent merchants the assigned domains', async () => {
  const result = await request('pp.cwen5.com', prefix + '/api/onboarding/merchants');
  assert.equal(result.status, 200);
  assert.equal(json(result).merchants[0].apple_pay_domain, TEST_DOMAINS[0]);
  assert.equal(json(result).merchants[1].apple_pay_domain, TEST_DOMAINS[1]);
  assert.equal(merchantDomain(records[1]), TEST_DOMAINS[1]);
});
test('register and query use merchant-specific Auth Assertion inputs and server-selected domains', async () => {
  const beforeRegister = await request('pp.cwen5.com', endpoint + '?merchantId=A');
  assert.equal(json(beforeRegister).registered, false);
  assert.equal(json(beforeRegister).pageSize, 50);
  assert.deepEqual(calls.at(-1), { url: '/v1/customer/wallet-domains?page_size=50', method: 'GET', merchantId: 'A' });
  const registration = await request('pp.cwen5.com', endpoint, { method: 'POST', body: { merchantId: 'A', domain: 'ignored.example' } });
  assert.equal(registration.status, 201);
  assert.equal(json(registration).debugId, 'debug-post');
  assert.deepEqual(calls.at(-1), { url: '/v1/customer/wallet-domains', method: 'POST', merchantId: 'A', body: { provider_type: 'APPLE_PAY', domain: { name: TEST_DOMAINS[0] } } });
  const afterRegister = await request(TEST_DOMAINS[0], endpoint + '?merchantId=A');
  assert.equal(json(afterRegister).registered, true);
  const other = await request(TEST_DOMAINS[1], endpoint + '?merchantId=B');
  assert.equal(json(other).registered, false);
  assert.deepEqual(calls.at(-1), { url: '/v1/customer/wallet-domains?page_size=50', method: 'GET', merchantId: 'B' });
});
test('registration failure reports PayPal HTTP status, raw response and debug ID', async () => {
  const result = await request('pp.cwen5.com', endpoint, { method: 'POST', body: { merchantId: 'B' } });
  assert.equal(result.status, 422);
  assert.equal(json(result).debugId, 'debug-b');
  assert.equal(json(result).domain, TEST_DOMAINS[1]);
  assert.deepEqual(calls.at(-1).body.domain, { name: TEST_DOMAINS[1] });
});
test('unregister sends the mapped domain and reason with merchant-specific authorization', async () => {
  await request('pp.cwen5.com', endpoint, { method: 'POST', body: { merchantId: 'A' } });
  const result = await request(TEST_DOMAINS[0], endpoint + '/unregister', { method: 'POST', body: { merchantId: 'A', domain: 'ignored.example' } });
  assert.equal(result.status, 200);
  assert.equal(json(result).debugId, 'debug-unregister');
  assert.deepEqual(calls.at(-1), {
    url: '/v1/customer/unregister-wallet-domain', method: 'POST', merchantId: 'A',
    body: { provider_type: 'APPLE_PAY', domain: { name: TEST_DOMAINS[0] }, reason: 'Sandbox merchant requested to unregister the domain' },
  });
  const checked = await request(TEST_DOMAINS[0], endpoint + '?merchantId=A');
  assert.equal(json(checked).registered, false);
});
test('unregister preserves an upstream error and rejects an unready merchant', async () => {
  const result = await request('pp.cwen5.com', endpoint + '/unregister', { method: 'POST', body: { merchantId: 'B' } });
  assert.equal(result.status, 422);
  assert.equal(json(result).debugId, 'debug-b');
  assert.equal(calls.at(-1).url, '/v1/customer/unregister-wallet-domain');
  const count = calls.length;
  const invalid = await request('pp.cwen5.com', endpoint + '/unregister', { method: 'POST', body: { merchantId: 'P' } });
  assert.equal(invalid.status, 400);
  assert.equal(calls.length, count);
});
test('missing and not-ready merchants never call PayPal', async () => {
  const count = calls.length;
  assert.equal((await request('pp.cwen5.com', endpoint)).status, 400);
  assert.equal((await request('pp.cwen5.com', endpoint + '?merchantId=P')).status, 400);
  assert.equal(calls.length, count);
});
test('wallet domain matching handles nested response and ambiguous results', () => {
  assert.equal(isRegistered({ wallet_domains: [{ provider_type: 'APPLE_PAY', domain: { name: TEST_DOMAINS[0] } }] }, TEST_DOMAINS[0]), true);
  assert.equal(isRegistered({ wallet_domains: [{ provider_type: 'GOOGLE_PAY', domain_name: TEST_DOMAINS[0] }] }, TEST_DOMAINS[0]), false);
  assert.equal(isRegistered({ wallet_domains: [], total_pages: 2 }, TEST_DOMAINS[0]), null);
  assert.equal(isRegistered({}, TEST_DOMAINS[0]), null);
});

test('create referral saves both identifiers for a ready merchant without exposing them in the merchant list', async () => {
  const result = await request('pp.cwen5.com', prefix + '/api/onboarding/create-referral', {
    method: 'POST', body: { tracking_id: 'demo-20251229-001' },
  });
  assert.equal(result.status, 200);
  assert.deepEqual(calls.at(-1).body.products, ['EXPRESS_CHECKOUT']);
  assert.equal(json(result).referral_token, 'referral-token=');
  assert.equal(json(result).partner_referral_id, 'referral-id=');
  assert.equal(records[0].referral_token, 'referral-token=');
  assert.equal(records[0].partner_referral_id, 'referral-id=');
  assert.equal(records[0].status, 'ready');
  assert.equal(records[0].merchant_id, 'A');
  const list = await request('pp.cwen5.com', prefix + '/api/onboarding/merchants');
  assert.equal(json(list).merchants[0].referral_token, undefined);
  assert.equal(json(list).merchants[0].partner_referral_id, undefined);
});
test('Get Referral Data uses the saved URL-encoded ID and returns the raw response and Debug-Id', async () => {
  records[0].partner_referral_id = 'id+/=';
  const result = await request('pp.cwen5.com', prefix + '/api/onboarding/referral-data?tracking_id=' + records[0].tracking_id);
  assert.equal(result.status, 200);
  assert.deepEqual(calls.at(-1), { url: '/v2/customer/partner-referrals/id%2B%2F%3D' });
  assert.deepEqual(json(result), { tracking_id: records[0].tracking_id, apiStatus: 200, debugId: 'debug-referral-data', response: { referral_data: { tracking_id: records[0].tracking_id } } });
});
test('Get Referral Data handles missing and unavailable IDs and preserves PayPal errors', async () => {
  const url = prefix + '/api/onboarding/referral-data';
  const count = calls.length;
  assert.equal((await request('pp.cwen5.com', url)).status, 400);
  assert.equal((await request('pp.cwen5.com', url + '?tracking_id=missing')).status, 404);
  assert.equal((await request('pp.cwen5.com', url + '?tracking_id=' + records[2].tracking_id)).status, 404);
  assert.equal(calls.length, count);
  records[1].partner_referral_id = 'denied';
  const denied = await request('pp.cwen5.com', url + '?tracking_id=' + records[1].tracking_id);
  assert.equal(denied.status, 403);
  assert.equal(json(denied).debugId, 'debug-denied');
  assert.equal(json(denied).error, 'Referral access denied');
});


test('onboarding shows four product checkboxes and forwards only selected products', async () => {
  const page = await request('pp.cwen5.com', prefix + '/onboarding');
  assert.equal(page.status, 200);
  const html = page.body.toString();
  for (const product of ['EXPRESS_CHECKOUT', 'PAYMENT_METHODS', 'ADVANCED_VAULTING', 'PPCP']) {
    assert.match(html, new RegExp(`name="referral-products" value="${product}"${product === 'EXPRESS_CHECKOUT' ? ' checked' : ''} style=`));
  }
  const url = prefix + '/api/onboarding/create-referral';
  for (const products of [['PPCP'], ['EXPRESS_CHECKOUT', 'ADVANCED_VAULTING'], ['PAYMENT_METHODS'], ['EXPRESS_CHECKOUT', 'PAYMENT_METHODS', 'ADVANCED_VAULTING', 'PPCP']]) {
    const result = await request('pp.cwen5.com', url, { method: 'POST', body: { tracking_id: records[0].tracking_id, products } });
    assert.equal(result.status, 200);
    assert.deepEqual(calls.at(-1).body.products, products);
  }
  const count = calls.length;
  for (const products of [[], 'PPCP', ['INVALID']]) {
    const result = await request('pp.cwen5.com', url, { method: 'POST', body: { tracking_id: records[0].tracking_id, products } });
    assert.equal(result.status, 400);
  }
  assert.equal(calls.length, count);
});


for (const mode of ['cp3', 'cp4']) {
  test(`${mode} creates instant and delayed orders with a fixed fee in the order currency and disburses captured funds`, async () => {
    const root = prefix + '/api/checkout-' + mode;
    const page = await request('pp.cwen5.com', prefix + '/checkout-' + mode + '?disbursementMode=DELAYED');
    assert.match(page.body.toString(), /id="platform-fee"[^>]+value="2.00 USD" readonly/);
    assert.match(page.body.toString(), /value="DELAYED" selected/);
    assert.match(page.body.toString(), /id="disburse-money"/);
    assert.match(page.body.toString(), /<select id="demo-currency" class="currency-select" aria-label="Select currency">/);
    for (const [currency, value] of [['EUR', '2.00'], ['JPY', '2'], ['GBP', '2.00']]) {
      const selected = await request('pp.cwen5.com', prefix + '/checkout-' + mode + '?currency=' + currency + '&disbursementMode=DELAYED');
      assert.match(selected.body.toString(), new RegExp(`value="${currency}" selected`));
      assert.match(selected.body.toString(), new RegExp(`id="platform-fee"[^>]+value="${value} ${currency}" readonly`));
    }
    for (const disbursementMode of ['INSTANT', 'DELAYED']) {
      for (const [currency, value] of [['USD', '2.00'], ['EUR', '2.00'], ['JPY', '2'], ['GBP', '2.00']]) {
        const result = await request('pp.cwen5.com', root + '/create-order', { method: 'POST', body: { merchantId: 'A', amount: '100.00', currency, paymentMethod: 'paypal', disbursementMode, platform_fees: [{ amount: { currency_code: 'USD', value: '99.00' } }] } });
        assert.equal(result.status, 200);
        const call = calls.at(-1);
        assert.equal(call.merchantId, mode === 'cp4' ? 'A' : undefined);
        assert.deepEqual(call.body.purchase_units[0].payee, mode === 'cp3' ? { merchant_id: 'A' } : undefined);
        assert.equal(call.body.purchase_units[0].amount.currency_code, currency);
        assert.deepEqual(call.body.purchase_units[0].payment_instruction, { disbursement_mode: disbursementMode, platform_fees: [{ amount: { currency_code: currency, value } }] });
      }
    }
    const count = calls.length;
    for (const invalid of [{ currency: 'INVALID' }, { currency: 'JPY', amount: '100.50' }, { amount: '2.00' }, { disbursementMode: 'OTHER' }]) {
      const result = await request('pp.cwen5.com', root + '/create-order', { method: 'POST', body: { merchantId: 'A', amount: '100.00', currency: 'USD', paymentMethod: 'paypal', ...invalid } });
      assert.equal(result.status, 400);
    }
    assert.equal(calls.length, count);
    const payout = orderId => request('pp.cwen5.com', root + '/disburse', { method: 'POST', body: { orderId, merchantId: 'A' } });
    for (const id of ['instant', 'pending', 'wrong-merchant']) {
      assert.equal((await payout(id)).status, 400);
      assert.match(calls.at(-1).url, /checkout\/orders\//);
    }
    const result = await payout('delayed');
    assert.equal(result.status, 200);
    assert.equal(json(result).referenceId, 'CAPTURE-1');
    assert.equal(json(result).debugId, 'debug-payout');
    assert.deepEqual(calls.at(-2), { url: '/v2/checkout/orders/delayed', ...(mode === 'cp4' ? { merchantId: 'A' } : {}) });
    const call = calls.at(-1);
    assert.equal(call.url, '/v1/payments/referenced-payouts-items');
    assert.equal(call.merchantId, undefined);
    assert.deepEqual(call.body, { reference_id: 'CAPTURE-1', reference_type: 'TRANSACTION_ID' });
    assert.match(call.extraHeaders['PayPal-Request-ID'], /^[a-f0-9]{32}$/);
    await payout('delayed');
    assert.equal(calls.at(-1).extraHeaders['PayPal-Request-ID'], call.extraHeaders['PayPal-Request-ID']);
  });
}
