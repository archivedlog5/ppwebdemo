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

## Data Source

- Reads `apps/demo-hub/data/webhooks/webhooks.jsonl` — the same file the listener appends to
- `PROJECT_ROOT` = `path.resolve(__dirname, "../../../../../..")` (**6 levels** up from `src/routes/paypal/jssdk-v5/`) → repo root
- Missing file → `ENOENT` is swallowed, page renders the empty state (no 500)

## Implementation Notes (2026-11-04)

- Implemented **server-side** in EJS; no static display JS. Only `/js/theme.js` and `/js/collapse.js` are loaded.
- Detail view uses native `<details>` + `<pre>` instead of the modal with tabs described above (simpler; the design above is superseded on this point).
- Verification badge: `hook.verification.status === 'SUCCESS'` → green, otherwise red.