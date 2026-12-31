const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const checkout = readFileSync(path.join(__dirname, '../src/public/js/paypal/connected-v5/checkout.js'), 'utf8');

function element(tag) {
  return {
    tag, style: {}, children: [], isConnected: true, disabled: false, textContent: '', events: {},
    classList: { add() {}, remove() {} },
    setAttribute() {},
    appendChild(child) { child.parent = this; this.children.push(child); },
    remove() { this.isConnected = false; if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); },
    addEventListener(type, callback) { this.events[type] = callback; },
    set innerHTML(value) { this.html = value; this.children = []; },
    get innerHTML() { return this.html || ''; },
  };
}
function messages(node) {
  return [node.textContent, ...node.children.map(messages)].join(' ');
}
function harness(paypal = {}) {
  const scripts = [];
  const result = element('result');
  const payment = element('payment-container');
  const placeholder = element('payment-placeholder');
  payment.querySelectorAll = () => [];
  const payButton = element('button');
  const slot = element('div');
  Object.defineProperty(slot, 'innerHTML', {
    get() { return this.html || ''; },
    set(value) { this.html = value; this.children = []; if (value.includes('id="acdc-pay-btn"')) payButton.disabled = value.includes('type="button" disabled'); },
  });
  slot.querySelector = selector => selector === '#acdc-pay-btn' ? payButton : null;
  const context = {
    paypal, DEMO: { partnerClientId: 'test', bnCode: 'test', billing: { countryCode: 'US' } },
    document: {
      addEventListener() {}, createElement: element,
      getElementById(id) { return ({ result, 'payment-container': payment, 'payment-placeholder': placeholder })[id] || null; },
      querySelectorAll() { return scripts.filter(script => script.isConnected); },
      head: { appendChild(script) { scripts.push(script); } },
    },
    console: { log() {}, warn() {}, group() {}, groupEnd() {}, dir() {} },
  };
  context.window = context;
  vm.runInNewContext(checkout.replace(/\}\)\(\)\s*$/, 'window.testHooks = { state, ensureSdkLoaded, renderCurrentMethod, renderButtons, renderCardFields, renderApplePay, renderGooglePay, renderMerchantSelect, updateApplePayDomain, inspectApplePayDomain, clearSlots, setRadiosEnabled, createOrderApi, doCapture, disburseMoney, showDisbursementPanel, PAYMENT_METHODS }\n})()'), context);
  return { ...context.testHooks, context, scripts, result, placeholder, slot, payButton };
}
const tick = () => new Promise(resolve => setImmediate(resolve));

for (const [name, eligibility] of [['eligible', true], ['ineligible', false], ['eligibility error', new Error('check failed')]]) {
  test(`Venmo radio visibility after SDK load: ${name}`, async () => {
    const h = harness();
    const row = element('label');
    row.hidden = true;
    const venmo = element('input');
    venmo.value = 'venmo';
    const paypal = element('input');
    paypal.value = 'paypal';
    const lookup = h.context.document.getElementById;
    h.context.document.getElementById = id => ({ 'pm-venmo-row': row, 'pm-venmo': venmo, 'pm-paypal': paypal })[id] || lookup(id);
    h.context.document.querySelectorAll = selector => selector.includes('payment-method') ? [paypal, venmo] : h.scripts.filter(script => script.isConnected);
    h.state.merchantId = 'seller';
    h.state.method = 'venmo';
    h.setRadiosEnabled(true);
    assert.equal(venmo.disabled, true);
    const pending = h.ensureSdkLoaded('seller');
    await tick();
    let checkedFunding;
    h.context.paypal = { FUNDING: { PAYPAL: 'paypal', VENMO: 'venmo' }, Buttons: options => {
      if (options.fundingSource === 'paypal') return { isEligible: () => true };
      checkedFunding = options.fundingSource;
      return { isEligible() { if (eligibility instanceof Error) throw eligibility; return eligibility; } };
    } };
    h.scripts[0].onload();
    await pending;
    assert.equal(checkedFunding, 'venmo');
    assert.equal(row.hidden, eligibility !== true);
    assert.equal(venmo.disabled, eligibility !== true);
    assert.equal(h.state.method, eligibility === true ? 'venmo' : 'paypal');
    if (eligibility !== true) assert.equal(paypal.checked, true);
    h.clearSlots();
    h.setRadiosEnabled(true);
    assert.equal(row.hidden, true);
    assert.equal(venmo.disabled, true);
  });
}

