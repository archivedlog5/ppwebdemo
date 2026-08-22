const { Router } = require("express");
const { getGateway } = require("./_config");
const { getProduct, getProviderProducts } = require("../../../config/products");
const C = require("../../../config/bt-constants");

const PROVIDER = "braintree";
const SDK_VERSION = "server-sdk";
const PRODUCT_KEY = "hosted-fields-vault-without-purchase";

function pickMerchantAccountId(currency) {
  return currency === "EUR"
    ? process.env.BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
    : process.env.BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID;
}

function fallbackCustomerId() {
  return "demo-cust-" + Date.now();
}

const router = Router();

router.get(`/${PRODUCT_KEY}`, async (req, res) => {
  try {
    const currency = req.query.currency || "USD";
    const mid = pickMerchantAccountId(currency);
    const gateway = getGateway();
    // clientToken 不带 customerId（全新录入界面，无 saved payment methods 显示）
    const { clientToken } = await gateway.clientToken.generate(
      mid ? { merchantAccountId: mid } : {},
    );
    const product = getProduct(PROVIDER, SDK_VERSION, PRODUCT_KEY);
    res.render("braintree/server-sdk/hosted-fields-vault-without-purchase", {
      title: product?.displayName ?? PRODUCT_KEY,
      provider: PROVIDER,
      sdkVersion: SDK_VERSION,
      currentProductKey: PRODUCT_KEY,
      currentSdkVersion: SDK_VERSION,
      sidebarProducts: getProviderProducts(PROVIDER),
      showSidebar: true,
      clientToken,
      currency,
    });
  } catch (err) {
    console.error(`[braintree/${PRODUCT_KEY}] GET error:`, err.message);
    res.status(500).send("Failed to load demo: " + err.message);
  }
});

router.post(`/api/${PRODUCT_KEY}/vault`, async (req, res) => {
  try {
    const { nonce, deviceData, currency, customerId: rawCustomerId } = req.body;

    if (!nonce) return res.status(400).json({ error: "nonce required" });

    const gateway = getGateway();
    const mid = pickMerchantAccountId(currency || "USD");
    const customerId = rawCustomerId || fallbackCustomerId();

    // find-first：已存在客户直接挂支付方式，不存在则先建资料（不带 nonce）
    let customerExists = false;
    try {
      await gateway.customer.find(customerId);
      customerExists = true;
    } catch (e) {
      customerExists = false;
    }

    if (!customerExists) {
      const cr = await gateway.customer.create({
        id: customerId,
        firstName: C.BILLING_FIRST_NAME,
        lastName: C.BILLING_LAST_NAME,
        email: C.BILLING_EMAIL,
        internationalPhone: {
          countryCode: C.COUNTRY_DIAL_MAP[C.BILLING_COUNTRY_CODE] || "1",
          nationalNumber: C.BILLING_PHONE,
        },
      });
      if (!cr.success) return res.status(400).json({ error: cr.message });
    }

    const pmParams = {
      customerId,
      paymentMethodNonce: nonce,
      deviceData,
      options: {
        verifyCard: true,
        verificationMerchantAccountId: mid,
        makeDefault: true,
      },
      billingAddress: {
        firstName: C.BILLING_FIRST_NAME,
        lastName: C.BILLING_LAST_NAME,
        streetAddress: C.BILLING_STREET_ADDRESS,
        extendedAddress: C.BILLING_EXTENDED_ADDRESS,
        locality: C.BILLING_LOCALITY,
        region: C.BILLING_REGION,
        postalCode: C.BILLING_POSTAL_CODE,
        countryCodeAlpha2: C.BILLING_COUNTRY_CODE,
      },
    };

    console.log(
      `[${PRODUCT_KEY}] paymentMethod.create params:`,
      JSON.stringify(pmParams, null, 2),
    );

    const result = await gateway.paymentMethod.create(pmParams);

    console.log(
      `[${PRODUCT_KEY}] paymentMethod.create result.success:`,
      result.success,
    );

    if (!result.success) {
      return res.status(400).json({
        error: result.message,
        verification:
          result.verification ||
          (result.paymentMethod && result.paymentMethod.verification),
      });
    }

    const pm = result.paymentMethod;
    res.json({
      token: pm.token,
      customerId,
      cardType: pm.cardType,
      last4: pm.last4,
      verification: pm.verification,
      paymentMethod: pm,
    });
  } catch (err) {
    console.error(`[braintree/${PRODUCT_KEY}] vault error:`, err.message);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
