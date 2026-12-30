/**
 * Connected Path — Checkout CP3（purchase_units[0].payee.merchant_id 标识商户）
 * 挂载：/paypal/connected-v5
 *   GET  /checkout-cp3
 *   POST /api/checkout-cp3/create-order        body { merchantId, amount, currency, paymentMethod, ... }
 *   POST /api/checkout-cp3/capture-order       body { merchantId, orderId }
 *   GET  /api/checkout-cp3/order/:orderID
 *   POST /api/checkout-cp3/card-client-token   body {}（探针项，前端暂不使用）
 *
 * 与 CP4 的差异只在后端：不带 PayPal-Auth-Assertion，商户标识写入请求体 payee.merchant_id。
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
const KEY = "checkout-cp3";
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

router.get("/checkout-cp3", (req, res) => {
  const product = getProduct(PROVIDER, SDK, KEY);
  const currency = resolveCurrency(req.query.currency);
  res.render("paypal/connected-v5/checkout-cp3", {
    title: product?.displayName ?? "Connected Path · CP3",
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

router.post("/api/checkout-cp3/create-order", async (req, res) => {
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
    const returnUrl = `${protocol}://${req.get("host")}/paypal/connected-v5/checkout-cp3`;
    const body = buildConnectedOrderBody({
      amount,
      currency,
      paymentMethod,
      merchantId,
      mode: "cp3",
      returnUrl,
      cardholderName: body0.cardholderName,
      billingAddress: body0.billingAddress,
      scaMethod: body0.scaMethod,
      email: body0.email,
    });

    console.log(`[connected-v5/cp3] create-order merchant=${merchantId} method=${paymentMethod}`);
    // CP3：不带 merchantId → cpRequest 不加 PayPal-Auth-Assertion
    const r = await cpRequest("/v2/checkout/orders", { method: "POST", body });
    if (!r.ok) {
      return res.status(r.status).json({
        error: r.data.message || "Create order failed",
        details: r.data,
        debugId: r.debugId,
      });
    }
    res.json({ id: r.data.id, debugId: r.debugId });
  } catch (err) {
    console.error("[connected-v5/cp3] create-order error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

router.post("/api/checkout-cp3/capture-order", async (req, res) => {
  try {
    const { orderId } = req.body || {};
    if (!orderId) return res.status(400).json({ error: "orderId required" });

    console.log(`[connected-v5/cp3] capture-order order=${orderId}`);
    const r = await cpRequest(`/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, {
      method: "POST",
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
    console.error("[connected-v5/cp3] capture-order error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

router.get("/api/checkout-cp3/order/:orderID", async (req, res) => {
  try {
    const r = await cpRequest(`/v2/checkout/orders/${encodeURIComponent(req.params.orderID)}`);
    if (!r.ok) {
      return res.status(r.status).json({
        error: r.data.message || "Get order failed",
        details: r.data,
        debugId: r.debugId,
      });
    }
    res.json({ ...r.data, debugId: r.debugId });
  } catch (err) {
    console.error("[connected-v5/cp3] get-order error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

router.post("/api/checkout-cp3/card-client-token", async (req, res) => {
  try {
    const { clientToken, debugId } = await getPartnerClientToken({
      domain: req.get("host"),
    });
    res.json({ clientToken, debugId });
  } catch (err) {
    console.error("[connected-v5/cp3] card-client-token error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
