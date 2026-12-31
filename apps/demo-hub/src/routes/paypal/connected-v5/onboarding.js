/**
 * Connected Path — Onboarding（商户接入）
 * 挂载：/paypal/connected-v5
 *   GET  /onboarding
 *   POST /api/onboarding/create-referral
 *   GET  /api/onboarding/referral-data?tracking_id=
 *   GET  /api/onboarding/status?tracking_id=
 *   GET  /api/onboarding/merchants
 * 另外导出 handleOnboardingCompleted(eventBody) 供 webhook-listener 调用。
 */
const { Router } = require("express");
const { getProduct, getProviderProducts } = require("../../../config/products");
const { cpRequest } = require("../../../config/paypal-cp");
const merchants = require("../../../config/connected-merchants");
const { merchantDomain } = require("../../../config/connected-applepay-domains");

const PROVIDER = "paypal";
const SDK = "connected-v5";
const KEY = "onboarding";
const REFERRAL_PRODUCTS = ["EXPRESS_CHECKOUT", "PAYMENT_METHODS", "ADVANCED_VAULTING", "PPCP"];

const router = Router();

function partnerId() {
  return process.env.PAYPAL_CP_PARTNER_ID || "";
}

/** Partner Referrals v2 请求体（固定字段 + 可选预填） */
function buildReferralBody(input, returnUrl) {
  const { tracking_id, email_address, country, business_name, products = ["EXPRESS_CHECKOUT"], delayedDisbursement } = input || {};
  const body = {
    tracking_id,
    partner_config_override: { return_url: returnUrl },
    operations: [
      {
        operation: "API_INTEGRATION",
        api_integration_preference: {
          rest_api_integration: {
            integration_method: "PAYPAL",
            integration_type: "THIRD_PARTY",
            third_party_details: {
              features: ["PAYMENT", "REFUND", "PARTNER_FEE", ...(delayedDisbursement === true ? ["DELAY_FUNDS_DISBURSEMENT"] : [])],
            },
          },
        },
      },
    ],
    products,
    legal_consents: [{ type: "SHARE_DATA_CONSENT", granted: true }],
  };
  if (email_address) body.email_address = email_address;
  if (business_name || country) {
    body.business_entity = {
      ...(business_name ? { business_name } : {}),
      ...(country ? { address: { country_code: country } } : {}),
    };
  }
  return body;
}

function extractReferralDetails(data) {
  const links = Array.isArray(data?.links) ? data.links : [];
  const actionUrl = links.find(link => link?.rel === "action_url")?.href || null;
  const selfUrl = links.find(link => link?.rel === "self")?.href || null;
  let referralToken = null;
  let partnerReferralId = null;
  try {
    const params = new URL(actionUrl).searchParams;
    const token = params.get("referralToken") || params.get("token");
    // PayPal's opaque token can contain an unescaped base64 '+'.
    referralToken = token ? token.replace(/ /g, "+") : null;
  } catch (_) {}
  try {
    const path = new URL(selfUrl).pathname;
    const prefix = "/v2/customer/partner-referrals/";
    if (path.startsWith(prefix)) partnerReferralId = decodeURIComponent(path.slice(prefix.length)) || null;
  } catch (_) {}
  return { action_url: actionUrl, referral_token: referralToken, partner_referral_id: partnerReferralId };
}

// Keep the saved referral identifiers server-side; the action URL is returned when created.
function merchantSummary(record) {
  const { referral_token, partner_referral_id, ...summary } = record;
  return summary;
}

/** merchant-integrations 查询响应里提取 merchant_id（兼容多种形状） */
function extractMerchantId(data) {
  if (!data) return null;
  if (Array.isArray(data)) {
    for (const item of data) {
      const id = extractMerchantId(item);
      if (id) return id;
    }
    return null;
  }
  if (typeof data === "object") {
    if (data.merchant_id) return data.merchant_id;
    if (data.merchant_integrations) return extractMerchantId(data.merchant_integrations);
    if (data.merchants) return extractMerchantId(data.merchants);
  }
  return null;
}

/** ready 当且仅当 payments_receivable 与 primary_email_confirmed 都为 true */
function deriveStatus({ payments_receivable, primary_email_confirmed } = {}) {
  return payments_receivable === true && primary_email_confirmed === true ? "ready" : "not_ready";
}

/**
 * 刷新一条商户记录：查 merchant-integrations（没有 merchant_id 时先按 tracking_id 查）
 * @returns {Promise<{ ok: boolean, status?: number, error?: string, record?: object, debugIds: Array, responses: object }>}
 */
