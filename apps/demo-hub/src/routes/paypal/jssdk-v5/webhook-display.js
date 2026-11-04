const express = require("express");
const router = express.Router();
const fs = require("fs").promises;
const path = require("path");

// Support both local (/Users/.../ppwebdemo/ppwebdemo/apps/demo-hub) and server (/opt/node/ppwebdemo/apps/demo-hub)
const PROJECT_ROOT = process.env.PROJECT_ROOT || path.resolve(__dirname, "../../../../../..");
const DATA_FILE = path.join(PROJECT_ROOT, "apps/demo-hub/data/webhooks/webhooks.jsonl");

async function readWebhooks() {
  try {
    const content = await fs.readFile(DATA_FILE, "utf-8");
    const lines = content.trim().split("\n").filter((l) => l.trim());
    return lines.map((line) => JSON.parse(line)).reverse();
  } catch (e) {
    if (e.code === "ENOENT") return [];
    throw e;
  }
}

router.get("/webhook-display", async (req, res) => {
  const webhooks = await readWebhooks();
  res.render("paypal/jssdk-v5/webhook-display", {
    webhooks,
    pageTitle: "Webhook Display",
  });
});

module.exports = router;