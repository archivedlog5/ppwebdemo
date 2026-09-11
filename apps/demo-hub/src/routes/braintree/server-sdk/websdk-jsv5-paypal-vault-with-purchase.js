const { createBraintreeRoute } = require("./_factory");
const { getGateway } = require("./_config");
const C = require("../../../config/bt-constants");

module.exports = createBraintreeRoute({
  productKey: "websdk-jsv5-paypal-vault-with-purchase",
  view: "braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase",

  // BT-2 第一处：clientToken 与 transaction.sale 的 merchantAccountId 必须一致
  clientTokenOptions: function (req) {
    var currency = req.query.currency || "USD";
    var mid =
      currency === "EUR"
        ? process.env.BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
        : process.env.BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID;
    return mid ? { merchantAccountId: mid } : {};
  },

  // 与 websdk-jsv5-paypal-onetime 的差异只有 5 处（见 design-be §3.1）：
  //   1. async function（需要 await customer.find）
  //   2. options.storeInVaultOnSuccess: true
  //   3. customer 归属 find-first 分流
  //   4. orderId 前缀 DEMO-BT-VAULTPUR-
  //   5. 读取 extra.customerId
  buildTransaction: async function (nonce, amount, extra) {
    var paymentType = extra.paymentType || "";
    var currency = extra.currency || "USD";

    // find-first：debug-log 2026-07-24 —— 无条件用 customer:{id} 会报
    // "Customer ID has already been taken"
    var customerId = extra.customerId || "demo-cust-" + Date.now();
    var customerExists = false;
    try {
      await getGateway().customer.find(customerId);
      customerExists = true;
    } catch (e) {
      customerExists = false; // find 不存在的客户时抛异常，不是返回 success:false
    }

    var params = {
      amount: amount,
      paymentMethodNonce: nonce,
      deviceData: extra.deviceData,
      merchantAccountId:
        currency === "EUR"
          ? process.env.BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
          : process.env.BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID,
      orderId: "DEMO-BT-VAULTPUR-" + Date.now(),
      customer: {
        firstName: C.BILLING_FIRST_NAME,
        lastName: C.BILLING_LAST_NAME,
        email: C.BILLING_EMAIL,
        internationalPhone: {
          countryCode: C.COUNTRY_DIAL_MAP[C.BILLING_COUNTRY_CODE] || "1",
          nationalNumber: C.BILLING_PHONE,
        },
      },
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
      taxAmount: C.TAX_AMOUNT, // Level 2；与前端 amountBreakdown.taxTotal 对应
      purchaseOrderNumber: C.PURCHASE_ORDER_NUMBER, // Level 2
      lineItems: [
        {
          name: C.LINE_ITEM_NAME,
          kind: C.LINE_ITEM_KIND,
          quantity: C.LINE_ITEM_QUANTITY,
          unitAmount: amount, // 动态：与 transaction amount 一致
          totalAmount: amount, // quantity(1) × unitAmount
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
        // ★ Checkout with Vault 的服务端开关：交易成功即把支付方式存入 Vault
        storeInVaultOnSuccess: true,
      },
    };

    // ★ customer 归属分流
    if (customerExists) {
      params.customerId = customerId; // 老客户：只挂新支付方式
    } else {
      params.customer.id = customerId; // 新客户：建客户 + 挂支付方式
    }

    if (paymentType === "PayPalAccount") {
      params.options.paypal = {
        description: C.PAYPAL_DESC,
        customField: C.PAYPAL_FIELD,
      };
      // 买家联系方式回传（BT-6）：用 PayPal 弹窗里买家真实信息覆盖默认常量
      if (extra.payerEmail) {
        params.customer.email = extra.payerEmail;
      }
      // PayPal 的 phone 是带格式字符串（"408-904-7016"），必须剥非数字，否则报 91626
      var payerPhoneDigits = extra.payerPhone
        ? String(extra.payerPhone).replace(/\D/g, "")
        : "";
      if (payerPhoneDigits) {
        var dialCode = C.COUNTRY_DIAL_MAP[extra.payerCountry] || "1";
        var intlPhone = {
          countryCode: dialCode,
          nationalNumber: payerPhoneDigits,
        };
        params.customer.internationalPhone = intlPhone;
        params.shipping.internationalPhone = intlPhone;
      }
    }

    console.log(
      "[websdk-jsv5-paypal-vault-with-purchase] customer exists:",
      customerExists,
      "customerId:",
      customerId,
    );
    console.log(
      "[websdk-jsv5-paypal-vault-with-purchase] buildTransaction params:",
      JSON.stringify(params, null, 2),
    );
    return params;
  },
});
