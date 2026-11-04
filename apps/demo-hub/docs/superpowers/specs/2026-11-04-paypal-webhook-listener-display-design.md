# PayPal Webhook Listener & Display Design

**Date**: 2026-11-04
**Topic**: Webhook listener endpoint and display page for PayPal JSSDK v5

---

## Overview

Add two new demo products under `/paypal/jssdk-v5/`:
1. **Webhook Listener** (`/paypal/jssdk-v5/webhook-listener`) — POST endpoint that receives PayPal webhooks, verifies via postback to PayPal's verify-webhook-signature API, writes results to JSON Lines file
2. **Webhook Display** (`/paypal/jssdk-v5/webhook-display`) — GET page showing list of received webhooks with click-to-detail view (headers, body, verification result)

Listener is hidden from homepage (`enabled=false`); Display is visible (`enabled=true`).

---

## Architecture

### Data Flow

```
PayPal → POST https://pp.cwen5.com/paypal/jssdk-v5/webhook-listener
         │
         ├─ Read raw body (express.raw) + all headers
         ├─ Extract PayPal headers:
         │   paypal-transmission-id
         │   paypal-transmission-time
         │   paypal-cert-url
         │   paypal-transmission-sig
         │   paypal-auth-algo
         │   webhook-id (from .env WEBHOOK_ID)
         ├─ POST to PayPal verify-webhook-signature:
         │   POST https://api.sandbox.paypal.com/v1/notifications/verify-webhook-signature
         │   Headers: Authorization: Bearer <CN_TOKEN>, Content-Type: application/json
         │   Body: { transmission_id, transmission_time, cert_url, auth_algo, transmission_sig, webhook_id, webhook_event }
         ├─ Write JSON Lines entry to: apps/demo-hub/data/webhooks/webhooks.jsonl
         │   {
         │     "id": "WH-xxx",
         │     "received_at": "2026-11-04T...",
         │     "headers": { ...all paypal-* headers... },
         │     "body": { ...full webhook event... },
         │     "verification": { "status": "SUCCESS|FAILURE", "response": {...} }
         │   }
         └─ Respond 200 OK
```

### File Storage

- **Location**: `apps/demo-hub/data/webhooks/webhooks.jsonl`
- **Format**: JSON Lines (one JSON object per line, append-only)
- **Directory created on first write if not exists**

### Display Page

- **List view**: Table with columns — Received Time, Event Type, Verification Status, Webhook ID
- **Detail view**: Click row → shows full headers, body, verification response in formatted JSON
- **UI**: Designed with `ui-ux-pro-max` skill

---

## Database (Supabase `demohub.products`)

```sql
-- Webhook Listener (hidden from homepage)
INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES ('paypal', 'jssdk-v5', 'webhook-listener', 'Webhook Listener', 'Receive and verify PayPal webhooks via postback', false, 900);

-- Webhook Display (visible on homepage)
INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES ('paypal', 'jssdk-v5', 'webhook-display', 'Webhook Display', 'View received webhooks with headers, body, and verification results', true, 901);
```

---

## URLs for PayPal Developer Center

- **Listener URL**: `https://pp.cwen5.com/paypal/jssdk-v5/webhook-listener`
  - Configure in PayPal App Settings → Webhooks → Add Webhook
  - Subscribe to desired event types (or `*` for all)

---

## Environment Variables

`.env`:
```
WEBHOOK_ID=<from PayPal App Settings when subscribing listener URL>
```

---

## Implementation Components

### 1. Route: `/paypal/jssdk-v5/webhook-listener` (POST only)
- File: `apps/demo-hub/src/routes/paypal/jssdk-v5/webhook-listener.js`
- Uses `express.raw({type: 'application/json'})` to get raw body
- Calls `config/paypal.js` → `getCNToken()` for access token
- POSTs to PayPal verify-webhook-signature endpoint
- Appends to JSON Lines file
- Returns 200

### 2. Route: `/paypal/jssdk-v5/webhook-display` (GET)
- File: `apps/demo-hub/src/routes/paypal/jssdk-v5/webhook-display.js`
- Reads JSON Lines file, parses entries
- Renders list view EJS

### 3. View: `webhook-display.ejs`
- File: `apps/demo-hub/src/views/paypal/jssdk-v5/webhook-display.ejs`
- Table list + detail modal/page
- Includes `partials/header` and `partials/footer`

### 4. Static JS for display page
- File: `apps/demo-hub/src/public/js/paypal/jssdk-v5/webhook-display.js`
- Handles detail view toggle, JSON formatting

### 5. Register routes in `app.js`
- Add both routes under `v5` prefix

### 6. Run SQL to insert products

---

## Verification Method

**Postback only** (per webhook-integration.md):
- POST to `https://api.sandbox.paypal.com/v1/notifications/verify-webhook-signature`
- Uses CN account access token via `getCNToken()`
- Sends exact raw body as received (no re-serialization)
- Records verification status (SUCCESS/FAILURE) and full response

---

## Error Handling

- File write failure → log error, still return 200 to PayPal (per webhook requirements)
- Postback failure (network, 4xx, 5xx) → record FAILURE with error details, return 200
- Invalid JSON body → record parse error, return 200
- Missing WEBHOOK_ID env var → log warning, return 200

---

## Success Criteria

1. PayPal can POST to listener URL and receives 200 OK
2. Webhook data written to JSON Lines file with headers, body, verification result
3. Display page shows list of received webhooks
4. Click webhook → shows full headers, body, verification response
5. Products registered in Supabase, Display visible on homepage