const { Router } = require("express");
const { getGateway } = require("./_config");
const { getProduct, getProviderProducts } = require("../../../config/products");
const C = require("../../../config/bt-constants");

const PROVIDER = "braintree";
const SDK_VERSION = "server-sdk";
const PRODUCT_KEY = "websdk-jsv5-paypal-vault-return-buyer";
const DEMO_CUSTOMER_ID = "demo-cust-00008";
const DEFAULT_AMOUNT = "10.00";

const router = Router();

// ── GET /{key} ────────────────────────────────────────────────────────────
// find-first 检查 customer + vaulted PayPal → 条件带 customerId 生成 clientToken
router.get(`/${PRODUCT_KEY}`, async (req, res) => {
  try {
    const gateway = getGateway();
    const currency = req.query.currency === "EUR" ? "EUR" : "USD";
    const mid =
      currency === "EUR"
        ? process.env.BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
        : process.env.BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID;

    // find-first：customer 不存在时 find 会抛异常（不是 success:false）
    let customer = null;
    try {
      customer = await gateway.customer.find(DEMO_CUSTOMER_ID);
    } catch (e) {
      console.log(`[${PRODUCT_KEY}] customer.find failed:`, e.message);
    }

    const paypalAccounts = (customer && customer.paypalAccounts) || [];
    const activePaypal = paypalAccounts.filter(function (pm) {
      return !pm.revokedAt && pm.billingAgreementId;
    });
    // 优先 default；否则取第一个 active 的 PayPalAccount
    const vaultedPaypal =
      activePaypal.find(function (pm) {
        return pm.default;
      }) ||
      activePaypal[0] ||
      null;
    const returningBuyer = !!(customer && vaultedPaypal);

    // 只有 returning buyer 才把 customerId 放进 clientToken；
    // 这是官方 Returning customer experience 的前置条件。
    const tokenOpts = mid ? { merchantAccountId: mid } : {};
    if (returningBuyer) tokenOpts.customerId = DEMO_CUSTOMER_ID;

    const { clientToken } = await gateway.clientToken.generate(tokenOpts);
    const product = getProduct(PROVIDER, SDK_VERSION, PRODUCT_KEY);

    console.log(
      `[${PRODUCT_KEY}] customerExists:`,
      !!customer,
      "returningBuyer:",
      returningBuyer,
      "activePayPal:",
      activePaypal.length,
    );
    console.log(
      `[${PRODUCT_KEY}] clientToken opts:`,
      JSON.stringify({
        merchantAccountId: tokenOpts.merchantAccountId,
        customerId: tokenOpts.customerId,
      }),
    );
    if (vaultedPaypal) {
      console.log(
        `[${PRODUCT_KEY}] vaultedPaypal:`,
        vaultedPaypal.email,
        vaultedPaypal.payerId,
      );
    }

    // GET amount 也做正数校验；非法值回落默认金额
    const amountQuery = parseFloat(req.query.amount);
    const defaultAmount =
      isFinite(amountQuery) && amountQuery > 0
        ? amountQuery.toFixed(2)
        : DEFAULT_AMOUNT;

    res.render("braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer", {
      title: product?.displayName ?? PRODUCT_KEY,
      provider: PROVIDER,
      sdkVersion: SDK_VERSION,
      currentProductKey: PRODUCT_KEY,
      currentSdkVersion: SDK_VERSION,
      sidebarProducts: getProviderProducts(PROVIDER),
      showSidebar: true,
      clientToken,
      defaultAmount,
      currency,
      customerId: DEMO_CUSTOMER_ID,
      customerExists: !!customer,
      returningBuyer,
      vaultedPaypalEmail: (vaultedPaypal && vaultedPaypal.email) || "",
      vaultedPayerId: (vaultedPaypal && vaultedPaypal.payerId) || "",
    });
  } catch (err) {
    console.error(`[braintree/${PRODUCT_KEY}] GET error:`, err.message);
    res.status(500).send("Failed to load demo: " + err.message);
  }
});

