const { Router } = require("express");
const { getGateway } = require("./_config");
const { getProduct, getProviderProducts } = require("../../../config/products");
const C = require("../../../config/bt-constants");

const PROVIDER = "braintree";
const SDK_VERSION = "server-sdk";
const PRODUCT_KEY = "dropin-vault-return-buyer";
const CUSTOMER_ID_PREFIX = "demo-cust-";
const DEFAULT_SUFFIX = "00001";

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
    const customerId = req.query.customerId || CUSTOMER_ID_PREFIX + DEFAULT_SUFFIX;
    const gateway = getGateway();

    // find-first：customerId 不存在时 clientToken.generate({customerId}) 会抛错导致整页 500，
    // 所以先查一次，不存在则降级为不带 customerId 的 token（Drop-in 走全新录入）
    let savedMethodsAvailable = false;
    try {
      await gateway.customer.find(customerId);
      savedMethodsAvailable = true;
    } catch (e) {
      savedMethodsAvailable = false;
    }
    console.log(
      `[${PRODUCT_KEY}] customer.find(${customerId}) → savedMethodsAvailable:`,
      savedMethodsAvailable,
    );

    const tokenOpts = mid ? { merchantAccountId: mid } : {};
    if (savedMethodsAvailable) tokenOpts.customerId = customerId;
    console.log(`[${PRODUCT_KEY}] clientToken.generate opts:`, tokenOpts);

    const { clientToken } = await gateway.clientToken.generate(tokenOpts);
    const product = getProduct(PROVIDER, SDK_VERSION, PRODUCT_KEY);

    res.render("braintree/server-sdk/dropin-vault-return-buyer", {
      title: product?.displayName ?? PRODUCT_KEY,
      provider: PROVIDER,
      sdkVersion: SDK_VERSION,
      currentProductKey: PRODUCT_KEY,
      currentSdkVersion: SDK_VERSION,
      sidebarProducts: getProviderProducts(PROVIDER),
      showSidebar: true,
      clientToken,
      currency,
      defaultAmount: req.query.amount || "10.00",
      customerId,
      customerIdSuffix: customerId.slice(CUSTOMER_ID_PREFIX.length),
      savedMethodsAvailable,
    });
  } catch (err) {
    console.error(`[braintree/${PRODUCT_KEY}] GET error:`, err.message);
    res.status(500).send("Failed to load demo: " + err.message);
  }
});

