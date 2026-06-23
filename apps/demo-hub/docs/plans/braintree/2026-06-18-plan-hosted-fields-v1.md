# Braintree Hosted Fields Demo — Implementation Plan

> **For agentic workers:** Implement task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> ⚠️ **Opus 限制：本计划为 markdown。实际写 `.js`/`.ejs` 代码必须切换到非 Opus 模型（如 Sonnet）后执行。**
>
> **验证方式说明：** demo-hub 无 JS 测试框架，沿用既有 demo 的人工验证方式——curl 后端路由、浏览器跑前端、控制台看事件/inspect、sandbox 真实扣款，结果记入 `docs/test-cases.md`。

**Goal:** 在 demo-hub 新增 Braintree `server-sdk` Hosted Fields demo：自定义卡片字段 → tokenize →（可选 3DS verifyCard）→ 后端 transaction.sale，全部事件 + 关键对象打印到控制台。

**Architecture:** 复用现有 `_factory.js`（GET 生成 clientToken / POST 调 transaction.sale）+ `_config.js`（gateway）。新增 1 个路由文件、1 个 EJS、1 个前端 JS，并在 `app.js` 挂载一行。前端用 braintree-web v3.143.0 的 client + hosted-fields + three-d-secure + data-collector 模块。

**Tech Stack:** Node.js + Express + EJS；浏览器 Vanilla JS（IIFE）；braintree-web SDK 3.143.0；braintree node SDK（已装）；Supabase（产品配置，已有行）。

**关联设计：**
- 后端：`apps/demo-hub/docs/design/braintree/2026-06-18-design-be-hosted-fields.md`
- 前端：`apps/demo-hub/docs/design/braintree/2026-06-18-design-fe-hosted-fields.md`
- 参考实现：`src/routes/braintree/server-sdk/dropin-ui.js`、`src/public/js/braintree/server-sdk/dropin-ui.js`、`src/views/braintree/server-sdk/dropin-ui.ejs`

---

## File Structure

| 文件 | 操作 | 职责 |
|---|---|---|
| `apps/demo-hub/src/routes/braintree/server-sdk/hosted-fields.js` | 创建 | 工厂路由：`clientTokenOptions` + `buildTransaction` |
| `apps/demo-hub/src/app.js` | 修改 | 挂载 hosted-fields router 一行 |
| `apps/demo-hub/src/views/braintree/server-sdk/hosted-fields.ejs` | 创建 | 表单 + `window.DEMO` 注入 + SDK 脚本 + 本页 `<style>` |
| `apps/demo-hub/src/public/js/braintree/server-sdk/hosted-fields.js` | 创建 | client/hostedFields/3DS/dataCollector + 事件 + inspect + tokenize + verifyCard + fetch sale |
| `docs/test-cases.md` / `docs/progress.md` / `docs/debug-log.md` | 修改 | 记录验证结果与实测结论 |

> Supabase `hosted-fields` 行预计已存在（dropin 上线时批量插入），Task 7 仅核对/补插。

---

## Task 1: 后端路由 + 挂载（先打通 GET clientToken）

**Files:**
- Create: `apps/demo-hub/src/routes/braintree/server-sdk/hosted-fields.js`
- Modify: `apps/demo-hub/src/app.js`（Braintree server-sdk 块，dropin-ui 之后）

- [ ] **Step 1: 写路由文件**

`hosted-fields.js`（`buildTransaction` 的 `customer/billing/shipping/lineItems/descriptor` 直接照搬 `dropin-ui.js` 第 30–82 行的非分支部分；删除所有 `paymentType` 分支，因为 Hosted Fields 只产 CreditCard nonce）：