async function refreshMerchant(record) {
  const debugIds = [];
  const responses = {};
  let merchantId = record.merchant_id || null;

  if (!merchantId && record.tracking_id) {
    const lookupPath = `/v1/customer/partners/${encodeURIComponent(partnerId())}/merchant-integrations?tracking_id=${encodeURIComponent(record.tracking_id)}`;
    const r = await cpRequest(lookupPath);
    debugIds.push(r.debugId);
    responses.integrations = r.data;
    if (!r.ok) {
      return {
        ok: false,
        status: r.status,
        error: r.data.message || "merchant-integrations lookup failed",
        debugIds,
        responses,
      };
    }
    merchantId = extractMerchantId(r.data);
    if (!merchantId) {
      // 商户还没回来授权 → 保持 pending
      return { ok: true, record, debugIds, responses };
    }
  }

  const detailPath = `/v1/customer/partners/${encodeURIComponent(partnerId())}/merchant-integrations/${encodeURIComponent(merchantId)}`;
  const d = await cpRequest(detailPath);
  debugIds.push(d.debugId);
  responses.detail = d.data;
  if (!d.ok) {
    return {
      ok: false,
      status: d.status,
      error: d.data.message || "merchant-integration detail failed",
      debugIds,
      responses,
    };
  }

  const patch = {
    merchant_id: merchantId,
    payments_receivable: d.data.payments_receivable === true,
    primary_email_confirmed: d.data.primary_email_confirmed === true,
    products: Array.isArray(d.data.products) ? d.data.products : [],
    capabilities: Array.isArray(d.data.capabilities) ? d.data.capabilities : [],
  };
  patch.status = deriveStatus(patch);
  const updated = await merchants.updateByTrackingId(record.tracking_id, patch);
  return { ok: true, record: updated || { ...record, ...patch }, debugIds, responses };
}

// ── 页面 ─────────────────────────────────────────────────────────────

router.get("/onboarding", (req, res) => {
  const product = getProduct(PROVIDER, SDK, KEY);
  res.render("paypal/connected-v5/onboarding", {
    title: product?.displayName ?? "Connected Path · Onboarding",
    provider: PROVIDER,
    sdkVersion: SDK,
    currentProductKey: KEY,
    currentSdkVersion: SDK,
    sidebarProducts: getProviderProducts(PROVIDER),
    showSidebar: true,
  });
});

/**
 * Return 页匹配逻辑：按 query 里的 tracking_id / merchantId 找本地记录（必要时创建 pending 记录）
 * - tracking_id：命中已有记录 → 若带 merchantId 且不同则更新 merchant_id；没有记录 → 创建 pending（带 merchant_id）
 * - 只有 merchantId：按 merchant_id 找已有记录
 * @returns {Promise<{ record: object|null, created: boolean, trackingId: string, merchantId: string }>}
 */
async function reconcileReturnMerchant(query) {
  const q = query || {};
  const trackingId = String(q.tracking_id || q.trackingId || "").trim();
  const merchantId = String(q.merchantIdInPayPal || q.merchantId || q.merchant_id || "").trim();
  let record = null;
  let created = false;

  if (trackingId) {
    record = await merchants.findByTrackingId(trackingId);
    if (!record) {
      record = await merchants.upsertByTrackingId({
        tracking_id: trackingId,
        merchant_id: merchantId || null,
        status: "pending",
      });
      created = true;
    } else if (merchantId && record.merchant_id !== merchantId) {
      record = await merchants.updateByTrackingId(trackingId, { merchant_id: merchantId });
    }
  } else if (merchantId) {
    record = await merchants.findByMerchantId(merchantId);
  }
  return { record, created, trackingId, merchantId };
}

// Return URL：PayPal 完成授权后把商户跳回这里（query 带 merchantIdInPayPal 等参数）
// 自动按 tracking_id / merchantId 匹配本地记录，并刷新 merchant-integrations 状态。
router.get("/onboarding/return", async (req, res) => {
  const query = req.query || {};
  const view = {
    pageTitle: "Connected Path · Onboarding Return",
    query,
    merchant: null,
    matched: false,
    created: false,
    refresh: null,
  };
  try {
    const r = await reconcileReturnMerchant(query);
    view.matched = !!r.record;
    view.created = r.created;
    if (r.record) {
      try {
        const result = await refreshMerchant(r.record);
        view.merchant = result.record || r.record;
        view.refresh = {
          ok: result.ok,
          error: result.ok ? "" : result.error || "refresh failed",
          debugIds: result.debugIds || [],
        };
      } catch (err) {
        view.merchant = r.record;
        view.refresh = { ok: false, error: err.message, debugIds: [] };
      }
    }
  } catch (err) {
    console.error("[connected-v5/onboarding] return handler error:", err.message);
    view.refresh = { ok: false, error: err.message, debugIds: [] };
  }
  res.render("paypal/connected-v5/onboarding-return", view);
});

// Fee Table base URI：HTML 说明页（demo 占位费率，非 PayPal 官方费率）
router.get("/fee-table", (req, res) => {
  res.render("paypal/connected-v5/fee-table", {
    pageTitle: "Connected Path · Fee Table",
    origin: `${req.protocol}://${req.get("host")}`,
  });
});

// ── API ──────────────────────────────────────────────────────────────

