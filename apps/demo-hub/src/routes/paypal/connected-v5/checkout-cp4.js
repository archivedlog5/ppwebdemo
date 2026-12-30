/**
 * Connected Path — Checkout CP4（PayPal-Auth-Assertion 请求头标识商户）
 * 挂载：/paypal/connected-v5
 *   GET  /checkout-cp4
 *   POST /api/checkout-cp4/create-order        body { merchantId, amount, currency, paymentMethod, ... }
 *   POST /api/checkout-cp4/capture-order       body { merchantId, orderId }
 *   GET  /api/checkout-cp4/order/:orderID?merchantId=
 *   POST /api/checkout-cp4/card-client-token   body { merchantId }（探针项，前端暂不使用）
 */
const { Router } = require("express");
const { getProduct, getProviderProducts } = require("../../../config/products");
const {
  cpRequest,
  getPartnerClientToken,
  buildConnectedOrderBody,
} = require("../../../config/paypal-cp");
const C = require("../../../config/constants");
const { TEST_DOMAINS } = require("../../../config/connected-applepay-domains");

const PROVIDER = "paypal";
const SDK = "connected-v5";
const KEY = "checkout-cp4";
const PAYMENT_METHODS = ["paypal", "paylater", "venmo", "bcdc", "acdc", "applepay", "googlepay"];

function resolveCurrency(v) {
  return C.SUPPORTED_CURRENCIES.includes(v) ? v : C.DEFAULT_CURRENCY;
}

function sandboxDemoData() {
  const b = C.SANDBOX_BILLING;
  const s = C.SANDBOX_SHIPPING;
  return {
    sandboxBilling: {
      addressLine1: b.address_line_1,
      addressLine2: b.address_line_2,
      adminArea1: b.admin_area_1,
      adminArea2: b.admin_area_2,
      postalCode: b.postal_code,
      countryCode: b.country_code,
    },
    sandboxShipping: {
      name: s.name.full_name,
      addressLine1: s.address.address_line_1,
      adminArea2: s.address.admin_area_2,
      adminArea1: s.address.admin_area_1,
      postalCode: s.address.postal_code,
      countryCode: s.address.country_code,
    },
    sandboxPhone: C.SANDBOX_PHONE,
    sandboxCardholderName: `${C.SANDBOX_BUYER.name.given_name} ${C.SANDBOX_BUYER.name.surname}`,
  };
}

const router = Router();

router.get("/checkout-cp4", (req, res) => {
  const product = getProduct(PROVIDER, SDK, KEY);
  const currency = resolveCurrency(req.query.currency);
  res.render("paypal/connected-v5/checkout-cp4", {
    title: product?.displayName ?? "Connected Path · CP4",
    provider: PROVIDER,
    sdkVersion: SDK,
    currentProductKey: KEY,
    currentSdkVersion: SDK,
    sidebarProducts: getProviderProducts(PROVIDER),
    showSidebar: true,
    partnerClientId: process.env.PAYPAL_CP_CLIENT_ID || "",
    bnCode: process.env.PAYPAL_CP_BN_CODE || "",
    defaultAmount: req.query.amount || C.DEFAULT_AMOUNT,
    currency,
    ...sandboxDemoData(),
  });
});

router.post("/api/checkout-cp4/create-order", async (req, res) => {
  try {
    const body0 = req.body || {};
    const merchantId = body0.merchantId;
    const paymentMethod = body0.paymentMethod;
    const amount = body0.amount || C.DEFAULT_AMOUNT;
    const currency = resolveCurrency(body0.currency);

    if (!merchantId) return res.status(400).json({ error: "merchantId required" });
    if (!PAYMENT_METHODS.includes(paymentMethod)) {
      return res.status(400).json({ error: "Invalid paymentMethod" });
    }
    const amountErr = C.validateAmount(amount, currency);
    if (amountErr) return res.status(400).json({ error: amountErr });

    const protocol = TEST_DOMAINS.includes(req.hostname) ? "https" : req.protocol;
    const returnUrl = `${protocol}://${req.get("host")}/paypal/connected-v5/checkout-cp4`;
    const body = buildConnectedOrderBody({
      amount,
      currency,
      paymentMethod,
      merchantId,
      mode: "cp4",
      returnUrl,
      cardholderName: body0.cardholderName,
      billingAddress: body0.billingAddress,
      scaMethod: body0.scaMethod,
      email: body0.email,
    });

    console.log(`[connected-v5/cp4] create-order merchant=${merchantId} method=${paymentMethod}`);
    const r = await cpRequest("/v2/checkout/orders", { method: "POST", merchantId, body });
    if (!r.ok) {
      return res.status(r.status).json({
        error: r.data.message || "Create order failed",
        details: r.data,
        debugId: r.debugId,
      });
    }
    res.json({ id: r.data.id, debugId: r.debugId });
  } catch (err) {
    console.error("[connected-v5/cp4] create-order error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

router.post("/api/checkout-cp4/capture-order", async (req, res) => {
  try {
    const { merchantId, orderId } = req.body || {};
    if (!merchantId) return res.status(400).json({ error: "merchantId required" });
    if (!orderId) return res.status(400).json({ error: "orderId required" });

    console.log(`[connected-v5/cp4] capture-order merchant=${merchantId} order=${orderId}`);
    const r = await cpRequest(`/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, {
      method: "POST",
      merchantId,
    });
    if (!r.ok) {
      return res.status(r.status).json({
        error: r.data.message || "Capture failed",
        details: r.data,
        debugId: r.debugId,
      });
    }
    res.json({ ...r.data, debugId: r.debugId });
  } catch (err) {
    console.error("[connected-v5/cp4] capture-order error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

router.get("/api/checkout-cp4/order/:orderID", async (req, res) => {
  try {
    const merchantId = req.query.merchantId;
    if (!merchantId) return res.status(400).json({ error: "merchantId required" });
    const r = await cpRequest(`/v2/checkout/orders/${encodeURIComponent(req.params.orderID)}`, {
      merchantId,
    });
    if (!r.ok) {
      return res.status(r.status).json({
        error: r.data.message || "Get order failed",
        details: r.data,
        debugId: r.debugId,
      });
    }
    res.json({ ...r.data, debugId: r.debugId });
  } catch (err) {
    console.error("[connected-v5/cp4] get-order error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

router.post("/api/checkout-cp4/card-client-token", async (req, res) => {
  try {
    const { merchantId } = req.body || {};
    if (!merchantId) return res.status(400).json({ error: "merchantId required" });
    const { clientToken, debugId } = await getPartnerClientToken({
      merchantId,
      domain: req.get("host"),
    });
    res.json({ clientToken, debugId });
  } catch (err) {
    console.error("[connected-v5/cp4] card-client-token error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