```js
const { createBraintreeRoute } = require('./_factory')
const C = require('../../../config/bt-constants')

module.exports = createBraintreeRoute({
  productKey: 'hosted-fields',
  view: 'braintree/server-sdk/hosted-fields',

  clientTokenOptions: function (req) {
    var currency = req.query.currency || 'USD'
    var mid = currency === 'EUR'
      ? process.env.BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
      : process.env.BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID
    return mid ? { merchantAccountId: mid } : {}
  },

  buildTransaction: function (nonce, amount, extra) {
    var currency = extra.currency || 'USD'
    var params = {
      amount: amount,
      paymentMethodNonce: nonce,
      deviceData: extra.deviceData,
      merchantAccountId: currency === 'EUR'
        ? process.env.BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
        : process.env.BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID,
      orderId: 'DEMO-BT-HF-' + Date.now(),
      customer: {
        firstName: C.BILLING_FIRST_NAME,
        lastName:  C.BILLING_LAST_NAME,
        email:     C.BILLING_EMAIL,
        internationalPhone: {
          countryCode:    C.COUNTRY_DIAL_MAP[C.BILLING_COUNTRY_CODE] || '1',
          nationalNumber: C.BILLING_PHONE,
        },
      },
      billing: {
        firstName:         C.BILLING_FIRST_NAME,
        lastName:          C.BILLING_LAST_NAME,
        streetAddress:     C.BILLING_STREET_ADDRESS,
        extendedAddress:   C.BILLING_EXTENDED_ADDRESS,
        locality:          C.BILLING_LOCALITY,
        region:            C.BILLING_REGION,
        postalCode:        C.BILLING_POSTAL_CODE,
        countryCodeAlpha2: C.BILLING_COUNTRY_CODE,
      },
      shipping: {
        firstName:         C.SHIPPING_FIRST_NAME,
        lastName:          C.SHIPPING_LAST_NAME,
        streetAddress:     C.SHIPPING_STREET_ADDRESS,
        extendedAddress:   C.SHIPPING_EXTENDED_ADDRESS,
        locality:          C.SHIPPING_LOCALITY,
        region:            C.SHIPPING_REGION,
        postalCode:        C.SHIPPING_POSTAL_CODE,
        countryCodeAlpha2: C.SHIPPING_COUNTRY_CODE,
        shippingMethod:    C.SHIPPING_METHOD,
        internationalPhone: {
          countryCode:    C.COUNTRY_DIAL_MAP[C.SHIPPING_COUNTRY_CODE] || '1',
          nationalNumber: C.BILLING_PHONE,
        },
      },
      taxAmount:           C.TAX_AMOUNT,
      purchaseOrderNumber: C.PURCHASE_ORDER_NUMBER,
      lineItems: [{
        name:          C.LINE_ITEM_NAME,
        kind:          C.LINE_ITEM_KIND,
        quantity:      C.LINE_ITEM_QUANTITY,
        unitAmount:    amount,
        totalAmount:   amount,
        description:   C.LINE_ITEM_DESCRIPTION,
        productCode:   C.LINE_ITEM_PRODUCT_CODE,
        commodityCode: C.LINE_ITEM_COMMODITY_CODE,
        unitOfMeasure: C.LINE_ITEM_UNIT_OF_MEASURE,
        url:           C.LINE_ITEM_URL,
      }],
      descriptor: {
        name:  C.DESCRIPTOR_NAME,
        phone: C.DESCRIPTOR_PHONE,
        url:   C.DESCRIPTOR_URL,
      },
      options: { submitForSettlement: true },
    }
    console.log('[hosted-fields] buildTransaction params:', JSON.stringify(params, null, 2))
    return params
  },
})
```

> 实现前先确认 `bt-constants.js` 中上述 `C.*` 字段名是否与 dropin 用的一致（dropin 已用同名，应一致）；若有差异以 `bt-constants.js` 实际导出为准。

- [ ] **Step 2: 在 app.js 挂载**

在 `apps/demo-hub/src/app.js` 现有 `app.use(btSdk, require('./routes/braintree/server-sdk/dropin-ui'))` 下一行新增：

```js
app.use(btSdk, require('./routes/braintree/server-sdk/hosted-fields'))
```

- [ ] **Step 3: 启动并验证 GET 返回 clientToken 注入页面**

Run:
```bash
npm run dev:demo-hub
# 另开终端
curl -s 'http://localhost:3000/braintree/server-sdk/hosted-fields?currency=USD&amount=10.00' | grep -c 'clientToken'
```
Expected: 输出 `>=1`（页面含注入的 clientToken）。若 500，检查 `.env` 的 `BRAINTREE_US_*` 与 `BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID`。

> 注：此时 EJS 尚未创建，GET 会因找不到 view 报错——可先用临时占位：若想纯测路由，先做 Task 2 再回来验证。**建议顺序：Task 1 Step1–2 → Task 2 → 回到 Task 1 Step3。**

- [ ] **Step 4: Commit**

```bash
git add apps/demo-hub/src/routes/braintree/server-sdk/hosted-fields.js apps/demo-hub/src/app.js
git commit -m "feat(braintree): add hosted-fields route + mount"
```

---

## Task 2: EJS 视图（结构 + 注入 + SDK 脚本 + 样式）

**Files:**
- Create: `apps/demo-hub/src/views/braintree/server-sdk/hosted-fields.ejs`

- [ ] **Step 1: 写 EJS（参考 dropin-ui.ejs 的 header/amount-row/threeds-row/footer，替换中间为字段表单）**