function eligibilityHarness(options = {}) {
  const h = harness();
  const ids = {};
  const radios = [];
  const methods = Object.keys(h.PAYMENT_METHODS);
  for (const method of methods) {
    ids[`pm-${method}-row`] = element('label');
    ids[`pm-${method}-row`].hidden = true;
    const radio = element('input');
    radio.value = method;
    ids[`pm-${method}`] = radio;
    radios.push(radio);
  }
  const lookup = h.context.document.getElementById;
  h.context.document.getElementById = id => ids[id] || lookup(id);
  h.context.document.querySelectorAll = selector => selector.includes('payment-method') ? radios : h.scripts.filter(script => script.isConnected);
  h.context.location = { hostname: 'pp.cwen5.com' };
  h.context.customElements = { get: () => function AppleButton() {} };
  h.context.ApplePaySession = { supportsVersion: () => true, canMakePayments: () => options.appleDevice !== false };
  const calls = { apple: 0, google: 0, ready: 0, cards: 0, buttonsRendered: 0 };
  const config = { allowedPaymentMethods: [{ type: 'CARD' }], merchantInfo: {} };
  h.context.google = { payments: { api: { PaymentsClient: function () {
    this.isReadyToPay = request => {
      calls.ready++;
      assert.equal('existingPaymentMethodRequired' in request, false);
      return Promise.resolve({ result: options.google !== false });
    };
    this.createButton = () => element('google-button');
  } } } };
  const sdk = {
    FUNDING: { PAYPAL: 'paypal', PAYLATER: 'paylater', CREDIT: 'credit', VENMO: 'venmo', CARD: 'card' },
    Buttons: opts => ({ isEligible: () => !options.unavailableFunding?.includes(opts.fundingSource), render: () => { calls.buttonsRendered++; } }),
    CardFields: () => { calls.cards++; return cardFields({ eligible: options.acdc !== false }); },
    Applepay: () => ({ config: () => { calls.apple++; return options.appleError ? Promise.reject(Error('config failed')) : Promise.resolve({ isEligible: options.apple !== false }); } }),
    Googlepay: () => ({ config: () => { calls.google++; return Promise.resolve(config); } }),
  };
  h.state.merchantId = 'seller';
  h.state.method = options.selected || 'paypal';
  async function load() {
    h.setRadiosEnabled(true);
    assert.ok(radios.every(radio => radio.disabled));
    const pending = h.ensureSdkLoaded('seller');
    await tick();
    h.context.paypal = sdk;
    h.scripts.at(-1).onload();
    await pending;
  }
  return { ...h, ids, methods, calls, load };
}
test('all eligible methods appear after preflight and wallets and CardFields reuse their checked configurations', async () => {
  const h = eligibilityHarness({ selected: 'googlepay' });
  await h.load();
  for (const method of h.methods) {
    assert.equal(h.ids[`pm-${method}-row`].hidden, false, method);
    assert.equal(h.ids[`pm-${method}`].disabled, false, method);
  }
  assert.equal(h.state.method, 'googlepay');
  assert.equal(h.calls.buttonsRendered, 0);
  h.renderApplePay(h.slot);
  assert.equal(h.slot.children[0].tag, 'apple-pay-button');
  h.renderGooglePay(h.slot);
  assert.equal(h.slot.children[0].tag, 'google-button');
  await h.renderCardFields(h.slot);
  assert.deepEqual(h.calls, { apple: 1, google: 1, ready: 1, cards: 1, buttonsRendered: 0 });
  h.clearSlots();
  assert.ok(h.methods.every(method => h.ids[`pm-${method}-row`].hidden));
});
test('ineligible methods stay hidden, Credit can qualify Pay Later, and fallback uses first eligible method', async () => {
  const h = eligibilityHarness({ unavailableFunding: ['paypal', 'paylater', 'venmo', 'card'], acdc: false, apple: false, google: false });
  await h.load();
  for (const method of h.methods) assert.equal(h.ids[`pm-${method}-row`].hidden, method !== 'paylater', method);
  assert.equal(h.state.method, 'paylater');
  assert.equal(h.ids['pm-paylater'].checked, true);
});
test('no eligible payment method leaves no radio selected, and wallet rejection does not abort the SDK', async () => {
  const h = eligibilityHarness({ unavailableFunding: ['paypal', 'paylater', 'credit', 'venmo', 'card'], acdc: false, appleError: true, google: false });
  await h.load();
  assert.equal(h.state.sdkMerchantId, 'seller');
  assert.equal(h.state.method, '');
  assert.ok(h.methods.every(method => h.ids[`pm-${method}-row`].hidden && !h.ids[`pm-${method}`].checked));
});
test('Apple Pay browser failure hides only Apple Pay without calling its merchant config', async () => {
  const h = eligibilityHarness({ appleDevice: false, selected: 'applepay' });
  await h.load();
  assert.equal(h.ids['pm-applepay-row'].hidden, true);
  assert.equal(h.ids['pm-googlepay-row'].hidden, false);
  assert.equal(h.calls.apple, 0);
  assert.equal(h.state.method, 'paypal');
});

