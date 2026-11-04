# PayPal Webhook Listener & Display Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add webhook listener endpoint and display page for PayPal JSSDK v5 demos

**Architecture:** Two new routes under `/paypal/jssdk-v5/` — listener (POST, hidden) receives webhooks, verifies via postback to PayPal, writes JSON Lines; display (GET, visible) reads file and renders list/detail UI

**Tech Stack:** Node.js, Express, EJS, Vanilla JS, Supabase (product config), PayPal REST API (verify-webhook-signature)

## Implementation Status (2026-11-04)

- [x] Task 1 Step 1 — `apps/demo-hub/data/webhooks/` created
- [ ] Task 1 Step 2 — `.gitignore` **not done** (demo-hub has no `.gitignore`; `data/webhooks/` is currently untracked)
- [x] Task 2 — `webhook-listener.js` created + mounted
- [x] Task 3 — `webhook-display.js` created + mounted
- [x] Task 4 — `webhook-display.ejs` created (server-side list + native `<details>` payload view)
- [ ] Task 5 — static display JS **not created** (detail view is server-rendered; no modal)
- [x] Task 6 — CSS added to `src/public/css/sandbox.css`
- [ ] Task 7 — Supabase rows (`webhook-listener` / `webhook-display`): not verified in this session
- [ ] Task 8 — `.env.example`: `WEBHOOK_ID` not added yet (`.env` itself has it)
- [ ] Task 9 — end-to-end test: pending (see `docs/test-cases.md` WHL/WHD)
- [ ] Task 10 — PayPal dashboard subscription: pending

**Post-implementation fixes (2026-11-04):**

1. **Process crash** — the global `express.json()` at the top of `src/app.js` consumed the body before `express.raw()`, so `req.body` was an object → `req.body.toString()` = `"[object Object]"` → `JSON.parse` outside the `try` in `verifyWithPayPal()` threw → unhandled rejection in the async route handler → Node 22 exited. Fix: removed the duplicate `express.json()` so `express.raw()` runs first.
2. **`PROJECT_ROOT` off-by-one** — `path.resolve(__dirname, "../../../../../../..")` is 7 levels → `/opt/node`; corrected to 6 levels → `/opt/node/ppwebdemo` in both listener and display (existing data copied from the old location).

Details: `docs/debug-log.md` 2026-11-04.

## Global Constraints

- Follow existing demo-hub routing convention: `/{provider}/{sdk_version}/{product_key}`
- EJS/JS separation: EJS injects `window.DEMO` config, static JS in `public/js/paypal/jssdk-v5/`
- Use existing `config/paypal.js` → `getCNToken()` for access token (8h cache)
- Webhook data stored in JSON Lines at `apps/demo-hub/data/webhooks/webhooks.jsonl`
- Listener returns 200 always (PayPal requirement)
- Products registered in Supabase `demohub.products` table
- UI designed with `ui-ux-pro-max` skill
- Environment variable: `WEBHOOK_ID` in `.env`

---

### Task 1: Create data directory and verify file structure

**Files:**
- Create: `apps/demo-hub/data/webhooks/` (directory)
- Modify: `apps/demo-hub/.gitignore` (add `/data/webhooks/`)

**Interfaces:**
- Produces: writable directory for JSON Lines file

- [ ] **Step 1: Create data directory**

```bash
mkdir -p apps/demo-hub/data/webhooks
```

- [ ] **Step 2: Add to .gitignore**

```bash
echo "/data/webhooks/" >> apps/demo-hub/.gitignore
```

- [ ] **Step 3: Verify directory exists and is writable**

```bash
ls -la apps/demo-hub/data/
```

---

### Task 2: Create webhook listener route (POST only)

**Files:**
- Create: `apps/demo-hub/src/routes/paypal/jssdk-v5/webhook-listener.js`
- Modify: `apps/demo-hub/src/app.js` (register route)

**Interfaces:**
- Consumes: `getCNToken()` from `config/paypal.js`, `WEBHOOK_ID` from env
- Produces: POST handler at `/paypal/jssdk-v5/webhook-listener`