```ejs
<%- include('../../partials/header', {
  title, provider, sdkVersion, currentProductKey, currentSdkVersion,
  sidebarProducts, showSidebar
}) %>

<div class="sandbox-page">
  <div class="sandbox-header">
    <span class="provider-badge badge-braintree">Braintree · server-sdk · Hosted Fields</span>
    <h1><%= title %></h1>
    <p>Custom card fields (PCI SAQ A) — card number, expiry, CVV</p>
  </div>

  <div class="sandbox-card">
    <div class="amount-row">
      <div class="currency-group">
        <label class="field-label" for="demo-currency">Currency</label>
        <select id="demo-currency" class="currency-select" aria-label="Select currency">
          <% ['USD','EUR'].forEach(function (c) { %>
            <option value="<%= c %>" <%= currency === c ? 'selected' : '' %>><%= c %></option>
          <% }) %>
        </select>
      </div>
      <div class="amount-group">
        <label class="field-label" for="demo-amount">Amount</label>
        <div class="amount-input-wrapper">
          <input id="demo-amount" class="amount-input" type="text" inputmode="decimal"
            value="<%= defaultAmount %>" placeholder="0.00" aria-label="Payment amount" />
        </div>
      </div>
    </div>

    <div class="threeds-row">
      <input type="checkbox" id="threeds-toggle" class="threeds-input" />
      <label for="threeds-toggle" class="threeds-switch" aria-label="Enable 3DS Verification"></label>
      <span class="threeds-label">Enable 3DS Verification</span>
    </div>

    <span class="sandbox-mode-badge" style="display:inline-block;margin:8px 0 16px">⚡ Sandbox Mode</span>

    <form id="hf-form">
      <div class="field-group">
        <label class="field-label" for="hf-number">Card Number</label>
        <div class="field-host" id="hf-number"><span class="hf-card-icon" id="hf-card-icon"></span></div>
      </div>
      <div class="field-row">
        <div class="field-group">
          <label class="field-label" for="hf-expiration">Expiration (MM/YY)</label>
          <div class="field-host" id="hf-expiration"></div>
        </div>
        <div class="field-group">
          <label class="field-label" for="hf-cvv" id="hf-cvv-label">CVV</label>
          <div class="field-host" id="hf-cvv"></div>
        </div>
      </div>
      <button id="pay-btn" class="pay-btn pay-btn-braintree" type="submit" disabled>Pay Now</button>
    </form>

    <button id="reset-btn" class="pay-btn pay-btn-braintree" type="button" style="display:none">New Payment</button>

    <div class="result-msg" id="result" role="alert" aria-live="polite"></div>
    <pre id="response-data" style="display:none;margin-top:8px;padding:10px 14px;border-radius:6px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);font-family:var(--font-mono);font-size:11px;line-height:1.6;color:var(--fg-muted);white-space:pre-wrap;word-break:break-all;max-height:280px;overflow-y:auto"></pre>

    <div class="test-hint">
      No 3DS: <strong>4111 1111 1111 1111</strong> &nbsp;·&nbsp;
      3DS MC: <strong>5200000000002151</strong> &nbsp;·&nbsp;
      3DS Amex: <strong>340000000002534</strong> &nbsp;·&nbsp; Exp any future · CVV any
    </div>
  </div>
</div>

<style>
  /* 3DS 开关（从 dropin-ui.ejs 复制 .threeds-row/.threeds-input/.threeds-switch/.threeds-label 全部规则） */
  /* ↓ 复制 dropin-ui.ejs <style> 中 .threeds-* 的约 60 行，原样粘贴 */

  /* Braintree 容器 class → 复用现有 .field-host 视觉态（方案 A 别名） */
  #hf-number.braintree-hosted-fields-focused,
  #hf-expiration.braintree-hosted-fields-focused,
  #hf-cvv.braintree-hosted-fields-focused {
    border-color: var(--accent);
    box-shadow: 0 0 0 2px var(--accent-glow);
  }
  #hf-number.braintree-hosted-fields-valid,
  #hf-expiration.braintree-hosted-fields-valid,
  #hf-cvv.braintree-hosted-fields-valid { border-color: #22c55e; }
  #hf-number.braintree-hosted-fields-invalid,
  #hf-expiration.braintree-hosted-fields-invalid,
  #hf-cvv.braintree-hosted-fields-invalid {
    border-color: #ef4444;
    box-shadow: 0 0 0 2px rgba(239,68,68,0.15);
  }

  /* Hosted Fields 容器需要固定高度（styling.md：iframe 不自带高度） */
  .field-host { position: relative; min-height: 44px; display: flex; align-items: center; }
  #hf-number { padding-right: 48px; }
  .hf-card-icon {
    position: absolute; right: 12px; top: 50%; transform: translateY(-50%);
    width: 28px; height: 18px; opacity: .9; pointer-events: none;
  }
  .hf-card-icon svg { width: 100%; height: 100%; display: block; }
</style>

<script>
  window.DEMO = {
    clientToken: '<%- clientToken %>',
    amount:   '<%= defaultAmount %>',
    currency: '<%= currency %>',
    urls: { transaction: '/braintree/server-sdk/api/hosted-fields/transaction' },
  }
</script>
<script src="https://js.braintreegateway.com/web/3.143.0/js/client.min.js"></script>
<script src="https://js.braintreegateway.com/web/3.143.0/js/hosted-fields.min.js"></script>
<script src="https://js.braintreegateway.com/web/3.143.0/js/three-d-secure.min.js"></script>
<script src="https://js.braintreegateway.com/web/3.143.0/js/data-collector.min.js"></script>
<script src="/js/braintree/server-sdk/hosted-fields.js"></script>

<%- include('../../partials/footer', { showSidebar }) %>
```