function domainHarness(host, mode, target, merchantId) {
  const h = harness();
  const ids = {};
  for (const id of ['applepay-domain-panel', 'applepay-domain-status', 'applepay-domain-details', 'applepay-domain-response', 'applepay-domain-name', 'applepay-domain-checkout', 'applepay-domain-check', 'applepay-domain-register', 'applepay-domain-unregister', 'merchant-select']) ids[id] = element('div');
  ids['merchant-select'].selectedOptions = [{ getAttribute: () => target }];
  const getElement = h.context.document.getElementById;
  h.context.document.getElementById = id => ids[id] || getElement(id);
  h.context.URL = URL;
  h.context.Event = Event;
  h.context.DEMO.mode = mode;
  h.context.DEMO.currency = 'EUR';
  h.context.DEMO.defaultAmount = '42.50';
  h.context.DEMO.urls = { applePayDomains: '/domain-api' };
  const navigations = [], requests = [], history = [];
  h.context.location = { hostname: host, protocol: 'https:', href: `https://${host}/paypal/connected-v5/checkout-${mode}`, assign: url => navigations.push(url) };
  h.context.history = { replaceState: (_, __, url) => history.push(url) };
  h.context.fetch = async url => { requests.push(url); return { ok: true, json: async () => ({ registered: true, apiStatus: 200, pageSize: 50, response: { wallet_domains: [{ domain_name: target }] } }) }; };
  h.state.merchantId = merchantId;
  h.state.method = 'applepay';
  return { ...h, ids, navigations, requests, history };
}
for (const [mode, from, target, merchantId] of [
  ['cp3', 'pp.cwen5.com', 'cpmerchant1.cwen5.com', 'A'],
  ['cp4', 'cpmerchant1.cwen5.com', 'cpmerchant2.cwen5.com', 'B'],
  ['cp3', 'cpmerchant2.cwen5.com', 'cpmerchant1.cwen5.com', 'A'],
]) {
  test(`${mode} merchant selection navigates from ${from} to ${target} before querying`, () => {
    const h = domainHarness(from, mode, target, merchantId);
    assert.equal(h.updateApplePayDomain(), true);
    assert.equal(h.navigations.length, 1);
    const url = new URL(h.navigations[0]);
    assert.equal(url.hostname, target);
    assert.equal(url.pathname, `/paypal/connected-v5/checkout-${mode}`);
    assert.equal(url.searchParams.get('merchantId'), merchantId);
    assert.equal(url.searchParams.get('currency'), 'EUR');
    assert.equal(url.searchParams.get('amount'), '42.50');
    assert.equal(url.searchParams.get('method'), 'applepay');
    assert.equal(h.requests.length, 0);
  });
}
test('merchant selection already on its mapped host checks domain without redirect', async () => {
  const h = domainHarness('cpmerchant2.cwen5.com', 'cp4', 'cpmerchant2.cwen5.com', 'B');
  assert.equal(h.updateApplePayDomain(), false);
  await tick();
  assert.equal(h.navigations.length, 0);
  assert.deepEqual(h.requests, ['/domain-api?merchantId=B']);
  assert.match(h.ids['applepay-domain-status'].textContent, /Registered/);
  assert.match(h.ids['applepay-domain-status'].textContent, /page_size=50 · Domains returned: 1/);
});
test('unregister button action calls POST then refreshes the domain status with GET', async () => {
  const h = domainHarness('cpmerchant2.cwen5.com', 'cp4', 'cpmerchant2.cwen5.com', 'B');
  h.state.applePayDomain = 'cpmerchant2.cwen5.com';
  const requests = [];
  h.context.fetch = async (url, opts) => {
    requests.push({ url, method: opts?.method || 'GET', body: opts?.body });
    return { ok: true, json: async () => url.endsWith('/unregister') ? { apiStatus: 200 } : { registered: false, apiStatus: 200, pageSize: 50, response: { wallet_domains: [] } } };
  };
  await h.inspectApplePayDomain('unregister');
  assert.deepEqual(requests, [
    { url: '/domain-api/unregister', method: 'POST', body: JSON.stringify({ merchantId: 'B' }) },
    { url: '/domain-api?merchantId=B', method: 'GET', body: undefined },
  ]);
  assert.match(h.ids['applepay-domain-status'].textContent, /Unregister HTTP 200 · Check HTTP 200 · Not registered/);
  assert.match(h.ids['applepay-domain-response'].textContent, /"unregister"/);
  assert.equal(h.ids['applepay-domain-unregister'].disabled, false);
});
for (const [mode, host] of [['cp3', 'cpmerchant1.cwen5.com'], ['cp4', 'cpmerchant2.cwen5.com']]) {
  test(`${mode} clears merchant selection and returns to the partner host`, () => {
    const h = domainHarness(host, mode, host, '');
    assert.equal(h.updateApplePayDomain(), true);
    const url = new URL(h.navigations[0]);
    assert.equal(url.hostname, 'pp.cwen5.com');
    assert.equal(url.pathname, `/paypal/connected-v5/checkout-${mode}`);
    assert.equal(url.searchParams.has('merchantId'), false);
    assert.equal(url.searchParams.get('currency'), 'EUR');
    assert.equal(url.searchParams.get('amount'), '42.50');
    assert.equal(h.requests.length, 0);
  });
}
test('clearing merchant selection on partner host does not navigate', () => {
  const h = domainHarness('pp.cwen5.com', 'cp4', '', '');
  assert.equal(h.updateApplePayDomain(), false);
  assert.equal(h.navigations.length, 0);
});
test('destination restores merchant and selected payment method from navigation URL', () => {
  const h = domainHarness('cpmerchant2.cwen5.com', 'cp3', 'cpmerchant2.cwen5.com', 'B');
  h.context.location.href += '?merchantId=B&method=googlepay';
  const radio = element('input');
  h.context.document.querySelector = selector => selector.includes('googlepay') ? radio : null;
  let changed = false;
  h.ids['merchant-select'].dispatchEvent = event => { changed = event.type === 'change'; };
  h.renderMerchantSelect([{ merchant_id: 'B', tracking_id: 'second', status: 'ready', apple_pay_domain: 'cpmerchant2.cwen5.com' }]);
  assert.equal(h.ids['merchant-select'].value, 'B');
  assert.equal(h.state.method, 'googlepay');
  assert.equal(radio.checked, true);
  assert.equal(changed, true);
});
test('merchant host with an unavailable or mismatched merchant returns to partner host', () => {
  const h = domainHarness('cpmerchant2.cwen5.com', 'cp3', 'cpmerchant2.cwen5.com', 'B');
  h.context.location.href += '?merchantId=A';
  h.renderMerchantSelect([{ merchant_id: 'A', tracking_id: 'first', status: 'ready', apple_pay_domain: 'cpmerchant1.cwen5.com' }]);
  const url = new URL(h.navigations[0]);
  assert.equal(url.hostname, 'pp.cwen5.com');
  assert.equal(url.searchParams.has('merchantId'), false);
});