- [ ] **Step 1: Create route file with postback verification and JSON Lines write**

```javascript
// apps/demo-hub/src/routes/paypal/jssdk-v5/webhook-listener.js
const express = require("express");
const router = express.Router();
const fs = require("fs").promises;
const path = require("path");
const fetch = require("node-fetch");
const { getCNToken } = require("../../../../config/paypal");

const WEBHOOK_ID = process.env.WEBHOOK_ID;
const DATA_DIR = path.join(__dirname, "../../../../../data/webhooks");
const DATA_FILE = path.join(DATA_DIR, "webhooks.jsonl");

async function ensureDataDir() {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
  } catch (e) {
    // directory may already exist
  }
}

async function appendWebhook(entry) {
  await ensureDataDir();
  const line = JSON.stringify(entry) + "\n";
  await fs.appendFile(DATA_FILE, line, "utf-8");
}

async function verifyWithPayPal(headers, rawBody) {
  const token = await getCNToken();
  const transmissionId = headers["paypal-transmission-id"];
  const transmissionTime = headers["paypal-transmission-time"];
  const certUrl = headers["paypal-cert-url"];
  const authAlgo = headers["paypal-auth-algo"];
  const transmissionSig = headers["paypal-transmission-sig"];

  if (!transmissionId || !transmissionTime || !certUrl || !authAlgo || !transmissionSig) {
    return { status: "FAILURE", error: "Missing required PayPal headers" };
  }

  if (!WEBHOOK_ID) {
    return { status: "FAILURE", error: "WEBHOOK_ID not configured in .env" };
  }

  const payload = {
    transmission_id: transmissionId,
    transmission_time: transmissionTime,
    cert_url: certUrl,
    auth_algo: authAlgo,
    transmission_sig: transmissionSig,
    webhook_id: WEBHOOK_ID,
    webhook_event: JSON.parse(rawBody),
  };

  try {
    const response = await fetch("https://api.sandbox.paypal.com/v1/notifications/verify-webhook-signature", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    const result = await response.json();
    return {
      status: response.ok && result.verification_status === "SUCCESS" ? "SUCCESS" : "FAILURE",
      response: result,
    };
  } catch (error) {
    return { status: "FAILURE", error: error.message };
  }
}

router.post("/", express.raw({ type: "application/json" }), async (req, res) => {
  const receivedAt = new Date().toISOString();
  const rawBody = req.body.toString("utf-8");
  const headers = req.headers;

  let parsedBody;
  try {
    parsedBody = JSON.parse(rawBody);
  } catch (e) {
    parsedBody = { parseError: "Invalid JSON", raw: rawBody };
  }

  const webhookId = parsedBody?.id || "unknown";
  const eventType = parsedBody?.event_type || "unknown";

  const verification = await verifyWithPayPal(headers, rawBody);

  const entry = {
    id: webhookId,
    received_at: receivedAt,
    event_type: eventType,
    headers: Object.fromEntries(
      Object.entries(headers).filter(([k]) => k.startsWith("paypal-"))
    ),
    body: parsedBody,
    verification,
  };

  try {
    await appendWebhook(entry);
  } catch (e) {
    console.error("[webhook-listener] Failed to write webhook:", e.message);
  }

  res.sendStatus(200);
});

module.exports = router;
```

- [ ] **Step 2: Register route in app.js**

```javascript
// In apps/demo-hub/src/app.js, add after line 78 (v5 block):
app.use(v5, require("./routes/paypal/jssdk-v5/webhook-listener"));
```

- [ ] **Step 3: Test route loads without error**

```bash
cd apps/demo-hub && node -e "require('./src/routes/paypal/jssdk-v5/webhook-listener')"
```

---

### Task 3: Create webhook display route (GET)

**Files:**
- Create: `apps/demo-hub/src/routes/paypal/jssdk-v5/webhook-display.js`
- Modify: `apps/demo-hub/src/app.js` (register route)