> `.threeds-*` 样式：打开 `dropin-ui.ejs`，复制其 `<style>` 内 `.threeds-row` 到 `.threeds-label` 的全部规则，粘到上面标注处。不要改全局 CSS。

- [ ] **Step 2: 验证页面渲染（含 Task 1 Step3 的 GET 验证）**

Run:
```bash
curl -s 'http://localhost:3000/braintree/server-sdk/hosted-fields' | grep -c 'hf-number'
```
Expected: `>=1`。浏览器打开 `http://localhost:3000/braintree/server-sdk/hosted-fields`，应看到 3 个空字段容器（此时 iframe 尚未注入，因 JS 未写——容器为空框即可）。

- [ ] **Step 3: Commit**

```bash
git add apps/demo-hub/src/views/braintree/server-sdk/hosted-fields.ejs
git commit -m "feat(braintree): add hosted-fields EJS view"
```

---

## Task 3: 前端 JS — 基础流程（client → hostedFields → 事件 → tokenize → sale，先不做 3DS）

**Files:**
- Create: `apps/demo-hub/src/public/js/braintree/server-sdk/hosted-fields.js`

- [ ] **Step 1: 写 IIFE 骨架 + 常量 + inspect + 工具函数**

```js
(function () {
  'use strict';
  console.log('[hosted-fields] hosted-fields.js loaded');

  // ── 常量（前端无法 require，与服务端各维护一份，规则 BT-1）──
  var HF_CARDHOLDER_NAME = 'John Doe';
  var HF_BILLING_EMAIL   = 'john.doe@example.com';
  var HF_BILLING_PHONE   = '3125551212';
  var HF_BILLING_FIRST   = 'John';
  var HF_BILLING_LAST    = 'Doe';
  var HF_STREET          = '1 E Main St';
  var HF_EXT             = 'Suite 403';
  var HF_LOCALITY        = 'Chicago';
  var HF_REGION          = 'IL';
  var HF_POSTAL          = '60622';
  var HF_COUNTRY         = 'US';

  var currentAmount   = DEMO.amount;
  var currentCurrency = DEMO.currency;
  var hfInstance = null, tdsInstance = null, deviceData = null;

  function inspect(label, obj) {
    try {
      console.group('[hf-PROBE] ' + label);
      console.log('value:', obj); console.dir(obj);
      if (obj && typeof obj === 'object') {
        console.log('own keys     :', Object.keys(obj));
        console.log('own props    :', Object.getOwnPropertyNames(obj));
        var proto = Object.getPrototypeOf(obj);
        console.log('proto        :', proto);
        if (proto) console.log('proto methods:', Object.getOwnPropertyNames(proto));
      }
    } finally { console.groupEnd(); }
  }

  function showResult(msg, type) {
    var el = document.getElementById('result');
    el.textContent = msg; el.className = 'result-msg ' + type;
  }
  function showResponseData(data) {
    var el = document.getElementById('response-data');
    el.textContent = JSON.stringify(data, null, 2); el.style.display = 'block';
  }
  function clearResponseData() {
    var el = document.getElementById('response-data');
    el.textContent = ''; el.style.display = 'none';
  }

  // 占位：Task 4 实现卡种图标、Task 5 实现 3DS。先声明空函数避免引用错误。
  function updateCardIcon(/* event */) {}

  // ↓ 主初始化在 Step 2
  init();
})();
```

- [ ] **Step 2: client + hostedFields 创建 + 全部 8 事件 + dataCollector**

把以下 `init` 等函数补进 IIFE（替换 Step1 末尾的 `init();` 之前）：