// ── POST /api/{key}/transaction ───────────────────────────────────────────
router.post(`/api/${PRODUCT_KEY}/transaction`, async (req, res) => {
  try {
    const { nonce, amount, ...extra } = req.body;
    if (!nonce) return res.status(400).json({ error: "nonce required" });

    // 真实扣款 demo：非法金额直接 400，不静默回落（避免与 PayPal 批准金额不一致）
    const parsedAmount = parseFloat(amount);
    if (!isFinite(parsedAmount) || parsedAmount <= 0) {
      return res.status(400).json({ error: "invalid amount" });
    }
    const amt = parsedAmount.toFixed(2);

    console.log(
      `[${PRODUCT_KEY}] POST input:`,
      JSON.stringify({
        paymentType: extra.paymentType,
        currency: extra.currency,
        amount: amt,
        payerPhoneProvided: !!extra.payerPhone,
      }),
    );

    const gateway = getGateway();
    const params = buildTransaction(nonce, amt, extra);

    console.log(
      `[${PRODUCT_KEY}] buildTransaction params:`,
      JSON.stringify(params, null, 2),
    );

    const result = await gateway.transaction.sale(params);
    if (!result.success) {
      console.log(
        `[${PRODUCT_KEY}] sale failed:`,
        result.success,
        result.message,
      );
      return res.status(400).json({ error: result.message });
    }

    const tx = result.transaction;
    console.log(
      `[${PRODUCT_KEY}] sale success:`,
      tx.id,
      tx.status,
      tx.paypal && tx.paypal.payerId,
      tx.paypal && tx.paypal.paymentStatus,
    );

    res.json({
      transactionId: tx.id,
      status: tx.status,
      paymentInstrumentType: tx.paymentInstrumentType,
      transaction: tx,
    });
  } catch (err) {
    console.error(`[braintree/${PRODUCT_KEY}] transaction error:`, err.message);
    res.status(500).json({ error: err.message });
  }
});

function buildTransaction(nonce, amount, extra) {
  const paymentType = extra.paymentType || "";
  const currency = extra.currency || "USD";

  const params = {
    amount: amount,
    paymentMethodNonce: nonce,
    merchantAccountId:
      currency === "EUR"
        ? process.env.BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
        : process.env.BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID,
    orderId: "DEMO-BT-VAULTRET-" + Date.now(),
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
    },
    taxAmount: C.TAX_AMOUNT,
    purchaseOrderNumber: C.PURCHASE_ORDER_NUMBER,
    lineItems: [
      {
        name: C.LINE_ITEM_NAME,
        kind: C.LINE_ITEM_KIND,
        quantity: C.LINE_ITEM_QUANTITY,
        unitAmount: amount,
        totalAmount: amount,
        description: C.LINE_ITEM_DESCRIPTION,
        productCode: C.LINE_ITEM_PRODUCT_CODE,
        commodityCode: C.LINE_ITEM_COMMODITY_CODE,
        unitOfMeasure: C.LINE_ITEM_UNIT_OF_MEASURE,
        url: C.LINE_ITEM_URL,
      },
    ],
    descriptor: {
      name: C.DESCRIPTOR_NAME,
      phone: C.DESCRIPTOR_PHONE,
      url: C.DESCRIPTOR_URL,
    },
    options: {
      submitForSettlement: true,
      // 不设 storeInVaultOnSuccess：账号已经在 Vault 中，回头买家付款不应重复入库
    },
  };

  // ── PayPalAccount 分支（BT-6）─────────────────────────────────────────
  if (paymentType === "PayPalAccount") {
    params.options.paypal = {
      description: C.PAYPAL_DESC,
      customField: C.PAYPAL_FIELD,
    };

    // PayPal phone 是带格式字符串（如 "408-904-7016"），必须剥非数字，否则报 91626
    const payerPhoneDigits = extra.payerPhone
      ? String(extra.payerPhone).replace(/\D/g, "")
      : "";
    if (payerPhoneDigits) {
      const dialCode = C.COUNTRY_DIAL_MAP[extra.payerCountry] || "1";
      params.shipping.internationalPhone = {
        countryCode: dialCode,
        nationalNumber: payerPhoneDigits,
      };
    }

    if (extra.payerEmail) {
      console.log(`[${PRODUCT_KEY}] payerEmail:`, extra.payerEmail);
    }
  }

  return params;
}

module.exports = router;