router.post("/api/onboarding/create-referral", async (req, res) => {
  try {
    const trackingId = (req.body.tracking_id || "").trim();
    if (!trackingId) return res.status(400).json({ error: "tracking_id required" });

    const { products } = req.body;
    if (products !== undefined && (!Array.isArray(products) || products.length === 0 ||
        products.some(product => !REFERRAL_PRODUCTS.includes(product)))) {
      return res.status(400).json({ error: "Select at least one supported product" });
    }

    // return_url 带上 tracking_id：商户授权后跳回 Return 页，页面按 tracking_id + merchantIdInPayPal 自动更新本地记录
    const returnUrl = `${req.protocol}://${req.get("host")}/paypal/connected-v5/onboarding/return?tracking_id=${encodeURIComponent(trackingId)}`;
    const body = buildReferralBody({ ...req.body, tracking_id: trackingId }, returnUrl);
    const r = await cpRequest("/v2/customer/partner-referrals", { method: "POST", body });

    if (!r.ok) {
      return res.status(r.status).json({
        error: r.data.message || "Create referral failed",
        details: r.data,
        debugId: r.debugId,
      });
    }

    const referral = extractReferralDetails(r.data);
    // Record the latest referral without downgrading an existing merchant.
    await merchants.upsertByTrackingId({
      tracking_id: trackingId,
      referral_token: referral.referral_token,
      partner_referral_id: referral.partner_referral_id,
    });

    res.json({
      tracking_id: trackingId,
      ...referral,
      debugId: r.debugId,
      response: r.data,
    });
  } catch (err) {
    console.error("[connected-v5/onboarding] create-referral error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

router.get("/api/onboarding/referral-data", async (req, res) => {
  try {
    const trackingId = typeof req.query.tracking_id === "string" ? req.query.tracking_id.trim() : "";
    if (!trackingId) return res.status(400).json({ error: "tracking_id required" });
    const merchant = await merchants.findByTrackingId(trackingId);
    if (!merchant) return res.status(404).json({ error: "merchant not found" });
    if (!merchant.partner_referral_id) return res.status(404).json({ error: "No saved partner_referral_id for this merchant" });

    const r = await cpRequest(`/v2/customer/partner-referrals/${encodeURIComponent(merchant.partner_referral_id)}`);
    const result = { tracking_id: trackingId, apiStatus: r.status, debugId: r.debugId, response: r.data };
    if (!r.ok) return res.status(r.status).json({ ...result, error: r.data?.message || "Get referral data failed" });
    res.status(r.status).json(result);
  } catch (err) {
    console.error("[connected-v5/onboarding] referral-data error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

router.get("/api/onboarding/status", async (req, res) => {
  try {
    const trackingId = (req.query.tracking_id || "").trim();
    if (!trackingId) return res.status(400).json({ error: "tracking_id required" });

    const record = await merchants.findByTrackingId(trackingId);
    if (!record) return res.status(404).json({ error: "merchant not found" });

    const result = await refreshMerchant(record);
    if (!result.ok) {
      return res.status(result.status || 502).json({
        error: result.error,
        debugIds: result.debugIds,
        response: result.responses,
      });
    }
    res.json({ merchant: merchantSummary(result.record), debugIds: result.debugIds, response: result.responses });
  } catch (err) {
    console.error("[connected-v5/onboarding] status error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

router.get("/api/onboarding/merchants", async (req, res) => {
  try {
    res.json({ merchants: (await merchants.list()).map(m => ({ ...merchantSummary(m), apple_pay_domain: merchantDomain(m) })) });
  } catch (err) {
    console.error("[connected-v5/onboarding] merchants error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

/**
 * Webhook 处理：MERCHANT.ONBOARDING.COMPLETED
 * 按 resource.tracking_id / resource.merchant_id 找本地记录并刷新状态。
 */
async function handleOnboardingCompleted(eventBody) {
  const resource = (eventBody && eventBody.resource) || {};
  let record = null;
  if (resource.tracking_id) record = await merchants.findByTrackingId(resource.tracking_id);
  if (!record && resource.merchant_id) record = await merchants.findByMerchantId(resource.merchant_id);
  if (!record) {
    console.log(
      "[connected-v5] onboarding webhook: no local merchant for",
      JSON.stringify({ tracking_id: resource.tracking_id, merchant_id: resource.merchant_id })
    );
    return null;
  }
  if (resource.merchant_id && !record.merchant_id) {
    record = await merchants.updateByTrackingId(record.tracking_id, {
      merchant_id: resource.merchant_id,
    });
  }
  const result = await refreshMerchant(record);
  console.log(
    "[connected-v5] onboarding webhook refreshed",
    record.tracking_id,
    "→",
    result.record && result.record.status
  );
  return result.record || null;
}

module.exports = router;
module.exports.buildReferralBody = buildReferralBody;
module.exports.extractReferralDetails = extractReferralDetails;
module.exports.extractMerchantId = extractMerchantId;
module.exports.deriveStatus = deriveStatus;
module.exports.handleOnboardingCompleted = handleOnboardingCompleted;
module.exports.reconcileReturnMerchant = reconcileReturnMerchant;