```js
  var HF_STYLES = {
    'input': {
      'font-size': '14px',
      'font-family': 'Space Mono, Menlo, Consolas, monospace',
      'color': '#F8FAFC', 'transition': 'color 160ms',
    },
    ':focus':   { 'color': '#F8FAFC' },
    '.valid':   { 'color': '#22C55E' },
    '.invalid': { 'color': '#EF4444' },
  };
  var HF_FIELDS = {
    number:         { container: '#hf-number',     placeholder: '4111 1111 1111 1111' },
    expirationDate: { container: '#hf-expiration', placeholder: 'MM/YY' },
    cvv:            { container: '#hf-cvv',         placeholder: '•••' },
  };
  var HF_EVENTS = ['focus','blur','empty','notEmpty','cardTypeChange','validityChange','inputSubmitRequest','binAvailable'];

  function wireEvents(instance) {
    HF_EVENTS.forEach(function (name) {
      instance.on(name, function (event) {
        console.log('[hf-EVENT] ' + name + ' · emittedBy=' + (event && event.emittedBy), event);
        if (name === 'cardTypeChange' || name === 'binAvailable') inspect('event:' + name, event);
        if (name === 'cardTypeChange') updateCardIcon(event);
        if (name === 'validityChange' || name === 'empty' || name === 'notEmpty') refreshPayButton();
        if (name === 'inputSubmitRequest') tryPay();
      });
    });
  }

  function refreshPayButton() {
    if (!hfInstance) return;
    var state = hfInstance.getState();
    var allValid = Object.keys(state.fields).every(function (k) { return state.fields[k].isValid; });
    document.getElementById('pay-btn').disabled = !allValid;
  }

  function init() {
    braintree.client.create({ authorization: DEMO.clientToken }, function (clientErr, clientInstance) {
      if (clientErr) { showResult('✗ client.create failed: ' + clientErr.message, 'error'); return; }
      inspect('client', clientInstance);

      braintree.dataCollector.create({ client: clientInstance }, function (dcErr, dc) {
        if (!dcErr && dc) { deviceData = dc.deviceData; console.log('[hf] deviceData:', deviceData ? deviceData.slice(0,40)+'…' : undefined); }
      });

      braintree.hostedFields.create({ client: clientInstance, styles: HF_STYLES, fields: HF_FIELDS },
        function (hfErr, instance) {
          if (hfErr) { showResult('✗ hostedFields.create failed: ' + hfErr.message, 'error'); return; }
          inspect('hostedFields', instance);
          hfInstance = instance;
          wireEvents(instance);
          wireControls(clientInstance);
        });
    });
  }
```

- [ ] **Step 3: tokenize + fetch sale（基础，无 3DS）+ 控件联动**

```js
  function tokenizeErrorMessage(err) {
    switch (err.code) {
      case 'HOSTED_FIELDS_FIELDS_EMPTY':   return '请填写卡片信息';
      case 'HOSTED_FIELDS_FIELDS_INVALID': return '字段无效：' + (err.details && err.details.invalidFieldKeys || []).join(', ');
      case 'HOSTED_FIELDS_FAILED_TOKENIZATION':     return '卡片校验失败，请检查卡号';
      case 'HOSTED_FIELDS_TOKENIZATION_NETWORK_ERROR': return '网络错误，请重试';
      default: console.error('[hf] tokenize error:', err); return err.message || '未知错误';
    }
  }

  function sendSale(finalNonce, threeDSInfo) {
    fetch(DEMO.urls.transaction, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nonce: finalNonce, deviceData: deviceData,
        amount: currentAmount, currency: currentCurrency,
        threeDSecure: threeDSInfo,
      }),
    })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        inspect('transaction', data.transaction || data);
        if (data.error) {
          showResult('✗ ' + data.error, 'error'); clearResponseData();
          document.getElementById('pay-btn').disabled = false;
        } else {
          showResult('✓ ' + data.status + ' · TX: ' + data.transactionId, 'success');
          showResponseData(data.transaction || data);
          document.getElementById('hf-form').style.display = 'none';
          document.getElementById('reset-btn').style.display = 'block';
        }
      })
      .catch(function (e) {
        showResult('✗ Network error: ' + e.message, 'error');
        document.getElementById('pay-btn').disabled = false;
      });
  }

  function tryPay() {
    if (!hfInstance) return;
    var state = hfInstance.getState(); inspect('state', state);
    var allValid = Object.keys(state.fields).every(function (k) { return state.fields[k].isValid; });
    if (!allValid) { showResult('✗ 请检查卡片字段', 'error'); return; }

    document.getElementById('pay-btn').disabled = true;
    var tokenizeOpts = {
      cardholderName: HF_CARDHOLDER_NAME,
      billingAddress: { postalCode: HF_POSTAL },
    };
    console.log('[hf] tokenize opts:', tokenizeOpts);
    hfInstance.tokenize(tokenizeOpts, function (err, payload) {
      if (err) { showResult('✗ ' + tokenizeErrorMessage(err), 'error'); document.getElementById('pay-btn').disabled = false; return; }
      inspect('tokenizePayload', payload);
      var threeDsOn = document.getElementById('threeds-toggle').checked;
      if (threeDsOn) {
        verifyWith3DS(payload);   // Task 5 实现
      } else {
        sendSale(payload.nonce, null);
      }
    });
  }

  function wireControls(clientInstance) {
    document.getElementById('hf-form').addEventListener('submit', function (e) { e.preventDefault(); tryPay(); });

    document.getElementById('demo-currency').addEventListener('change', function () {
      var amt = document.getElementById('demo-amount').value || currentAmount;
      window.location.href = '?currency=' + this.value + '&amount=' + amt;
    });
    document.getElementById('demo-amount').addEventListener('change', function () {
      currentAmount = this.value || currentAmount;
    });

    document.getElementById('reset-btn').addEventListener('click', function () {
      clearResponseData();
      var el = document.getElementById('result'); el.textContent = ''; el.className = 'result-msg';
      ['number','cvv','expirationDate'].forEach(function (f) { hfInstance.clear(f); });
      document.getElementById('hf-form').style.display = '';
      document.getElementById('reset-btn').style.display = 'none';
      document.getElementById('pay-btn').disabled = true;
    });

    // verify3DS 需要 clientInstance，存到闭包变量
    window.__hfClient = clientInstance;
  }

  // 3DS 占位（Task 5 替换）
  function verifyWith3DS(payload) { sendSale(payload.nonce, null); }
```

