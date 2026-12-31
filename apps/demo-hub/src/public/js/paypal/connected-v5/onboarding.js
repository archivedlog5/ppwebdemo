/**
 * Connected Path — Onboarding 页面逻辑
 * window.DEMO = {
 *   urls: { createReferral, referralData, status, merchants }
 * }
 */
;(function () {
  'use strict'

  var STATUS_LABEL = {
    ready:     'ready',
    pending:   'pending (awaiting merchant authorization)',
    not_ready: 'not_ready',
  }

  function inspect(label, obj) {
    try {
      console.group('[CP-PROBE] ' + label)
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

  function $(id) { return document.getElementById(id) }

  function showResult(text, type) {
    var el = $('referral-result')
    if (!el) return
    el.className = 'result-msg ' + type
    el.textContent = text
  }

  function showDebug(debugId, raw) {
    var el = $('debug-id')
    if (el) el.textContent = 'PayPal-Debug-Id: ' + (debugId || '—')
    var pre = $('last-response')
    if (pre) pre.textContent = raw === undefined ? '—' : JSON.stringify(raw, null, 2)
  }

  function readJson(response) {
    return response.json().catch(function () {
      throw new Error('HTTP ' + response.status + (response.statusText ? ' ' + response.statusText : '') + ' — server returned a non-JSON response')
    })
  }

  function showMerchantResult(text, type) {
    var el = $('merchants-result')
    if (!el) return
    el.className = 'result-msg ' + type
    el.textContent = text
  }

  function postJson(url, body) {
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then(readJson)
  }

  // ── 商户列表 ─────────────────────────────────────────────────────────
  function notReadyReason(m) {
    if (m.primary_email_confirmed === false) return 'email unconfirmed'
    if (m.payments_receivable === false) return 'not receivable yet'
    return 'not ready'
  }

  function statusText(m) {
    if (m.status === 'ready') return 'ready'
    if (m.status === 'pending') return 'pending (awaiting merchant authorization)'
    if (m.status === 'not_ready') return 'not_ready (' + notReadyReason(m) + ')'
    return String(m.status || 'unknown')
  }

  function td(text, style) {
    var cell = document.createElement('td')
    cell.textContent = text
    cell.style.cssText = 'padding:8px 6px;border-bottom:1px solid var(--border);' + (style || '')
    return cell
  }

  function renderMerchants(list) {
    var tbody = $('merchants-tbody')
    var empty = $('merchants-empty')
    var table = $('merchants-table')
    tbody.innerHTML = ''
    if (!list || list.length === 0) {
      empty.hidden = false
      table.style.display = 'none'
      return
    }
    empty.hidden = true
    table.style.display = ''
    list.forEach(function (m) {
      var tr = document.createElement('tr')
      tr.appendChild(td(m.tracking_id || '—'))
      tr.appendChild(td(m.merchant_id || '—'))
      tr.appendChild(td(statusText(m), m.status === 'ready' ? 'color:var(--success,#22c55e)' : 'color:var(--fg-muted)'))
      tr.appendChild(td(String(m.payments_receivable)))
      tr.appendChild(td(String(m.primary_email_confirmed)))
      var actions = document.createElement('td')
      actions.style.cssText = 'padding:8px 6px;border-bottom:1px solid var(--border)'
      var btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'pay-btn'
      btn.textContent = 'Check status'
      btn.style.cssText = 'width:auto;padding:0 12px;min-height:30px;font-size:11px'
      btn.addEventListener('click', function () { checkStatus(m.tracking_id) })
      actions.appendChild(btn)
      var referralBtn = document.createElement('button')
      referralBtn.type = 'button'
      referralBtn.className = 'pay-btn'
      referralBtn.textContent = 'Get Referral Data'
      referralBtn.style.cssText = 'width:auto;padding:0 12px;min-height:30px;font-size:11px;margin-top:4px'
      referralBtn.addEventListener('click', function () { getReferralData(m.tracking_id, referralBtn) })
      actions.appendChild(referralBtn)
      tr.appendChild(actions)
      tbody.appendChild(tr)
    })
  }

  async function loadMerchants() {
    var button = $('btn-refresh-merchants')
    if (button) button.disabled = true
    showMerchantResult('Loading merchants...', 'info')
    try {
      var response = await fetch(window.DEMO.urls.merchants, { cache: 'no-store' })
      if ([502, 503, 504].includes(response.status)) {
        await new Promise(function (resolve) { setTimeout(resolve, 500) })
        response = await fetch(window.DEMO.urls.merchants, { cache: 'no-store' })
      }
      var data = await readJson(response)
      if (!response.ok || data.error || !Array.isArray(data.merchants)) {
        throw new Error(data.error || 'HTTP ' + response.status + ' — unexpected merchant list response')
      }
      renderMerchants(data.merchants)
      showMerchantResult('', '')
      return data.merchants
    } catch (err) {
      showMerchantResult('✗ Failed to load merchants: ' + (err.message || String(err)) + '. Click Refresh to retry.', 'error')
    } finally {
      if (button) button.disabled = false
    }
  }

  function checkStatus(trackingId) {
    console.log('[connected-v5] check status for', trackingId)
    var url = window.DEMO.urls.status + '?tracking_id=' + encodeURIComponent(trackingId)
    fetch(url)
      .then(readJson)
      .then(function (d) {
        console.group('[CP-PROBE] onboarding status response')
        console.log('tracking_id:', trackingId)
        console.log('merchant   :', d.merchant)
        console.log('debugIds   :', d.debugIds)
        console.log('full       :', d)
        console.groupEnd()
        inspect('onboarding status response', d)
        showDebug((d.debugIds && d.debugIds[d.debugIds.length - 1]) || d.debugId, d)
        if (d.error) {
          showResult('✗ ' + d.error, 'error')
        } else if (d.merchant) {
          showResult('✓ ' + d.merchant.tracking_id + ' → ' + statusText(d.merchant), d.merchant.status === 'ready' ? 'success' : 'info')
        }
        return loadMerchants()
      })
      .catch(function (err) {
        showResult('✗ Status check failed: ' + (err.message || String(err)), 'error')
      })
  }

  async function getReferralData(trackingId, button) {
    button.disabled = true
    showResult('Getting referral data for ' + trackingId + '...', 'info')
    try {
      var url = window.DEMO.urls.referralData + '?tracking_id=' + encodeURIComponent(trackingId)
      var response = await fetch(url)
      var data = await readJson(response)
      showDebug(data.debugId, data)
      if (!response.ok || data.error) {
        showResult('✗ ' + (data.error || 'Get referral data failed'), 'error')
        return
      }
      showResult('✓ ' + trackingId + ' · Get Referral Data HTTP ' + data.apiStatus, 'success')
    } catch (err) {
      showResult('✗ Get referral data failed: ' + (err.message || String(err)), 'error')
    } finally {
      button.disabled = false
    }
  }

  // ── 创建接入链接 ──────────────────────────────────────────────────────
  function createReferral() {
    var trackingId = ($('referral-tracking-id').value || '').trim()
    if (!trackingId) {
      showResult('✗ tracking_id is required', 'error')
      return
    }
    var products = Array.from(document.querySelectorAll('input[name="referral-products"]:checked'), function (input) { return input.value })
    if (!products.length) {
      showResult('✗ Select at least one product', 'error')
      return
    }
    var body = {
      tracking_id: trackingId,
      products: products,
      delayedDisbursement: Boolean($('referral-delayed-disbursement')?.checked),
      email_address: ($('referral-email').value || '').trim() || undefined,
      country: ($('referral-country').value || '').trim() || undefined,
      business_name: ($('referral-business-name').value || '').trim() || undefined,
    }
    var btn = $('btn-create-referral')
    btn.disabled = true
    showResult('Creating referral link...', 'info')
    console.log('[connected-v5] create-referral request body:', body)

    postJson(window.DEMO.urls.createReferral, body)
      .then(function (d) {
        console.group('[CP-PROBE] create-referral response')
        console.log('tracking_id:', trackingId)
        console.log('action_url :', d.action_url)
        console.log('debugId    :', d.debugId)
        console.log('full       :', d)
        console.groupEnd()
        inspect('create-referral response', d)
        showDebug(d.debugId, d)
        btn.disabled = false
        if (d.error) {
          showResult('✗ ' + d.error, 'error')
          return
        }
        if (d.action_url) {
          $('referral-link-box').hidden = false
          $('referral-action-url').value = d.action_url
          $('referral-open-link').href = d.action_url
          // partner.js mini-browser：<action_url>&displayMode=minibrowser（data-paypal-button="true" 的链接）
          var partnerLink = $('referral-partnerjs-link')
          if (partnerLink) {
            var sep = d.action_url.indexOf('?') === -1 ? '?' : '&'
            partnerLink.href = d.action_url + sep + 'displayMode=minibrowser'
          }
          showResult('✓ Referral link created. After the merchant authorizes, PayPal redirects to the Return page which auto-updates the status (or click Check status later)', 'success')
        } else {
          showResult('✓ Created, but the response has no action_url (see raw response below)', 'info')
        }
        loadMerchants()
      })
      .catch(function (err) {
        btn.disabled = false
        showResult('✗ Create failed: ' + (err.message || String(err)), 'error')
      })
  }

  document.addEventListener('DOMContentLoaded', function () {
    console.log('[connected-v5] onboarding.js loaded')
    // Return 页跳回时带 ?tracking_id= → 预填表单
    try {
      var qsTracking = new URLSearchParams(window.location.search).get('tracking_id')
      var trackingInput = $('referral-tracking-id')
      if (qsTracking && trackingInput && !trackingInput.value) trackingInput.value = qsTracking
    } catch (e) {}
    var createBtn = $('btn-create-referral')
    if (createBtn) createBtn.addEventListener('click', createReferral)

    var copyBtn = $('btn-copy-url')
    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        var input = $('referral-action-url')
        if (!input || !input.value) return
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(input.value).then(function () { copyBtn.textContent = 'Copied' })
        } else {
          input.select()
          document.execCommand('copy')
          copyBtn.textContent = 'Copied'
        }
      })
    }

    var refreshBtn = $('btn-refresh-merchants')
    if (refreshBtn) refreshBtn.addEventListener('click', loadMerchants)

    loadMerchants()
  })
})()