**Interfaces:**
- Consumes: JSON Lines file at `data/webhooks/webhooks.jsonl`
- Produces: GET handler at `/paypal/jssdk-v5/webhook-display`, renders `webhook-display.ejs`

- [ ] **Step 1: Create display route file**

```javascript
// apps/demo-hub/src/routes/paypal/jssdk-v5/webhook-display.js
const express = require("express");
const router = express.Router();
const fs = require("fs").promises;
const path = require("path");

const DATA_FILE = path.join(__dirname, "../../../../../data/webhooks/webhooks.jsonl");

async function readWebhooks() {
  try {
    const content = await fs.readFile(DATA_FILE, "utf-8");
    const lines = content.trim().split("\n").filter((l) => l.trim());
    return lines.map((line) => JSON.parse(line)).reverse(); // newest first
  } catch (e) {
    if (e.code === "ENOENT") return [];
    throw e;
  }
}

router.get("/", async (req, res) => {
  const webhooks = await readWebhooks();
  res.render("paypal/jssdk-v5/webhook-display", {
    webhooks,
    pageTitle: "Webhook Display",
  });
});

module.exports = router;
```

- [ ] **Step 2: Register route in app.js**

```javascript
// In apps/demo-hub/src/app.js, add after webhook-listener:
app.use(v5, require("./routes/paypal/jssdk-v5/webhook-display"));
```

---

### Task 4: Create display view (EJS)

**Files:**
- Create: `apps/demo-hub/src/views/paypal/jssdk-v5/webhook-display.ejs`

**Interfaces:**
- Consumes: `webhooks` array from route, `pageTitle`
- Produces: HTML page with table list + detail view

- [ ] **Step 1: Create EJS view with list table and detail modal**

```html
<!-- apps/demo-hub/src/views/paypal/jssdk-v5/webhook-display.ejs -->
<%- include('../../partials/header', { pageTitle: pageTitle, productKey: 'webhook-display', sdkVersion: 'jssdk-v5', provider: 'paypal' }) %>

<div class="container">
  <h1><%= pageTitle %></h1>
  <p class="subtitle">Received PayPal webhooks with verification results</p>

  <% if (webhooks.length === 0) { %>
    <div class="empty-state">
      <p>No webhooks received yet.</p>
      <p>Configure <code>https://pp.cwen5.com/paypal/jssdk-v5/webhook-listener</code> in PayPal Developer Dashboard → Webhooks.</p>
    </div>
  <% } else { %>
    <div class="table-wrapper">
      <table class="webhook-table" id="webhookTable">
        <thead>
          <tr>
            <th>Received Time</th>
            <th>Event Type</th>
            <th>Verification</th>
            <th>Webhook ID</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          <% webhooks.forEach((wh, index) => { %>
            <tr data-index="<%= index %>" class="webhook-row">
              <td><%= new Date(wh.received_at).toLocaleString() %></td>
              <td><code><%= wh.event_type %></code></td>
              <td>
                <span class="badge <%= wh.verification.status === 'SUCCESS' ? 'success' : 'failure' %>">
                  <%= wh.verification.status %>
                </span>
              </td>
              <td><code><%= wh.id %></code></td>
              <td><button class="btn-view" data-index="<%= index %>">View</button></td>
            </tr>
          <% }); %>
        </tbody>
      </table>
    </div>
  <% } %>

  <!-- Detail Modal -->
  <div class="modal-overlay" id="detailModal" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
    <div class="modal">
      <div class="modal-header">
        <h2 id="modalTitle">Webhook Details</h2>
        <button class="modal-close" id="closeModal" aria-label="Close">&times;</button>
      </div>
      <div class="modal-body">
        <div class="detail-tabs">
          <button class="tab-btn active" data-tab="headers">Headers</button>
          <button class="tab-btn" data-tab="body">Body</button>
          <button class="tab-btn" data-tab="verification">Verification</button>
        </div>
        <div class="tab-content">
          <pre class="tab-panel active" id="tab-headers"><code></code></pre>
          <pre class="tab-panel" id="tab-body"><code></code></pre>
          <pre class="tab-panel" id="tab-verification"><code></code></pre>
        </div>
      </div>
    </div>
  </div>
</div>

<script src="/js/paypal/jssdk-v5/webhook-display.js"></script>

<%- include('../../partials/footer') %>
```

