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
