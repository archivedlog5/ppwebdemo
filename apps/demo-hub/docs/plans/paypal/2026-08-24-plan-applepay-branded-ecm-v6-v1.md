# PayPal JSSDK v6 Branded / Hosted Apple Pay (`applepay-branded-ecm`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> ⚠️ **模型限制：本 plan 的编码步骤禁止在 Opus 下执行**（Opus 只写 markdown）。用非 Opus 模型（如 Sonnet）执行。
>
> ⚠️ **验证方式：demo-hub 无自动化测试框架**，验收靠浏览器手测 + 浏览器 Console 探针输出。每个 Task 的"验证"步骤即打开页面/看 Network/看 Console/走支付流。

**Goal:** 新建一个完全独立的 v6 demo，演示 PayPal 托管（Branded / Basic）Apple Pay —— 支付交互交给 PayPal hosted popup，不加载 Apple SDK、不做域名注册、不改现有 `applepay-ecm`。

**Architecture:** 自定义 Express 路由（CN 账号，3 端点：client-token / create-order / capture-order）+ EJS 视图（复刻 applepay-ecm 结构，注入 `window.DEMO`，脚本三段式 + brand bundle，无 Apple CDN）+ 静态 JS（IIFE：取 client token → createInstance → 资格/设备双检查 → 官方+客制双按钮同 handler → `session.start({}, orderPromise)` → onApprove capture）。`config/paypal.js` 新增对称的 `getCNClientToken`。

**Tech Stack:** Node.js + Express + EJS + Vanilla JS（浏览器 var/IIFE）；PayPal JS SDK v6（`applepay-payments` + brand bundle）；Orders v2 REST API；Supabase `demohub.products` 配置。

**参考文件（照抄结构/常量）：**
- 路由结构：`src/routes/paypal/jssdk-v6/applepay-ecm.js`（CN 账号、GET+create+capture 三段）
- create-order body：`src/routes/paypal/jssdk-v6/paypal-ecm.js` 的 `buildBody`
- client token helper：`src/config/paypal.js` 的 `getUSClientToken`（照抄成 CN 版）
- 视图：`src/views/paypal/jssdk-v6/applepay-ecm.ejs`
- JS 工具函数（inspect/showResult/clearLoading/getCurrency/getAmount/validateAmount）：`src/public/js/paypal/jssdk-v6/applepay-ecm.js`

**规则约束：** V6-1（orderId 小写 d）、V6-2（start 传 Promise 不 await）、V6-10（showResult class = 'success'|'error'）、规则 13 / V6-APPLEPAY-5（capture 只认 COMPLETED）。

> ⚠️ **实测后更新（2026-08-24，详见 `docs/debug-log.md`）**：下方 Task 描述中的 **CN 账号** 与 create-order body **逐字复用 paypal-ecm（含 `payment_source.paypal`）** 两处均已被浏览器实测推翻，最终实现与本 plan 原文不同：
> 1. create-order body **移除**了整个 `payment_source.paypal` 字段（托管会话自带 `apple_pay` payment source，带 `payment_source` 会导致弹窗 "Something went wrong"）；
> 2. 账号从 **CN 改为 HK**（CN 沙盒商户国家解析出无效 ISO 码 `"C2"`，Apple `ApplePaySession` 拒绝）；`config/paypal.js` 新增的是 `getHKToken`/`getHKClientToken`，而非本 plan Task 1 的 `getCNClientToken`；
> 3. `clientMetadataId` 从「忽略」改为「采纳」（`crypto.randomUUID()`，PDF Step 3 推荐参数）。
>
> 以下 Task 步骤保留作为原始实现记录；实际落地状态以 `docs/debug-log.md`、`docs/design/paypal/2026-08-24-design-be-applepay-branded-ecm-v6.md` 第 10 节为准。

---

## Task 1: 后端 — 新增 `getCNClientToken` helper

**Files:**
- Modify: `apps/demo-hub/src/config/paypal.js`（在 `getUSClientToken` 之后新增函数，并加入 `module.exports`）

- [ ] **Step 1: 新增 `getCNClientToken` 函数**