---

### Task 5: Create display static JS

**Files:**
- Create: `apps/demo-hub/src/public/js/paypal/jssdk-v5/webhook-display.js`

**Interfaces:**
- Consumes: DOM elements from EJS view
- Produces: Interactive detail modal with JSON formatting

- [ ] **Step 1: Create static JS file**

```javascript
// apps/demo-hub/src/public/js/paypal/jssdk-v5/webhook-display.js
(function () {
  "use strict";

  const modal = document.getElementById("detailModal");
  const closeBtn = document.getElementById("closeModal");
  const viewButtons = document.querySelectorAll(".btn-view");
  const tabButtons = document.querySelectorAll(".tab-btn");
  const tabPanels = document.querySelectorAll(".tab-panel");

  let currentWebhook = null;

  function formatJSON(obj) {
    return JSON.stringify(obj, null, 2);
  }

  function openModal(webhook) {
    currentWebhook = webhook;
    document.getElementById("tab-headers").querySelector("code").textContent = formatJSON(webhook.headers);
    document.getElementById("tab-body").querySelector("code").textContent = formatJSON(webhook.body);
    document.getElementById("tab-verification").querySelector("code").textContent = formatJSON(webhook.verification);
    modal.classList.add("active");
    document.body.style.overflow = "hidden";
    // Reset to headers tab
    switchTab("headers");
  }

  function closeModalFn() {
    modal.classList.remove("active");
    document.body.style.overflow = "";
    currentWebhook = null;
  }

  function switchTab(tabName) {
    tabButtons.forEach((btn) => btn.classList.toggle("active", btn.dataset.tab === tabName));
    tabPanels.forEach((panel) => panel.classList.toggle("active", panel.id === "tab-" + tabName));
  }

  viewButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const index = parseInt(btn.dataset.index, 10);
      const rows = document.querySelectorAll(".webhook-row");
      // We need to get webhook data from the row - store in data attribute or use global
      // For simplicity, fetch from a global variable set by EJS
      if (window.WEBHOOKS_DATA && window.WEBHOOKS_DATA[index]) {
        openModal(window.WEBHOOKS_DATA[index]);
      }
    });
  });

  closeBtn.addEventListener("click", closeModalFn);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeModalFn();
  });

  tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && modal.classList.contains("active")) {
      closeModalFn();
    }
  });

  // Expose webhooks data to global for modal access
  // This will be set by inline script in EJS
})();
```

- [ ] **Step 2: Update EJS to inject webhooks data into global**

```html
<!-- Add in webhook-display.ejs before the closing script tag -->
<script>
  window.WEBHOOKS_DATA = <%- JSON.stringify(webhooks) %>;
</script>
```

---

### Task 6: Add CSS styles for display page

**Files:**
- Modify: `apps/demo-hub/src/public/css/style.css` (append webhook display styles)

**Interfaces:**
- Produces: Styles for table, badges, modal, tabs, code blocks

- [ ] **Step 1: Append CSS to style.css**