for (const failure of ['network', 'missing namespace']) {
  test(`shared PayPal SDK recovers from ${failure}`, async () => {
    const h = harness(); h.state.merchantId = 'seller';
    h.renderCurrentMethod(); await tick();
    assert.equal(h.scripts.length, 1);
    assert.match(h.scripts[0].src, /enable-funding=paylater,credit,venmo/);
    if (failure === 'network') h.scripts[0].onerror(); else h.scripts[0].onload();
    await tick();
    assert.equal(h.state.sdkPromise, null);
    assert.match(h.placeholder.children.at(-1).textContent, /Retry SDK loading/);
    assert.match(h.result.textContent, /PayPal SDK load error/);
    const retry = h.ensureSdkLoaded('seller');
    assert.equal(retry, h.ensureSdkLoaded('seller'));
    await tick();
    assert.equal(h.scripts.length, 2);
    h.context.paypal = {}; h.scripts[1].onload(); await retry;
    assert.equal(h.state.sdkMerchantId, 'seller');
  });
}
test('merchant switches serialize SDK loads and only newest SDK becomes active', async () => {
  const h = harness();
  const old = h.ensureSdkLoaded('old'); await tick();
  const next = h.ensureSdkLoaded('new'); await tick();
  assert.equal(h.scripts.length, 1);
  h.context.paypal = {}; h.scripts[0].onload(); await old; await tick();
  assert.equal(h.scripts.length, 2);
  assert.match(h.scripts[1].src, /merchant-id=new/);
  h.context.paypal = {}; h.scripts[1].onload(); await next;
  assert.equal(h.state.sdkMerchantId, 'new');
});
const funding = { PAYPAL: 'paypal', PAYLATER: 'paylater', CREDIT: 'credit', VENMO: 'venmo', CARD: 'card' };
for (const [method, expected] of [['paypal', ['paypal']], ['paylater', ['paylater', 'credit']], ['venmo', ['venmo']], ['bcdc', ['card']]]) {
  test(`${method} initializes only its requested funding sources`, async () => {
    const calls = [], renders = [];
    const h = harness({ FUNDING: funding, Buttons: opts => { calls.push(opts); return { isEligible: () => true, render: () => { renders.push(opts.fundingSource); return Promise.resolve(); } }; } });
    await h.renderButtons(h.PAYMENT_METHODS[method], h.slot, method);
    assert.deepEqual(renders, expected);
    assert.equal(Boolean(calls[0].expandCardForm), method === 'bcdc');
  });
}
test('Pay Later renders eligible Credit even when Pay Later is unavailable', async () => {
  const rendered = [];
  const h = harness({ FUNDING: funding, Buttons: opts => ({ isEligible: () => opts.fundingSource === 'credit', render: () => rendered.push(opts.fundingSource) }) });
  await h.renderButtons(h.PAYMENT_METHODS.paylater, h.slot, 'paylater');
  assert.deepEqual(rendered, ['credit']);
  assert.equal(h.slot.children.length, 1);
});
for (const [name, paypal, pattern] of [
  ['missing Buttons', {}, /Buttons component/],
  ['missing explicit funding', { FUNDING: {}, Buttons() { assert.fail('must not create default button'); } }, /funding source/],
  ['ineligible', { FUNDING: funding, Buttons: () => ({ isEligible: () => false }) }, /isEligible=false/],
  ['eligibility exception', { FUNDING: funding, Buttons: () => ({ isEligible() { throw Error('eligibility unavailable'); } }) }, /eligibility check failed.*eligibility unavailable/],
  ['render rejection', { FUNDING: funding, Buttons: () => ({ isEligible: () => true, render: () => Promise.reject(Error('iframe error')) }) }, /button rendering failed.*iframe error/],
]) {
  test(`Buttons reports ${name}`, async () => {
    const h = harness(paypal); await h.renderButtons(h.PAYMENT_METHODS.paypal, h.slot, 'paypal');
    assert.match(messages(h.slot), pattern);
    if (name !== 'ineligible') assert.equal(h.state.rendered.paypal, false);
  });
}
function cardFields({ eligible = true, render, form = { isFormValid: true }, submit } = {}) {
  const field = () => ({ render: render || (() => Promise.resolve()) });
  return { isEligible: () => eligible, NumberField: field, ExpiryField: field, CVVField: field, getState: () => Promise.resolve(form), submit: submit || (() => Promise.resolve()) };
}
for (const [name, paypal, pattern] of [
  ['missing component', {}, /CardFields component/],
  ['initialization exception', { CardFields() { throw Error('init failed'); } }, /initialization failed.*init failed/],
  ['ineligible merchant', { CardFields: () => cardFields({ eligible: false }) }, /isEligible\(\) returned false/],
  ['eligibility exception', { CardFields: () => ({ isEligible() { throw Error('eligibility unavailable'); } }) }, /eligibility check failed.*eligibility unavailable/],
  ['render rejection', { CardFields: () => cardFields({ render: () => Promise.reject(Error('field error')) }) }, /rendering failed.*field error/],
]) {
  test(`ACDC reports ${name}`, async () => {
    const h = harness(paypal); await h.renderCardFields(h.slot);
    assert.match(messages(h.slot), pattern);
    assert.equal(h.state.cardFields, null);
  });
}
test('ACDC waits for all card fields, rejects invalid form and re-enables button', async () => {
  let finish; const rendered = new Promise(resolve => { finish = resolve; }); let submits = 0;
  const h = harness({ CardFields: () => cardFields({ render: () => rendered, form: { isFormValid: false, errors: ['INVALID_CVV'] }, submit: () => { submits++; } }) });
  const loading = h.renderCardFields(h.slot);
  assert.equal(h.payButton.disabled, true);
  finish(); await loading;
  assert.equal(h.payButton.disabled, false);
  await h.payButton.events.click();
  assert.equal(submits, 0);
  assert.match(h.result.textContent, /INVALID_CVV/);
  assert.equal(h.payButton.disabled, false);
});
for (const reject of [false, true]) {
  test(`ACDC valid form ${reject ? 'recovers from submit rejection' : 'submits once'}`, async () => {
    let submits = 0;
    const h = harness({ CardFields: () => cardFields({ submit: () => { submits++; return reject ? Promise.reject(Error('declined')) : Promise.resolve(); } }) });
    await h.renderCardFields(h.slot);
    await h.payButton.events.click();
    assert.equal(submits, 1);
    assert.equal(h.payButton.disabled, false);
    if (reject) assert.match(h.result.textContent, /declined/);
  });
}