在 `getUSClientToken`（约第 66–98 行）之后插入：

```js
/**
 * Browser-safe client token (CN account).
 * Branded Apple Pay is hosted on PayPal's domain — no domains[] needed.
 * Not cached — called once per page load.
 * @param {object} [opts]
 * @param {string} [opts.intent] - e.g. 'sdk_init'. Omit for default.
 */
async function getCNClientToken({ intent } = {}) {
  const clientId = process.env.PAYPAL_CN_CLIENT_ID;
  const clientSecret = process.env.PAYPAL_CN_CLIENT_SECRET;

  const params = {
    grant_type: "client_credentials",
    response_type: "client_token",
  };
  if (intent) params.intent = intent;

  const body = new URLSearchParams(params).toString();

  const res = await fetch(`${API}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization:
        "Basic " +
        Buffer.from(`${clientId}:${clientSecret}`).toString("base64"),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`PayPal CN client token failed (${res.status}): ${text}`);
  }
  const data = await res.json();
  return data.access_token;
}
```

- [ ] **Step 2: 加入 exports**

把最后一行的 `module.exports` 从：

```js
module.exports = { getCNToken, getUSToken, getFRToken, getUSClientToken, API, getHeaders };
```

改为：

```js
module.exports = { getCNToken, getUSToken, getFRToken, getUSClientToken, getCNClientToken, API, getHeaders };
```

- [ ] **Step 3: 验证语法**

Run: `cd apps/demo-hub && node -e "const p=require('./src/config/paypal'); console.log(typeof p.getCNClientToken)"`
Expected: 打印 `function`（无报错）

---

## Task 2: 后端 — 新增路由文件（4 端点）

**Files:**
- Create: `apps/demo-hub/src/routes/paypal/jssdk-v6/applepay-branded-ecm.js`

- [ ] **Step 1: 创建路由文件**

```js
'use strict'

/* Custom: Branded / Basic Apple Pay (v6) — PayPal-hosted popup.
   Auth = CN client token (intent=sdk_init). create-order body = paypal-ecm (payment_source.paypal). */
const { Router }                               = require('express')
const fetch                                    = require('node-fetch')
const { getProduct, getProviderProducts }      = require('../../../config/products')
const { getCNToken, getCNClientToken, API, getHeaders } = require('../../../config/paypal')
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