- [ ] **Step 4: 浏览器验证基础流程**

Run: 浏览器打开 `http://localhost:3000/braintree/server-sdk/hosted-fields`，打开 DevTools Console。
Expected:
- Console 出现 `[hosted-fields] hosted-fields.js loaded`、`[hf-PROBE] client`、`[hf-PROBE] hostedFields`、`[hf] deviceData: …`。
- 三个字段渲染出可输入的 iframe；聚焦时绿框，输入 `4111...` 后逐步变绿。
- 输入合法卡（`4111 1111 1111 1111`，未来有效期，CVV 任意 3 位），3DS 开关**关**，点 Pay Now → Console 见 `[hf-EVENT]` 多条、`[hf-PROBE] state`、`[hf-PROBE] tokenizePayload`、`[hf-PROBE] transaction`；页面显示 `✓ <status> · TX: <id>`。
- 在 sandbox Control Panel 能看到该笔交易。

- [ ] **Step 5: Commit**

```bash
git add apps/demo-hub/src/public/js/braintree/server-sdk/hosted-fields.js
git commit -m "feat(braintree): hosted-fields basic flow (tokenize + sale + all events + inspect)"
```

---

## Task 4: 卡种品牌图标 + CVV 自适应（cardTypeChange）

**Files:**
- Modify: `apps/demo-hub/src/public/js/braintree/server-sdk/hosted-fields.js`（替换 Step1 的占位 `updateCardIcon`）

- [ ] **Step 1: 加卡种 SVG 常量 Map + 实现 updateCardIcon**

在常量区加内联 SVG（无 emoji，符合 no-emoji-icons），并替换占位函数：

```js
  // 简化的品牌色块 SVG（28x18），key 为 Braintree event.cards[0].type
  var HF_CARD_SVGS = {
    'visa':             '<svg viewBox="0 0 28 18"><rect width="28" height="18" rx="3" fill="#1A1F71"/><text x="14" y="13" font-size="8" fill="#fff" text-anchor="middle" font-family="Arial" font-weight="bold">VISA</text></svg>',
    'master-card':      '<svg viewBox="0 0 28 18"><rect width="28" height="18" rx="3" fill="#1E1E1E"/><circle cx="11" cy="9" r="6" fill="#EB001B"/><circle cx="17" cy="9" r="6" fill="#F79E1B" fill-opacity="0.9"/></svg>',
    'american-express': '<svg viewBox="0 0 28 18"><rect width="28" height="18" rx="3" fill="#2E77BC"/><text x="14" y="12" font-size="6" fill="#fff" text-anchor="middle" font-family="Arial" font-weight="bold">AMEX</text></svg>',
    'discover':         '<svg viewBox="0 0 28 18"><rect width="28" height="18" rx="3" fill="#1E1E1E"/><circle cx="20" cy="9" r="5" fill="#FF6000"/></svg>',
    'unknown':          '<svg viewBox="0 0 28 18"><rect width="28" height="18" rx="3" fill="none" stroke="#475569" stroke-width="1.5"/><rect x="4" y="7" width="20" height="2" fill="#475569"/></svg>',
  };

  function updateCardIcon(event) {
    var iconEl = document.getElementById('hf-card-icon');
    var cvvLabel = document.getElementById('hf-cvv-label');
    if (event.cards && event.cards.length === 1) {
      var card = event.cards[0];
      iconEl.innerHTML = HF_CARD_SVGS[card.type] || HF_CARD_SVGS.unknown;
      // CVV 名称/长度自适应（events.md 做法）
      var codeName = card.code && card.code.name ? card.code.name : 'CVV';
      var codeSize = card.code && card.code.size ? card.code.size : 3;
      cvvLabel.textContent = codeName;
      hfInstance.setAttribute({ field: 'cvv', attribute: 'placeholder', value: new Array(codeSize + 1).join('•') });
    } else {
      iconEl.innerHTML = HF_CARD_SVGS.unknown;
      cvvLabel.textContent = 'CVV';
      hfInstance.setAttribute({ field: 'cvv', attribute: 'placeholder', value: '•••' });
    }
  }
```