test('delayed checkout sends selected mode, fills captured order and manually requests disbursement', async () => {
  const h = harness();
  const ids = Object.fromEntries(['disbursement-mode', 'disbursement-panel', 'disbursement-order-id', 'disburse-money', 'disbursement-result', 'disbursement-debug', 'disbursement-response', 'disbursement-details'].map(id => [id, element(id)]));
  const lookup = h.context.document.getElementById;
  h.context.document.getElementById = id => ids[id] || lookup(id);
  h.context.DEMO.urls = { createOrder: '/create', captureOrder: '/capture', disburse: '/disburse' };
  const requests = [];
  h.context.fetch = async (url, options) => {
    requests.push({ url, body: JSON.parse(options.body) });
    const data = url === '/create' ? { id: 'ORDER-1' } : url === '/capture' ? { id: 'ORDER-1', purchase_units: [{ payments: { captures: [{ status: 'COMPLETED', id: 'CAPTURE-1' }] } }] } : { apiStatus: 200, referenceId: 'CAPTURE-1', debugId: 'debug-payout', response: { item_id: 'PAYOUT-1' } };
    return { ok: true, status: 200, json: async () => data };
  };
  h.state.merchantId = 'seller';
  ids['disbursement-mode'].value = 'DELAYED';
  h.showDisbursementPanel();
  assert.equal(ids['disbursement-panel'].hidden, false);
  const id = await h.createOrderApi();
  assert.equal(requests[0].body.disbursementMode, 'DELAYED');
  assert.equal(await h.doCapture(id), true);
  assert.equal(requests.length, 2);
  assert.equal(ids['disbursement-order-id'].value, 'ORDER-1');
  assert.match(h.result.textContent, /Awaiting disbursement/);
  await h.disburseMoney();
  assert.deepEqual(requests[2], { url: '/disburse', body: { merchantId: 'seller', orderId: 'ORDER-1' } });
  assert.match(ids['disbursement-result'].textContent, /CAPTURE-1/);
  assert.match(ids['disbursement-debug'].textContent, /debug-payout/);
  assert.equal(ids['disburse-money'].disabled, true);
  ids['disbursement-mode'].value = 'INSTANT';
  h.showDisbursementPanel();
  assert.equal(ids['disbursement-panel'].hidden, true);
});


test('currency selector preserves the delayed mode and other checkout query parameters', () => {
  const listeners = [];
  const currency = element('select');
  currency.value = 'USD';
  const amount = element('input');
  amount.value = '42.50';
  const mode = element('select');
  mode.value = 'DELAYED';
  const urls = [];
  const context = {
    URL,
    document: {
      addEventListener(type, listener) { listeners.push(listener); },
      getElementById(id) { return { 'demo-currency': currency, 'demo-amount': amount, 'disbursement-mode': mode }[id]; },
    },
    location: { href: 'https://cpmerchant1.cwen5.com/paypal/connected-v5/checkout-cp4?merchantId=A&method=applepay', replace: url => urls.push(url) },
  };
  context.window = context;
  vm.runInNewContext(checkout, context);
  listeners[0]();
  currency.value = 'EUR';
  currency.events.change.call(currency);
  const url = new URL(urls[0]);
  assert.equal(url.searchParams.get('currency'), 'EUR');
  assert.equal(url.searchParams.get('amount'), '42.50');
  assert.equal(url.searchParams.get('disbursementMode'), 'DELAYED');
  assert.equal(url.searchParams.get('merchantId'), 'A');
  assert.equal(url.searchParams.get('method'), 'applepay');
});