```css
/* Webhook Display Styles */
.webhook-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.875rem;
}
.webhook-table th,
.webhook-table td {
  padding: 0.75rem 1rem;
  text-align: left;
  border-bottom: 1px solid var(--color-border);
}
.webhook-table th {
  background: var(--color-surface);
  font-weight: 600;
  color: var(--color-text-secondary);
}
.webhook-table tr:hover {
  background: var(--color-surface-hover);
}
.webhook-table code {
  font-size: 0.8rem;
  background: var(--color-code-bg);
  padding: 0.125rem 0.375rem;
  border-radius: 3px;
}
.badge {
  display: inline-block;
  padding: 0.25rem 0.625rem;
  border-radius: 9999px;
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
}
.badge.success {
  background: var(--color-success-bg);
  color: var(--color-success);
}
.badge.failure {
  background: var(--color-error-bg);
  color: var(--color-error);
}
.btn-view {
  padding: 0.375rem 0.75rem;
  font-size: 0.8rem;
  background: var(--color-primary);
  color: white;
  border: none;
  border-radius: 4px;
  cursor: pointer;
}
.btn-view:hover {
  opacity: 0.9;
}
.empty-state {
  padding: 3rem;
  text-align: center;
  color: var(--color-text-secondary);
}
.empty-state code {
  background: var(--color-code-bg);
  padding: 0.25rem 0.5rem;
  border-radius: 4px;
}

/* Modal */
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  display: none;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  padding: 1rem;
}
.modal-overlay.active {
  display: flex;
}
.modal {
  background: var(--color-surface);
  border-radius: 8px;
  width: 90%;
  max-width: 900px;
  max-height: 85vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1rem 1.5rem;
  border-bottom: 1px solid var(--color-border);
}
.modal-header h2 {
  margin: 0;
  font-size: 1.125rem;
}
.modal-close {
  background: none;
  border: none;
  font-size: 1.5rem;
  cursor: pointer;
  color: var(--color-text-secondary);
  line-height: 1;
}
.modal-body {
  flex: 1;
  overflow: auto;
  padding: 1.5rem;
}
.detail-tabs {
  display: flex;
  gap: 0.5rem;
  margin-bottom: 1rem;
  border-bottom: 1px solid var(--color-border);
  padding-bottom: 0.5rem;
}
.tab-btn {
  background: none;
  border: none;
  padding: 0.5rem 1rem;
  border-radius: 4px 4px 0 0;
  cursor: pointer;
  color: var(--color-text-secondary);
  font-weight: 500;
}
.tab-btn.active {
  color: var(--color-primary);
  background: var(--color-surface-hover);
}
.tab-content {
  position: relative;
}
.tab-panel {
  display: none;
  margin: 0;
  max-height: 60vh;
  overflow: auto;
}
.tab-panel.active {
  display: block;
}
.tab-panel code {
  font-size: 0.75rem;
  line-height: 1.6;
  background: var(--color-code-bg);
  padding: 1rem;
  border-radius: 4px;
  display: block;
  white-space: pre-wrap;
  word-break: break-word;
}
```

---

### Task 7: Insert products into Supabase

**Files:**
- SQL to run in Supabase SQL Editor

**Interfaces:**
- Produces: Two rows in `demohub.products` table

- [ ] **Step 1: Run SQL in Supabase**

```sql
-- Webhook Listener (hidden from homepage)
INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES ('paypal', 'jssdk-v5', 'webhook-listener', 'Webhook Listener', 'Receive and verify PayPal webhooks via postback', false, 900)
ON CONFLICT (provider, sdk_version, product_key) DO UPDATE SET
  display_name = EXCLUDED.display_name,
  description = EXCLUDED.description,
  enabled = EXCLUDED.enabled,
  sort_order = EXCLUDED.sort_order;

-- Webhook Display (visible on homepage)
INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES ('paypal', 'jssdk-v5', 'webhook-display', 'Webhook Display', 'View received webhooks with headers, body, and verification results', true, 901)
ON CONFLICT (provider, sdk_version, product_key) DO UPDATE SET
  display_name = EXCLUDED.display_name,
  description = EXCLUDED.description,
  enabled = EXCLUDED.enabled,
  sort_order = EXCLUDED.sort_order;
```

---

### Task 8: Add WEBHOOK_ID to .env.example

**Files:**
- Modify: `apps/demo-hub/.env.example`

**Interfaces:**
- Produces: Documentation for required env var

- [ ] **Step 1: Add to .env.example**

```bash
echo "WEBHOOK_ID=<from PayPal App Settings when subscribing listener URL>" >> apps/demo-hub/.env.example
```

---

### Task 9: Test locally

**Files:** (none new)

**Interfaces:** Verifies all components work together

- [ ] **Step 1: Restart demo-hub**

```bash
cd apps/demo-hub && npm run dev
```

- [ ] **Step 2: Verify display page loads**