router.post(`/api/${PRODUCT_KEY}/transaction`, async (req, res) => {
  try {
    const { nonce, deviceData, paymentType, amount, currency, customerId, vaulted } = req.body;
    const { payerEmail, payerPhone, payerCountry, apBillingContact } = req.body;

    if (!nonce) return res.status(400).json({ error: "nonce required" });

    const amt = parseFloat(amount) > 0 ? parseFloat(amount).toFixed(2) : "10.00";
    const cur = currency || "USD";
    const custId = customerId || CUSTOMER_ID_PREFIX + DEFAULT_SUFFIX;

    const gateway = getGateway();

    // 与 dropin-vault-with-purchase 相同：已存在的 Customer 不能再传 customer:{id} 新建
    let customerExists = false;
    try {
      await gateway.customer.find(custId);
      customerExists = true;
    } catch (e) {
      customerExists = false;
    }

    const params = {
      amount: amt,
      paymentMethodNonce: nonce,
      deviceData: deviceData,
      merchantAccountId: pickMerchantAccountId(cur),
      orderId: "DEMO-BT-RETURN-" + Date.now(),
      billing: {
        firstName: C.BILLING_FIRST_NAME,
        lastName: C.BILLING_LAST_NAME,
        streetAddress: C.BILLING_STREET_ADDRESS,
        extendedAddress: C.BILLING_EXTENDED_ADDRESS,
        locality: C.BILLING_LOCALITY,
        region: C.BILLING_REGION,
        postalCode: C.BILLING_POSTAL_CODE,
        countryCodeAlpha2: C.BILLING_COUNTRY_CODE,
      },
      shipping: {
        firstName: C.SHIPPING_FIRST_NAME,
        lastName: C.SHIPPING_LAST_NAME,
        streetAddress: C.SHIPPING_STREET_ADDRESS,
        extendedAddress: C.SHIPPING_EXTENDED_ADDRESS,
        locality: C.SHIPPING_LOCALITY,
        region: C.SHIPPING_REGION,
        postalCode: C.SHIPPING_POSTAL_CODE,
        countryCodeAlpha2: C.SHIPPING_COUNTRY_CODE,
        shippingMethod: C.SHIPPING_METHOD,
        internationalPhone: {
          countryCode: C.COUNTRY_DIAL_MAP[C.SHIPPING_COUNTRY_CODE] || "1",
          nationalNumber: C.BILLING_PHONE,
        },
      },
      taxAmount: C.TAX_AMOUNT,
      purchaseOrderNumber: C.PURCHASE_ORDER_NUMBER,
      lineItems: [{
        name: C.LINE_ITEM_NAME,
        kind: C.LINE_ITEM_KIND,
        quantity: C.LINE_ITEM_QUANTITY,
        unitAmount: amt,
        totalAmount: amt,
        description: C.LINE_ITEM_DESCRIPTION,
        productCode: C.LINE_ITEM_PRODUCT_CODE,
        commodityCode: C.LINE_ITEM_COMMODITY_CODE,
        unitOfMeasure: C.LINE_ITEM_UNIT_OF_MEASURE,
        url: C.LINE_ITEM_URL,
      }],
      descriptor: {
        name: C.DESCRIPTOR_NAME,
        phone: C.DESCRIPTOR_PHONE,
        url: C.DESCRIPTOR_URL,
      },
      options: {
        submitForSettlement: true,
        storeInVaultOnSuccess: true, // 新增方式入库，供下次回访复用
      },
    };

    if (customerExists) {
      params.customerId = custId;
    } else {
      // 自举：客户不存在时新增方式下单 → 建客户 + vault，下次同一 customerId 即为回头买家
      params.customer = {
        id: custId,
        firstName: C.BILLING_FIRST_NAME,
        lastName: C.BILLING_LAST_NAME,
        email: C.BILLING_EMAIL,
        internationalPhone: {
          countryCode: C.COUNTRY_DIAL_MAP[C.BILLING_COUNTRY_CODE] || "1",
          nationalNumber: C.BILLING_PHONE,
        },
      };
    }

    if (paymentType === "PayPalAccount") {
      params.options.paypal = {
        description: C.PAYPAL_DESC,
        customField: C.PAYPAL_FIELD,
      };
      if (payerEmail && params.customer) params.customer.email = payerEmail;
      if (payerPhone) {
        const dialCode = C.COUNTRY_DIAL_MAP[payerCountry] || "1";
        const intlPhone = { countryCode: dialCode, nationalNumber: payerPhone };
        if (params.customer) params.customer.internationalPhone = intlPhone;
        params.shipping.internationalPhone = intlPhone;
      }
    }

    if (paymentType === "ApplePayCard" && apBillingContact) {
      const bc = apBillingContact;
      if (bc.givenName || bc.familyName) {
        if (params.customer) {
          params.customer.firstName = bc.givenName || C.BILLING_FIRST_NAME;
          params.customer.lastName = bc.familyName || C.BILLING_LAST_NAME;
        }
        params.billing.firstName = bc.givenName || C.BILLING_FIRST_NAME;
        params.billing.lastName = bc.familyName || C.BILLING_LAST_NAME;
      }
      if (bc.addressLines && bc.addressLines[0]) {
        params.billing.streetAddress = bc.addressLines[0];
        params.billing.extendedAddress = bc.addressLines[1] || "";
      }
      if (bc.locality) params.billing.locality = bc.locality;
      if (bc.administrativeArea) params.billing.region = bc.administrativeArea;
      if (bc.postalCode) params.billing.postalCode = bc.postalCode;
      if (bc.countryCode) params.billing.countryCodeAlpha2 = bc.countryCode;
      if (bc.emailAddress && params.customer) params.customer.email = bc.emailAddress;
      if (bc.phoneNumber) {
        const apDialCode = C.COUNTRY_DIAL_MAP[bc.countryCode] || "1";
        if (params.customer) {
          params.customer.internationalPhone = {
            countryCode: apDialCode,
            nationalNumber: bc.phoneNumber.replace(/\D/g, ""),
          };
        }
      }
    }

    if (paymentType === "VenmoAccount") {
      params.descriptor = { name: C.DESCRIPTOR_NAME };
    }

    console.log(
      `[${PRODUCT_KEY}] transaction.sale params (vaulted=${vaulted}):`,
      JSON.stringify(params, null, 2),
    );

    const result = await gateway.transaction.sale(params);

    console.log(
      `[${PRODUCT_KEY}] transaction.sale result.success:`,
      result.success,
      "status:",
      result.transaction && result.transaction.status,
    );

    if (!result.success) {
      return res.status(400).json({ error: result.message, transaction: result.transaction });
    }

    res.json({
      transactionId: result.transaction.id,
      status: result.transaction.status,
      paymentInstrumentType: result.transaction.paymentInstrumentType,
      transaction: result.transaction,
    });
  } catch (err) {
    console.error(`[braintree/${PRODUCT_KEY}] transaction error:`, err.message);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