// Browser-safe CN client token (intent=sdk_init)
router.get(`/api/${KEY}/client-token`, async (req, res) => {
  try {
    const clientToken = await getCNClientToken({ intent: 'sdk_init' })
    res.json({ clientToken })
  } catch (err) {
    console.error('[applepay-branded-ecm] client-token error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

// create-order (body = paypal-ecm: payment_source.paypal + SANDBOX_BUYER)
router.post(`/api/${KEY}/create-order`, async (req, res) => {
  try {
    const amount    = req.body.amount || C.DEFAULT_AMOUNT
    const currency  = resolveCurrency(req.body.currency)
    const amountErr = C.validateAmount(amount, currency)
    if (amountErr) return res.status(400).json({ error: amountErr })

    const token = await getCNToken()
    const zd    = C.isZeroDecimal(currency)
    const val   = zd ? String(Math.round(parseFloat(amount))) : parseFloat(amount).toFixed(2)
    const amt   = (c) => ({ currency_code: c, value: val })

    const body = {
      intent: C.INTENT.CAPTURE,
      payment_source: {
        paypal: { ...C.SANDBOX_BUYER, experience_context: C.EXPERIENCE_CONTEXT },
      },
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
    const token = await getCNToken()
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
```

- [ ] **Step 2: 验证语法**

Run: `cd apps/demo-hub && node -e "require('./src/routes/paypal/jssdk-v6/applepay-branded-ecm'); console.log('route ok')"`
Expected: 打印 `route ok`（无 require 报错）

---

## Task 3: 后端 — 挂载路由

**Files:**
- Modify: `apps/demo-hub/src/app.js`（v6 路由挂载块）

- [ ] **Step 1: 定位 v6 挂载块**

Run: `grep -n "routes/paypal/jssdk-v6/applepay-ecm" apps/demo-hub/src/app.js`
Expected: 输出一行现有 `app.use(...applepay-ecm...)`，记下其变量名（v6 前缀变量，如 `v6`）与行号。

- [ ] **Step 2: 在该行下方新增挂载**

在现有 applepay-ecm 挂载行之后加一行（沿用同一 v6 前缀变量）：

```js
app.use(v6, require('./routes/paypal/jssdk-v6/applepay-branded-ecm'))
```

> 若该文件用的不是变量 `v6` 而是字面量路径，照现有 applepay-ecm 那一行的写法对齐，只把 product 换成 `applepay-branded-ecm`。

- [ ] **Step 3: 验证启动**

Run: `cd apps/demo-hub && npm run dev`（或让 nodemon 重启）
Expected: 服务器启动无报错。`curl -s localhost:3000/paypal/jssdk-v6/api/applepay-branded-ecm/client-token` 返回 `{"clientToken":"..."}`（证明 helper + 路由 + 挂载都通）。若返回 500，看终端错误（多半是 `.env` 的 `PAYPAL_CN_CLIENT_ID/SECRET` 或 `intent=sdk_init` 被拒——后者按设计 be 文档第 8.3 回退无 intent 并记 debug-log）。

---

## Task 4: 视图 — EJS

**Files:**
- Create: `apps/demo-hub/src/views/paypal/jssdk-v6/applepay-branded-ecm.ejs`

- [ ] **Step 1: 创建视图**（复刻 applepay-ecm.ejs，改 badge/文案/官方区占位/window.DEMO/脚本）

```html
<%- include('../../partials/header', {
  title, provider, sdkVersion, currentProductKey, currentSdkVersion,
  sidebarProducts, showSidebar,
}) %>

<div class="sandbox-page">
  <div class="sandbox-header">
    <span class="provider-badge badge-paypal">PayPal · JSSDK v6 · Branded Apple Pay</span>
    <h1><%= title %></h1>
    <p>Branded Apple Pay via PayPal — the Apple Pay sheet opens inside a PayPal-hosted popup. No Apple SDK, no domain registration. Requires Safari on a supported Apple device with an Apple Pay–linked card.</p>
  </div>
  <div class="sandbox-card">
    <div class="amount-row">
      <div class="currency-group">
        <label class="field-label" for="demo-currency">Currency</label>
        <select id="demo-currency" class="currency-select" aria-label="Select currency">
          <% supportedCurrencies.forEach(function(c) { %>
            <option value="<%= c %>" <%= c === currency ? 'selected' : '' %>><%= c %></option>
          <% }) %>
        </select>
      </div>
      <div class="amount-group">
        <label class="field-label" for="demo-amount">Amount</label>
        <div class="amount-input-wrapper">
          <input id="demo-amount" class="amount-input" type="text" inputmode="decimal"
            value="<%= defaultAmount || '100.00' %>" placeholder="0.00"
            aria-label="Payment amount" />
        </div>
      </div>
    </div>
    <div class="amount-error" id="amount-error" role="alert"></div>
    <span class="sandbox-mode-badge" style="display:inline-block;margin-bottom:16px">⚡ Sandbox Mode</span>

    <div class="field-group">
      <label class="field-label">Shipping Address <span style="color:var(--fg-muted);font-weight:400">(pre-filled by merchant)</span></label>
      <div class="field-host" style="padding:10px 12px;color:var(--fg-muted);font-family:var(--font-mono);font-size:13px;line-height:1.6;cursor:default">
        <%= sandboxShipping.name %><br>
        <%= sandboxShipping.addressLine1 %><br>
        <%= sandboxShipping.adminArea2 %>, <%= sandboxShipping.adminArea1 %> <%= sandboxShipping.postalCode %><br>
        <%= sandboxShipping.countryCode %>
      </div>
    </div>

    <!-- Official: <apple-pay-mark> + checkout button injected by JS after both checks pass -->
    <div id="paypal-button-container" class="sdk-loading">
      <div class="sdk-spinner"></div><span>Loading Apple Pay...</span>
    </div>

    <div style="margin-top:12px">
      <button id="custom-applepay-btn" type="button" disabled
        style="width:100%;min-height:44px;padding:0 16px;display:flex;align-items:center;justify-content:center;gap:8px;background:var(--surface2);border:1px solid var(--border-hi);border-radius:8px;color:var(--fg);font-size:13px;font-weight:500;font-family:inherit;letter-spacing:0.02em;cursor:not-allowed;opacity:0.45;transition:background 150ms ease,border-color 150ms ease,transform 100ms ease"
      >Custom Apple Pay Button<span style="font-size:10px;padding:2px 5px;background:rgba(234,179,8,0.12);border:1px solid rgba(234,179,8,0.25);border-radius:3px;color:#c97a10;letter-spacing:0.06em;font-weight:600;line-height:1.4">DEMO</span></button>
      <p style="margin:6px 0 0;font-size:11px;color:var(--fg-muted);text-align:center;opacity:.7">Functional but not recommended for production</p>
    </div>

    <div class="result-msg" id="result" role="alert" aria-live="polite"></div>
  </div>
</div>

<script>
  window.DEMO = {
    components: ['applepay-payments'],
    pageType:   'checkout',
    urls: {
      clientToken:  '/paypal/jssdk-v6/api/applepay-branded-ecm/client-token',
      createOrder:  '/paypal/jssdk-v6/api/applepay-branded-ecm/create-order',
      captureOrder: '/paypal/jssdk-v6/api/applepay-branded-ecm/capture-order',
    },
  }
</script>
<script src="/js/paypal/jssdk-v6/init.js"></script>
<script src="/js/paypal/jssdk-v6/applepay-branded-ecm.js"></script>
<script defer src="https://www.sandbox.paypal.com/web-sdk/v6/core"></script>
<script defer src="https://www.sandbox.paypal.com/web-sdk/v6/brand"></script>

<%- include('../../partials/footer', { showSidebar }) %>
```

- [ ] **Step 2: 验证渲染**

打开 `http://localhost:3000/paypal/jssdk-v6/applepay-branded-ecm`。
Expected: 页面渲染出币种/金额/只读地址/loading 占位/客制按钮/result；Console 有 `init.js` 与产品 JS 的加载日志（Task 5 之后）。此刻 JS 尚未写，官方区停在 loading 属正常。

---

## Task 5: 静态 JS — 主逻辑 + 探针

**Files:**
- Create: `apps/demo-hub/src/public/js/paypal/jssdk-v6/applepay-branded-ecm.js`

- [ ] **Step 1: 创建 JS 文件**

```js
;(function () {
  'use strict'

  var LOG = '[applepay-branded-ecm]'
  console.log(LOG + ' applepay-branded-ecm.js loaded')

  // ── 常量块（浏览器无 require，与服务端各自维护）
  var ZERO_DECIMAL = ['JPY', 'KRW', 'TWD', 'CLP', 'IDR']

  // ── 工具函数（复刻自 applepay-ecm.js） ──────────────────────────────
  function inspect(label, obj) {
    try {
      console.group('[APPLEPAY-BRANDED-PROBE] ' + label)
      console.log('value:', obj)
      console.dir(obj)
      if (obj && typeof obj === 'object') {
        console.log('own keys     :', Object.keys(obj))
        console.log('own props    :', Object.getOwnPropertyNames(obj))
        var proto = Object.getPrototypeOf(obj)
        console.log('proto        :', proto)
        if (proto) console.log('proto methods:', Object.getOwnPropertyNames(proto))
      }
    } finally { console.groupEnd() }
  }

  function getCurrency() {
    var sel = document.getElementById('demo-currency')
    return sel ? sel.value : 'USD'
  }
  function getAmount() {
    var el = document.getElementById('demo-amount')
    return el ? el.value.trim() : ''
  }
  function validateAmount() {
    var err = document.getElementById('amount-error')
    var v = parseFloat(getAmount())
    if (isNaN(v) || v <= 0) {
      if (err) err.textContent = 'Enter a valid amount greater than 0'
      return false
    }
    if (err) err.textContent = ''
    return true
  }
  function showResult(text, type) {
    var el = document.getElementById('result')
    if (!el) return
    el.className = 'result-msg ' + type   // V6-10: 'success' | 'error'
    el.textContent = text
  }
  function clearLoading() {
    var c = document.getElementById('paypal-button-container')
    if (c) { c.classList.remove('sdk-loading'); c.innerHTML = '' }
    return c
  }

  // ── 取 CN client token（P0） ────────────────────────────────────────
  function getClientToken() {
    var urls = (window.DEMO || {}).urls
    return fetch(urls.clientToken)
      .then(function (r) { return r.json() })
      .then(function (d) {
        if (d.error) throw new Error(d.error)
        console.log(LOG + ' clientToken (head):', String(d.clientToken).slice(0, 12) + '…')  // P0
        return d.clientToken
      })
  }

  // ── create-order（V6-2：返回 Promise，click 内不 await） ─────────────
  function createOrder() {
    var urls = (window.DEMO || {}).urls
    return fetch(urls.createOrder, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ amount: getAmount(), currency: getCurrency() }),
    })
      .then(function (r) { return r.json() })
      .then(function (d) {
        if (d.error) throw new Error(d.error)
        return d.orderId   // V6-1: lowercase d
      })
  }

  // ── session 回调 ────────────────────────────────────────────────────
  var paymentSessionOptions = {
    onApprove: function (data) {
      console.group('[APPLEPAY-BRANDED-PROBE] onApprove')   // P6
      console.log('data   :', data)
      console.log('orderId:', data && data.orderId)
      console.groupEnd()
      var urls = (window.DEMO || {}).urls
      return fetch(urls.captureOrder, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ orderId: data.orderId }),   // V6-1
      })
        .then(function (r) { return r.json() })
        .then(function (order) {
          console.group('[APPLEPAY-BRANDED-PROBE] capture')   // P7
          console.log('full:', order)
          console.groupEnd()
          if (order.error) { showResult('✗ ' + order.error, 'error'); return }
          var cap = order.purchase_units &&
                    order.purchase_units[0] &&
                    order.purchase_units[0].payments &&
                    order.purchase_units[0].payments.captures &&
                    order.purchase_units[0].payments.captures[0]
          if (!cap || cap.status !== 'COMPLETED') {   // 规则 13 / V6-APPLEPAY-5
            showResult('✗ Capture failed · status: ' + (cap ? cap.status : 'unknown'), 'error')
            return
          }
          showResult('✓ Payment completed · ' + cap.id, 'success')
        })
        .catch(function (err) { showResult('✗ ' + (err.message || String(err)), 'error') })
    },
    onCancel: function () { showResult('Payment cancelled.', 'error') },   // V6-10: 红色
    onError:  function (err) { showResult('✗ ' + (err.message || String(err)), 'error') },
  }

  // ── click handler（官方 + 客制共用；V6-2） ──────────────────────────
  function onBrandedApplePayClick(session) {
    if (!validateAmount()) return
    var orderPromise = createOrder().then(function (id) { return { orderId: id } })
    try {
      // P5: 先用 {}，如需整页可换 { fullPageOverlay: { enabled: true } }
      session.start({}, orderPromise)
    } catch (err) {
      console.error(LOG + ' start error:', err)
      showResult('✗ ' + (err.message || String(err)), 'error')
    }
  }

  // ── 渲染官方 mark + checkout 按钮 + 启用客制按钮 ──────────────────────
  function renderButtons(session) {
    var container = clearLoading()
    if (container) {
      var mark = document.createElement('apple-pay-mark')   // P8: brand bundle 提供
      container.appendChild(mark)
      var checkoutBtn = document.createElement('button')
      checkoutBtn.type = 'button'
      checkoutBtn.textContent = 'Checkout with Apple Pay'
      checkoutBtn.style.cssText = 'width:100%;min-height:44px;margin-top:10px;background:#000;color:#fff;border:none;border-radius:8px;font-size:15px;font-weight:600;cursor:pointer'
      checkoutBtn.addEventListener('click', function () { onBrandedApplePayClick(session) })
      container.appendChild(checkoutBtn)
    }
    var custom = document.getElementById('custom-applepay-btn')
    if (custom) {
      custom.disabled = false
      custom.style.cursor = 'pointer'
      custom.style.opacity = '1'
      custom.addEventListener('click', function () { onBrandedApplePayClick(session) })
    }
  }

  // ── 主流程（PDF Step 2–7） ──────────────────────────────────────────
  function start() {
    getClientToken()
      .then(function (clientToken) {
        return paypal.createInstance({
          clientToken: clientToken,
          components:  (window.DEMO || {}).components || ['applepay-payments'],
          pageType:    (window.DEMO || {}).pageType || 'checkout',
        })
      })
      .then(function (instance) {
        inspect('instance', instance)   // P1
        return instance.findEligibleMethods({ currencyCode: getCurrency() })
          .then(function (eligibility) {
            inspect('eligibility', eligibility)   // P2
            if (!eligibility.isEligible('basic_apple_pay')) {
              clearLoading()
              showResult('Apple Pay not eligible for this account.', 'error')
              return
            }
            var session = instance.createBasicApplePayOneTimePaymentSession(paymentSessionOptions)
            inspect('session', session)   // P3
            return Promise.resolve(session.canMakePayments())
              .then(function (can) {
                console.log(LOG + ' canMakePayments:', can)   // P4
                if (!can) {
                  clearLoading()
                  showResult('Apple Pay is not available. Use Safari on a supported Apple device.', 'error')
                  return
                }
                renderButtons(session)
              })
          })
      })
      .catch(function (err) {
        console.error(LOG + ' init error:', err)
        clearLoading()
        showResult('✗ ' + (err.message || String(err)), 'error')
      })
  }

  // ── 入口 ────────────────────────────────────────────────────────────
  document.addEventListener('DOMContentLoaded', function () {
    var sel = document.getElementById('demo-currency')
    if (sel) sel.addEventListener('change', function () {
      var url = new URL(window.location.href)
      url.searchParams.set('currency', sel.value)
      url.searchParams.set('amount', getAmount())
      window.location.href = url.toString()
    })
  })
  window.addEventListener('load', function () {
    if (typeof paypal === 'undefined') {
      clearLoading()
      showResult('✗ PayPal SDK failed to load', 'error')
      return
    }
    start()
  })
})()
```

- [ ] **Step 2: 语法自检**

Run: `cd apps/demo-hub && node --check src/public/js/paypal/jssdk-v6/applepay-branded-ecm.js`
Expected: 无输出（语法正确）。

- [ ] **Step 3: 页面加载探针核对（P0–P4）**

打开页面，看 Console：
- `[applepay-branded-ecm] applepay-branded-ecm.js loaded`
- `clientToken (head): ...`（P0）
- `[APPLEPAY-BRANDED-PROBE] instance`（P1，确认含 `findEligibleMethods` / `createBasicApplePayOneTimePaymentSession`）
- `[APPLEPAY-BRANDED-PROBE] eligibility`（P2，看 `isEligible('basic_apple_pay')` 真实值）
- 若合格：`[APPLEPAY-BRANDED-PROBE] session`（P3，确认同步返回 + 有 `start`/`canMakePayments`）+ `canMakePayments: ...`（P4）

**探针发现与文档假设不符时**（例如 session 非同步返回、canMakePayments 非 Promise、eligibility key 不同），按实测调整代码，并把结论记入 `apps/demo-hub/docs/debug-log.md`（保留探针代码）。

---

## Task 6: Supabase 数据 + 首页验证

**Files:**（无代码文件；手动执行 SQL）

- [ ] **Step 1: 查询 v6 组内当前最大 sort_order**

Run（Supabase SQL Editor）:
```sql
SELECT product_key, sort_order FROM demohub.products
WHERE provider='paypal' AND sdk_version='jssdk-v6'
ORDER BY sort_order;
```
记下最大值 `MAX`，下一步 `<NEXT>` = `MAX + 1`。不要凭空猜测数字。

- [ ] **Step 2: 执行 INSERT**（把 `<NEXT>` 换成上一步算出的值）

```sql
INSERT INTO demohub.products
  (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES
  ('paypal', 'jssdk-v6', 'applepay-branded-ecm',
   'Apple Pay (Branded / Hosted)',
   'PayPal-hosted Apple Pay popup — no Apple SDK, no domain registration',
   true, <NEXT>)
ON CONFLICT (provider, sdk_version, product_key) DO UPDATE
  SET display_name = EXCLUDED.display_name,
      description  = EXCLUDED.description,
      enabled      = EXCLUDED.enabled,
      sort_order   = EXCLUDED.sort_order;
```

- [ ] **Step 2: 重启 demo-hub 并验证首页**

重启（nodemon `rs` 或重跑 `npm run dev`）。打开 `http://localhost:3000/`。
Expected: PayPal · JSSDK v6 分组下出现「Apple Pay (Branded / Hosted)」卡片；点击进入 `/paypal/jssdk-v6/applepay-branded-ecm`。

---

## Task 7: 端到端手测 + 探针定型（P5–P8）

**Files:**（无代码文件；记录到 `docs/test-cases.md` / `docs/debug-log.md`）

- [ ] **Step 1: 走支付流（需 Safari + Apple Pay 设备/沙盒卡）**

在支持的设备上点「Checkout with Apple Pay」或客制按钮：
- P5：确认 PayPal hosted popup 弹出（`session.start({}, orderPromise)` 生效）；记录 popup 形态。
- 完成 Apple Pay → P6：Console 打印 `onApprove` 的 `data.orderId`。
- P7：capture 响应 `captures[0].status`。
Expected: 成功时 result 显示 `✓ Payment completed · <captureId>`。

- [ ] **Step 2: 异常路径**

- 在 popup 内取消 → result 显示红色 `Payment cancelled.`
- 金额填 0 或非法 → 点按钮不发起，`#amount-error` 提示。

- [ ] **Step 3: P8 — `<apple-pay-mark>` 渲染核对**

确认官方区 `<apple-pay-mark>` 正常显示。若空白（brand bundle + defer 时序问题），改为在 `renderButtons` 里延迟一帧插入或确认 brand bundle 已加载后再插，记 `docs/debug-log.md`。

- [ ] **Step 4: 记录结果**

把 P5–P8 结论 + 通过/失败用例写入 `apps/demo-hub/docs/test-cases.md`；探针确认的 SDK 形态结论写入 `apps/demo-hub/docs/debug-log.md`（保留探针代码）。若 CN 账号资格为 false（预期风险），记为「已知限制」而非 bug。

- [ ] **Step 5: 更新进度**

在 `apps/demo-hub/docs/progress.md` 追加一条本 demo 的完成记录。

---

## Self-Review（spec 覆盖核对）

- R1 页面渲染 → Task 4
- R2 CN client token（sdk_init）→ Task 1 + Task 2（client-token 端点）
- R3 createInstance 忽略 clientMetadataId → Task 5 `start()`
- R4 isEligible('basic_apple_pay') → Task 5 + P2
- R5 createBasicApplePayOneTimePaymentSession + canMakePayments → Task 5 + P3/P4
- R6 官方+客制双按钮同 handler → Task 5 `renderButtons` / `onBrandedApplePayClick`
- R7 session.start hosted popup → Task 5 + Task 7 P5
- R8 capture COMPLETED → Task 5 `onApprove`
- R9 onCancel/onError 红色 → Task 5
- R10 首页卡片 → Task 6
- 后端 body 复用 paypal-ecm → Task 2 create-order
- getCNClientToken 新增 → Task 1
- 挂载 → Task 3
- 不触碰 applepay-ecm → 全程无该文件改动

无占位符；方法名一致（`onBrandedApplePayClick` / `renderButtons` / `getClientToken` / `createOrder` 全文统一）；orderId 全链路小写 d。