```bash
curl -s http://localhost:3000/paypal/jssdk-v5/webhook-display | grep -c "Webhook Display"
```

- [ ] **Step 3: Test listener endpoint accepts POST**

```bash
curl -X POST http://localhost:3000/paypal/jssdk-v5/webhook-listener \
  -H "Content-Type: application/json" \
  -H "paypal-transmission-id: test-123" \
  -H "paypal-transmission-time: 2026-11-04T00:00:00Z" \
  -H "paypal-cert-url: https://api.sandbox.paypal.com/v1/notifications/certs/CERT-test" \
  -H "paypal-auth-algo: SHA256withRSA" \
  -H "paypal-transmission-sig: test" \
  -d '{"id":"WH-test","event_type":"PAYMENT.CAPTURE.COMPLETED","resource":{}}'
```

Expected: Returns 200 OK, creates entry in `data/webhooks/webhooks.jsonl`

- [ ] **Step 4: Verify entry written to file**

```bash
cat apps/demo-hub/data/webhooks/webhooks.jsonl
```

- [ ] **Step 5: Refresh display page, verify entry appears**

```bash
curl -s http://localhost:3000/paypal/jssdk-v5/webhook-display | grep -c "WH-test"
```

---

### Task 10: Configure in PayPal Developer Center

**Files:** (external configuration)

**Interfaces:**
- Listener URL: `https://pp.cwen5.com/paypal/jssdk-v5/webhook-listener`
- WEBHOOK_ID from PayPal → add to `.env`

- [ ] **Step 1: Add webhook in PayPal Developer Dashboard**
- Go to App Settings → Webhooks → Add Webhook
- URL: `https://pp.cwen5.com/paypal/jssdk-v5/webhook-listener`
- Select event types (or `*` for all)
- Save → copy Webhook ID

- [ ] **Step 2: Add WEBHOOK_ID to .env**

```bash
echo "WEBHOOK_ID=<copied-from-paypal>" >> apps/demo-hub/.env
```

- [ ] **Step 3: Restart demo-hub to pick up new env var**

```bash
cd apps/demo-hub && npm run dev
```

- [ ] **Step 4: Test with PayPal simulator or sandbox event**

---

## FE Design Document

Save to: `apps/demo-hub/docs/design/paypal/2026-11-04-design-fe-webhook-display.md`

```markdown
# Webhook Display - Frontend Design

**Date**: 2026-11-04
**Feature**: PayPal Webhook Display Page

## Layout

- **Page Title**: "Webhook Display" (from Supabase display_name)
- **Subtitle**: "Received PayPal webhooks with verification results"
- **Main Content**: Responsive table with columns:
  1. Received Time (localized datetime)
  2. Event Type (monospace, e.g., PAYMENT.CAPTURE.COMPLETED)
  3. Verification (badge: SUCCESS green / FAILURE red)
  4. Webhook ID (monospace)
  5. Actions (View button)

## Empty State

- Centered message: "No webhooks received yet."
- Instruction: Configure listener URL in PayPal Developer Dashboard
- Shows the listener URL in monospace

## Detail Modal

- **Trigger**: Click "View" button on any row
- **Overlay**: Semi-transparent backdrop, click to close
- **Modal**: 90% width, max 900px, max-height 85vh, scrollable
- **Tabs**: Headers | Body | Verification
- **Content**: Formatted JSON in monospace, syntax-highlighted via CSS (pre/code)
- **Keyboard**: Escape to close, click backdrop to close

## Visual Design (per DESIGN.md tokens)

- Table: var(--color-surface) header, var(--color-border) dividers
- Badges: var(--color-success-bg)/var(--color-success), var(--color-error-bg)/var(--color-error)
- Modal: var(--color-surface) background, var(--color-border) divider
- Code: var(--color-code-bg) background, var(--color-text) text
- Buttons: var(--color-primary) background, white text

## Responsive

- Table: horizontal scroll on mobile (< 640px)
- Modal: full-width on mobile, 900px max on desktop
- Tabs: scroll horizontally if needed
```

---

## BE Design Document

