const { Router } = require("express");
const { getGateway } = require("./_config");
const { getProduct, getProviderProducts } = require("../../../config/products");
const C = require("../../../config/bt-constants");

const PROVIDER = "braintree";
const SDK_VERSION = "server-sdk";
const PRODUCT_KEY = "websdk-jsv5-paypal-vault-without-purchase";

const router = Router();

// GET /{key} → 纯默认 clientToken（无 merchantAccountId：vault 存储与交易 merchant account 无关）
router.get(`/${PRODUCT_KEY}`, async (req, res) => {
  try {
    const gateway = getGateway();
    const { clientToken } = await gateway.clientToken.generate({});
    const product = getProduct(PROVIDER, SDK_VERSION, PRODUCT_KEY);
    res.render("braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase", {
      title: product?.displayName ?? PRODUCT_KEY,
      provider: PROVIDER,
      sdkVersion: SDK_VERSION,
      currentProductKey: PRODUCT_KEY,
      currentSdkVersion: SDK_VERSION,
      sidebarProducts: getProviderProducts(PROVIDER),
      showSidebar: true,
      clientToken,
    });
  } catch (err) {
    console.error(`[braintree/${PRODUCT_KEY}] GET error:`, err.message);
    res.status(500).send("Failed to load demo: " + err.message);
  }
});

// POST /api/{key}/vault → find-first customer → paymentMethod.create（纯存储，无交易）
router.post(`/api/${PRODUCT_KEY}/vault`, async (req, res) => {
  try {
    const {
      nonce,
      customerId,
      paymentType,
      payerEmail,
      payerPhone,
      payerCountry,
    } = req.body;

    if (!nonce) return res.status(400).json({ error: "nonce required" });
    if (!customerId) return res.status(400).json({ error: "customerId required" });

    const gateway = getGateway();

    // find-first：已存在客户直接挂支付方式，不存在则先建资料（不带 nonce）
    let customerExists = false;
    try {
      await gateway.customer.find(customerId);
      customerExists = true;
    } catch (e) {
      customerExists = false;
    }

    if (!customerExists) {
      const customerParams = {
        id: customerId,
        firstName: C.BILLING_FIRST_NAME,
        lastName: C.BILLING_LAST_NAME,
        email: C.BILLING_EMAIL,
        internationalPhone: {
          countryCode: C.COUNTRY_DIAL_MAP[C.BILLING_COUNTRY_CODE] || "1",
          nationalNumber: C.BILLING_PHONE,
        },
      };

      // PayPal 买家联系方式覆盖（BT-6，仅新建客户时应用）—— 弹窗里买家真实信息覆盖默认常量
      if (paymentType === "PayPalAccount") {
        if (payerEmail) customerParams.email = payerEmail;
        // PayPal 返回的电话带格式（如 "408-904-7016"），Braintree 要求 nationalNumber 为 4-12 位纯数字（错误码 91626）
        const payerPhoneDigits = payerPhone
          ? String(payerPhone).replace(/\D/g, "")
          : "";
        if (payerPhoneDigits) {
          const dialCode = C.COUNTRY_DIAL_MAP[payerCountry] || "1";
          customerParams.internationalPhone = {
            countryCode: dialCode,
            nationalNumber: payerPhoneDigits,
          };
        }
      }

      const cr = await gateway.customer.create(customerParams);
      if (!cr.success) return res.status(400).json({ error: cr.message });
    }

    // PayPal 支付方式专属：无 verifyCard / 无 3DS / 无 billingAddress / 无 deviceData
    // （PayPalAccount 不进 CARD_BACKED_TYPES；本 demo 纯存储不发交易，官方不要求 device data）
    const pmParams = {
      customerId,
      paymentMethodNonce: nonce,
      options: { makeDefault: true }, // 同一 customer 多账号时最新为默认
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
      return res.status(400).json({ error: result.message });
    }

    const pm = result.paymentMethod;
    res.json({
      token: pm.token,
      customerId,
      paymentType,
      paymentMethod: pm,
    });
  } catch (err) {
    console.error(`[braintree/${PRODUCT_KEY}] vault error:`, err.message);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