- [ ] **Step 2: 浏览器验证**

Run: 刷新页面，卡号框输入 `4`（Visa 前缀）→ 右侧出现 VISA 图标；清空输入 `34`（Amex）→ 出现 AMEX 图标且 CVV label 变 `CID`、placeholder 变 4 位 `••••`；输入 `5`（MC）→ MC 双圆。
Expected: 图标随卡种切换；CVV 自适应；Console 仍打印 `[hf-EVENT] cardTypeChange` + `[hf-PROBE] event:cardTypeChange`。

- [ ] **Step 3: Commit**

```bash
git add apps/demo-hub/src/public/js/braintree/server-sdk/hosted-fields.js
git commit -m "feat(braintree): hosted-fields card-type icon + CVV adaptation"
```

---

## Task 5: 3DS 开关 + verifyCard + liabilityShift 决策

**Files:**
- Modify: `apps/demo-hub/src/public/js/braintree/server-sdk/hosted-fields.js`（替换占位 `verifyWith3DS`）

- [ ] **Step 1: 实现 verifyWith3DS（先 inspect 实测 result 结构，再固定决策——遵循 probe-first）**

```js
  function liabilityOk(info) {
    if (!info) return false;
    if (info.liabilityShifted === true) return true;
    var s = info.status || '';
    if (s === 'authenticate_successful' || s === 'authenticate_attempt_successful') return true;
    // 未入会 / 不可用 / 绕过：无法 3DS，按未入会放行
    var e = info.enrolled || '';
    if (e === 'N' || e === 'U' || e === 'B') return true;
    return false;
  }

  function verifyWith3DS(payload) {
    var clientInstance = window.__hfClient;
    braintree.threeDSecure.create({ version: 2, client: clientInstance }, function (tdsErr, tds) {
      if (tdsErr) { showResult('✗ 3DS init failed: ' + tdsErr.message, 'error'); document.getElementById('pay-btn').disabled = false; return; }
      inspect('threeDSecure', tds);
      tdsInstance = tds;
      var verifyOpts = {
        amount: currentAmount,
        nonce: payload.nonce,
        bin: payload.details && payload.details.bin,
        email: HF_BILLING_EMAIL,
        billingAddress: {
          givenName: HF_BILLING_FIRST, surname: HF_BILLING_LAST,
          phoneNumber: HF_BILLING_PHONE,
          streetAddress: HF_STREET, extendedAddress: HF_EXT,
          locality: HF_LOCALITY, region: HF_REGION,
          postalCode: HF_POSTAL, countryCodeAlpha2: HF_COUNTRY,
        },
        onLookupComplete: function (data, next) { console.log('[hf] 3DS lookup:', data); next(); },
      };
      console.log('[hf] verifyCard opts:', verifyOpts);
      tds.verifyCard(verifyOpts, function (vErr, result) {
        if (vErr) { showResult('✗ 3DS verify failed: ' + vErr.message, 'error'); document.getElementById('pay-btn').disabled = false; return; }
        inspect('verifyCard result', result);
        var info = result.threeDSecureInfo;
        console.group('[hf-PROBE] 3DS decision');
        console.log('liabilityShifted :', info && info.liabilityShifted);
        console.log('liabilityShiftPossible :', info && info.liabilityShiftPossible);
        console.log('status :', info && info.status);
        console.log('enrolled :', info && info.enrolled);
        console.groupEnd();
        if (liabilityOk(info)) {
          sendSale(result.nonce, info);
        } else {
          showResult('✗ 3DS 未通过 (status: ' + (info && info.status) + ')，已拒绝', 'error');
          document.getElementById('pay-btn').disabled = false;
        }
      });
    });
  }
```

> **probe-first：** 首次实测时，先把 `liabilityOk` 临时改为 `return true`，跑一遍看 `[hf-PROBE] verifyCard result` 实际字段名（`liabilityShifted`/`status`/`enrolled` 是否如上），确认后再启用真正决策，结论写入 `docs/debug-log.md`。

- [ ] **Step 2: 浏览器验证 3DS**

Run: 刷新，**开启** 3DS 开关，输入 3DS 卡 `5200 0000 0000 2151`（未来有效期，CVV 任意），点 Pay。
Expected:
- Console: `[hf-PROBE] threeDSecure`、`[hf] verifyCard opts`、`[hf] 3DS lookup`、可能弹出 challenge 弹窗、`[hf-PROBE] verifyCard result`、`[hf-PROBE] 3DS decision`、`[hf-PROBE] transaction`。
- 通过后页面 `✓ <status> · TX: <id>`；sandbox 后台该交易 3DS 字段有值。
- 用普通卡 `4111...` 关闭 3DS 仍正常（回归 Task 3）。