Save to: `apps/demo-hub/docs/design/paypal/2026-11-04-design-be-webhook-listener.md`

```markdown
# Webhook Listener - Backend Design

**Date**: 2026-11-04
**Feature**: PayPal Webhook Listener Endpoint

## Endpoint

- **Path**: `/paypal/jssdk-v5/webhook-listener`
- **Method**: POST only
- **Content-Type**: application/json (raw body required)
- **Response**: 200 OK always (PayPal requirement)

## Request Processing

1. Receive raw body via `express.raw({type: 'application/json'})`
2. Extract all headers, filter for `paypal-*` prefixed headers
3. Parse JSON body (graceful fallback on parse error)
4. Extract webhook ID and event_type from body

## Verification (Postback)

- **Endpoint**: `https://api.sandbox.paypal.com/v1/notifications/verify-webhook-signature`
- **Method**: POST
- **Auth**: Bearer token from `getCNToken()` (CN account, 8h cache)
- **Payload** (exact fields per PayPal docs):
  ```json
  {
    "transmission_id": "paypal-transmission-id header",
    "transmission_time": "paypal-transmission-time header",
    "cert_url": "paypal-cert-url header",
    "auth_algo": "paypal-auth-algo header",
    "transmission_sig": "paypal-transmission-sig header",
    "webhook_id": "WEBHOOK_ID from .env",
    "webhook_event": "parsed request body (exact raw JSON)"
  }
  ```
- **Critical**: Send `webhook_event` as parsed object, NOT re-stringified (per docs: "essential that webhook_event data be posted back exactly as received")

## Response Handling

- Success: `response.ok && result.verification_status === "SUCCESS"` → status "SUCCESS"
- Failure: Any other → status "FAILURE" with error details
- Network/timeout error → status "FAILURE" with error message

## Storage

- **Format**: JSON Lines (append-only)
- **File**: `apps/demo-hub/data/webhooks/webhooks.jsonl`
- **Entry structure**:
  ```json
  {
    "id": "WH-xxx",
    "received_at": "2026-11-04T...",
    "event_type": "PAYMENT.CAPTURE.COMPLETED",
    "headers": { "paypal-transmission-id": "...", ... },
    "body": { ...full webhook event... },
    "verification": { "status": "SUCCESS|FAILURE", "response": {...} }
  }
  ```

## Error Handling

- All errors caught, logged, but **always return 200** to PayPal
- File write failure → log error, continue
- Verification failure → record FAILURE, continue
- Missing WEBHOOK_ID → record FAILURE with error, continue
- Invalid JSON body → record parse error in body, continue

## Dependencies

- `config/paypal.js` → `getCNToken()`
- `node-fetch` (already in package.json)
- `fs.promises`, `path` (Node built-ins)

## Environment

- `WEBHOOK_ID` (required, from PayPal App Settings)
```

---

## Summary

| Task | Component | Files Created |
|------|-----------|---------------|
| 1 | Data directory | `data/webhooks/`, `.gitignore` |
| 2 | Listener route | `routes/paypal/jssdk-v5/webhook-listener.js`, `app.js` |
| 3 | Display route | `routes/paypal/jssdk-v5/webhook-display.js`, `app.js` |
| 4 | Display view | `views/paypal/jssdk-v5/webhook-display.ejs` |
| 5 | Display JS | `public/js/paypal/jssdk-v5/webhook-display.js` |
| 6 | CSS | `public/css/style.css` (append) |
| 7 | Supabase SQL | (run in Supabase) |
| 8 | Env example | `.env.example` |
| 9 | Local testing | (verify all works) |
| 10 | PayPal config | (external) |
| - | FE Design | `docs/design/paypal/2026-11-04-design-fe-webhook-display.md` |
| - | BE Design | `docs/design/paypal/2026-11-04-design-be-webhook-listener.md` |

**Plan complete and saved.** Two execution options:

1. **Subagent-Driven (recommended)** - I dispatch a fresh subagent per task, review between tasks
2. **Inline Execution** - Execute tasks in this session using executing-plans

Which approach?