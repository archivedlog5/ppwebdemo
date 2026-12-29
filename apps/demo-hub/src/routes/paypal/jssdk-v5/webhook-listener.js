const express = require("express");
const router = express.Router();
const fs = require("fs").promises;
const path = require("path");
const fetch = require("node-fetch");
const { getCNToken } = require("../../../config/paypal");

const WEBHOOK_ID = process.env.WEBHOOK_ID;
// Support both local (/Users/.../ppwebdemo/ppwebdemo/apps/demo-hub) and server (/opt/node/ppwebdemo/apps/demo-hub)
const PROJECT_ROOT = process.env.PROJECT_ROOT || path.resolve(__dirname, "../../../../../..");
const DATA_DIR = path.join(PROJECT_ROOT, "apps/demo-hub/data/webhooks");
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

router.post("/webhook-listener", async (req, res) => {
  const receivedAt = new Date().toISOString();
  const rawBody = req.body.toString("utf-8");
  const headers = req.headers;

  console.log(`[webhook-listener] ${receivedAt} — Received webhook`);
  console.log(`[webhook-listener] Headers:`, Object.fromEntries(
    Object.entries(headers).filter(([k]) => k.startsWith("paypal-"))
  ));

  let parsedBody;
  try {
    parsedBody = JSON.parse(rawBody);
  } catch (e) {
    parsedBody = { parseError: "Invalid JSON", raw: rawBody };
  }

  const webhookId = parsedBody?.id || "unknown";
  const eventType = parsedBody?.event_type || "unknown";

  console.log(`[webhook-listener] Webhook ID: ${webhookId}, Event: ${eventType}`);

  const verification = await verifyWithPayPal(headers, rawBody);

  console.log(`[webhook-listener] Verification: ${verification.status}`, verification.response || verification.error);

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
    console.log(`[webhook-listener] Written to ${DATA_FILE}`);
  } catch (e) {
    console.error("[webhook-listener] Failed to write webhook:", e.message);
  }

  // Connected Path：商户完成接入 → 刷新本地商户状态（connected-v5）
  if (eventType === "MERCHANT.ONBOARDING.COMPLETED") {
    try {
      const { handleOnboardingCompleted } = require("../connected-v5/onboarding");
      await handleOnboardingCompleted(parsedBody);
    } catch (e) {
      console.error("[webhook-listener] connected-v5 onboarding update failed:", e.message);
    }
  }

  res.sendStatus(200);
});

module.exports = router;