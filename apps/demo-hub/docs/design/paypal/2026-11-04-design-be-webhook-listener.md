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