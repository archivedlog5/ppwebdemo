const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../src/public/js/paypal/connected-v5/onboarding.js'), 'utf8');
function element() {
  return { children: [], style: {}, events: {}, appendChild(child) { this.children.push(child); }, addEventListener(event, listener) { this.events[event] = listener; } };
}

test('every onboarding merchant has Get Referral Data and selecting it displays response and Debug-Id', async () => {
  const elements = Object.fromEntries(['merchants-tbody', 'merchants-empty', 'merchants-table', 'referral-result', 'debug-id', 'last-response'].map(id => [id, element()]));
  const requests = [];
  const data = { tracking_id: 'second', apiStatus: 200, debugId: 'debug-referral', response: { referral_data: { tracking_id: 'second' } } };
  const context = {
    DEMO: { urls: { referralData: '/referral-data' } },
    document: { getElementById: id => elements[id], createElement: element, addEventListener() {} },
    fetch: async url => { requests.push(url); return { ok: true, json: async () => data }; },
  };
  context.window = context;
  vm.runInNewContext(source.replace(/\}\)\(\)\s*$/, 'window.renderMerchants = renderMerchants\n})()'), context);
  context.renderMerchants([{ tracking_id: 'first', status: 'ready' }, { tracking_id: 'second', status: 'ready' }]);
  const buttons = elements['merchants-tbody'].children.map(row => row.children.at(-1).children.at(-1));
  assert.equal(buttons.length, 2);
  assert.ok(buttons.every(btn => btn.textContent === 'Get Referral Data'));
  buttons[1].events.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(requests, ['/referral-data?tracking_id=second']);
  assert.equal(elements['debug-id'].textContent, 'PayPal-Debug-Id: debug-referral');
  assert.deepEqual(JSON.parse(elements['last-response'].textContent), data);
  assert.match(elements['referral-result'].textContent, /second · Get Referral Data HTTP 200/);
  assert.equal(buttons[1].disabled, false);
});

test('merchant list retries a gateway error and keeps the referral result separate', async () => {
  const elements = Object.fromEntries(['merchants-tbody', 'merchants-empty', 'merchants-table', 'referral-result', 'merchants-result', 'btn-refresh-merchants'].map(id => [id, element()]));
  elements['referral-result'].textContent = 'Referral link created';
  const gateway = { ok: false, status: 502, statusText: 'Bad Gateway', json: async () => { throw new SyntaxError('Unexpected token <'); } };
  const success = { ok: true, status: 200, json: async () => ({ merchants: [{ tracking_id: 'saved', status: 'ready' }] }) };
  const responses = [gateway, gateway, gateway, success];
  const context = {
    DEMO: { urls: { merchants: '/merchants' } },
    document: { getElementById: id => elements[id], createElement: element, addEventListener() {} },
    fetch: async () => responses.shift(),
    setTimeout: callback => callback(),
  };
  context.window = context;
  vm.runInNewContext(source.replace(/\}\)\(\)\s*$/, 'window.loadMerchants = loadMerchants\n})()'), context);
  await context.loadMerchants();
  assert.equal(responses.length, 2);
  assert.match(elements['merchants-result'].textContent, /HTTP 502 Bad Gateway/);
  assert.equal(elements['referral-result'].textContent, 'Referral link created');
  assert.equal(elements['btn-refresh-merchants'].disabled, false);
  await context.loadMerchants();
  assert.equal(responses.length, 0);
  assert.equal(elements['merchants-result'].textContent, '');
  assert.equal(elements['merchants-tbody'].children[0].children[0].textContent, 'saved');
  assert.equal(elements['referral-result'].textContent, 'Referral link created');
});

test('Create Referral sends the checked product values and requires a selection', async () => {
  const elements = Object.fromEntries(['referral-tracking-id', 'referral-email', 'referral-country', 'referral-business-name', 'referral-delayed-disbursement', 'btn-create-referral', 'referral-result', 'debug-id', 'last-response'].map(id => [id, element()]));
  elements['referral-tracking-id'].value = 'merchant-test';
  let selected = [];
  const requests = [];
  const context = {
    DEMO: { urls: { createReferral: '/create-referral' } },
    document: {
      getElementById: id => elements[id],
      querySelectorAll: selector => {
        assert.equal(selector, 'input[name="referral-products"]:checked');
        return selected.map(value => ({ value }));
      },
      addEventListener() {},
    },
    fetch: async (url, options) => {
      requests.push({ url, body: JSON.parse(options.body) });
      return { json: async () => ({ error: 'Mock PayPal response' }) };
    },
    console: { log() {}, group() {}, groupEnd() {}, dir() {} },
  };
  context.window = context;
  vm.runInNewContext(source.replace(/\}\)\(\)\s*$/, 'window.createReferral = createReferral\n})()'), context);
  context.createReferral();
  assert.equal(requests.length, 0);
  assert.match(elements['referral-result'].textContent, /Select at least one product/);
  selected = ['EXPRESS_CHECKOUT', 'ADVANCED_VAULTING'];
  elements['referral-delayed-disbursement'].checked = true;
  context.createReferral();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(requests, [{ url: '/create-referral', body: { tracking_id: 'merchant-test', products: selected, delayedDisbursement: true } }]);
});
