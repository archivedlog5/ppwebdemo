const { Router } = require("express");
const { getGateway } = require("./_config");
const { getProduct, getProviderProducts } = require("../../../config/products");
const C = require("../../../config/bt-constants");

const PROVIDER = "braintree";
const SDK_VERSION = "server-sdk";
const PRODUCT_KEY = "dropin-vault-without-purchase";
const CARD_BACKED_TYPES = ["CreditCard", "ApplePayCard", "AndroidPayCard"];

function pickMerchantAccountId(currency) {
  return currency === "EUR"
    ? process.env.BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
    : process.env.BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID;
}

const router = Router();

router.get(`/${PRODUCT_KEY}`, async (req, res) => {
  try {
    const currency = req.query.currency || "USD";
    const mid = pickMerchantAccountId(currency);
    const gateway = getGateway();
    // clientToken 不带 customerId（F5）：Drop-in 始终全新录入，不显示已存支付方式
    const { clientToken } = await gateway.clientToken.generate(
      mid ? { merchantAccountId: mid } : {},
    );
    const product = getProduct(PROVIDER, SDK_VERSION, PRODUCT_KEY);
    res.render("braintree/server-sdk/dropin-vault-without-purchase", {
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
    const {
      nonce,
      deviceData,
      paymentType,
      currency,
      customerId,
      payerEmail,
      payerPhone,
      payerCountry,
      apBillingContact,
    } = req.body;

    if (!nonce) return res.status(400).json({ error: "nonce required" });
    if (!customerId) return res.status(400).json({ error: "customerId required" });

    const gateway = getGateway();
    const mid = pickMerchantAccountId(currency || "USD");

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

      // PayPal 买家联系方式覆盖（BT-6，仅新建客户时应用）
      if (paymentType === "PayPalAccount") {
        if (payerEmail) customerParams.email = payerEmail;
        if (payerPhone) {
          const dialCode = C.COUNTRY_DIAL_MAP[payerCountry] || "1";
          customerParams.internationalPhone = {
            countryCode: dialCode,
            nationalNumber: payerPhone,
          };
        }
      }

      // Apple Pay billingContact 覆盖（BT-5，仅新建客户时应用）
      if (paymentType === "ApplePayCard" && apBillingContact) {
        const bc = apBillingContact;
        if (bc.givenName || bc.familyName) {
          customerParams.firstName = bc.givenName || C.BILLING_FIRST_NAME;
          customerParams.lastName = bc.familyName || C.BILLING_LAST_NAME;
        }
        if (bc.emailAddress) customerParams.email = bc.emailAddress;
        if (bc.phoneNumber) {
          const apDialCode = C.COUNTRY_DIAL_MAP[bc.countryCode] || "1";
          customerParams.internationalPhone = {
            countryCode: apDialCode,
            nationalNumber: bc.phoneNumber.replace(/\D/g, ""),
          };
        }
      }

      const cr = await gateway.customer.create(customerParams);
      if (!cr.success) return res.status(400).json({ error: cr.message });
    }

    // verifyCard 仅对卡类支付方式（CreditCard / ApplePayCard / AndroidPayCard）
    const verifyCard = CARD_BACKED_TYPES.indexOf(paymentType) !== -1;

    const billingAddress = {
      firstName: C.BILLING_FIRST_NAME,
      lastName: C.BILLING_LAST_NAME,
      streetAddress: C.BILLING_STREET_ADDRESS,
      extendedAddress: C.BILLING_EXTENDED_ADDRESS,
      locality: C.BILLING_LOCALITY,
      region: C.BILLING_REGION,
      postalCode: C.BILLING_POSTAL_CODE,
      countryCodeAlpha2: C.BILLING_COUNTRY_CODE,
    };

    // Apple Pay billingContact 覆盖 billingAddress（BT-5）
    if (paymentType === "ApplePayCard" && apBillingContact) {
      const bc = apBillingContact;
      if (bc.givenName || bc.familyName) {
        billingAddress.firstName = bc.givenName || C.BILLING_FIRST_NAME;
        billingAddress.lastName = bc.familyName || C.BILLING_LAST_NAME;
      }
      if (bc.addressLines && bc.addressLines[0]) {
        billingAddress.streetAddress = bc.addressLines[0];
        billingAddress.extendedAddress = bc.addressLines[1] || "";
      }
      if (bc.locality) billingAddress.locality = bc.locality;
      if (bc.administrativeArea) billingAddress.region = bc.administrativeArea;
      if (bc.postalCode) billingAddress.postalCode = bc.postalCode;
      if (bc.countryCode) billingAddress.countryCodeAlpha2 = bc.countryCode;
    }

    const pmParams = {
      customerId,
      paymentMethodNonce: nonce,
      deviceData,
      options: {
        verifyCard,
        verificationMerchantAccountId: mid,
        makeDefault: true,
      },
      billingAddress,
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
      paymentType,
      customerId,
      imageUrl: pm.imageUrl,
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