- [ ] **Step 3: Commit**

```bash
git add apps/demo-hub/src/public/js/braintree/server-sdk/hosted-fields.js
git commit -m "feat(braintree): hosted-fields optional 3DS verifyCard + liabilityShift"
```

---

## Task 6: Supabase 核对 + 端到端验证 + 文档落地

**Files:**
- Modify: `apps/demo-hub/docs/test-cases.md`、`apps/demo-hub/docs/progress.md`、`apps/demo-hub/docs/debug-log.md`

- [ ] **Step 1: 核对 Supabase 行存在**

在 Supabase SQL Editor 执行：
```sql
SELECT provider, sdk_version, product_key, display_name, enabled, sort_order
FROM demohub.products
WHERE provider='braintree' AND sdk_version='server-sdk' AND product_key='hosted-fields';
```
Expected: 返回 1 行（dropin 上线时已插入）。若 0 行，执行：
```sql
INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES ('braintree','server-sdk','hosted-fields','Hosted Fields','Custom card UI with 3D Secure', true, 2);
```
插入后重启 demo-hub（启动时读一次缓存）。

- [ ] **Step 2: 首页卡片验证**

Run: 浏览器打开 `http://localhost:3000/`（localhost 无 hostname 重定向）。
Expected: Braintree → server-sdk 分组下出现 "Hosted Fields" 卡片，点击进入 demo 页。

- [ ] **Step 3: 全量回归（记录到 test-cases.md）**

逐项验证并在 `docs/test-cases.md` 勾选：
- [ ] USD 普通卡无 3DS → 成功
- [ ] EUR（切币种刷新）普通卡 → 成功（merchantAccountId 一致，BT-2）
- [ ] 3DS 卡开启 3DS → challenge → 成功
- [ ] 字段无效时 Pay 按钮 disabled、提交被拦截
- [ ] 8 个事件全部在 console 出现
- [ ] client/hostedFields/threeDSecure/state/tokenizePayload/verifyCard result/transaction 均有 `[hf-PROBE]` inspect
- [ ] 卡种图标 + CVV 自适应
- [ ] reset（New Payment）可重新支付

- [ ] **Step 4: 记录实测结论 + 进度**

- `docs/debug-log.md`：记录 `verifyCard result` 实际结构、`transaction.status` 成功值。
- `docs/progress.md`：追加本次完成条目（日期、产品、文件）。
- 若 `bt-constants.js` 缺少计划中引用的常量（如 `LINE_ITEM_COMMODITY_CODE`），记录差异与处理。

- [ ] **Step 5: Commit**

```bash
git add apps/demo-hub/docs/test-cases.md apps/demo-hub/docs/progress.md apps/demo-hub/docs/debug-log.md
git commit -m "docs(braintree): hosted-fields test cases + progress + debug notes"
```

---

## Self-Review（计划对照 spec）

- **Spec 覆盖：** clientToken（Task1）✓ / 前端字段集成（Task2-3）✓ / 全部事件打印（Task3 Step2）✓ / 对象 inspect（贯穿）✓ / tokenize（Task3）✓ / 3DS verifyCard（Task5）✓ / transaction.sale（Task1）✓ / 卡种图标 UI（Task4）✓ / 币种 BT-2（Task1+Task3）✓ / Supabase（Task6）✓。
- **Placeholder：** `updateCardIcon`/`verifyWith3DS` 在 Task3 以占位声明、Task4/5 给出完整实现，非 TODO；`.threeds-*` 样式明确指向 dropin-ui.ejs 复制来源。`C.*` 字段以 bt-constants 实际导出为准（Task1 Step1 注明先核对）。
- **类型/命名一致：** `hfInstance`/`tdsInstance`/`deviceData`/`sendSale`/`tryPay`/`verifyWith3DS`/`updateCardIcon`/`refreshPayButton` 全程一致；字段 id `hf-number`/`hf-expiration`/`hf-cvv` 在 EJS 与 JS 一致；事件名 8 个与参考文档一致。
- **风险点：** `window.__hfClient` 传递 clientInstance 给 3DS——可接受的简化；如不愿挂全局，可改为模块级变量 `var clientRef`（实现时二选一）。

---

## Execution Handoff

⚠️ **实现需切换到非 Opus 模型。** 切换后建议用 **Inline Execution**（`superpowers:executing-plans`）：本计划任务间有顺序依赖（Task1↔2 交叉验证、Task3 占位→Task4/5 填充），且验证大量靠浏览器/控制台人工观察，逐任务在同一会话执行 + 检查点更顺手。
