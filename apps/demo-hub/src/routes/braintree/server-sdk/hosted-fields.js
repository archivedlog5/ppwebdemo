const { createBraintreeRoute } = require("./_factory");
const C = require("../../../config/bt-constants");

module.exports = createBraintreeRoute({
  productKey: "hosted-fields",
  view: "braintree/server-sdk/hosted-fields",

  // 规则 BT-2：clientToken 与 transaction.sale 的 merchantAccountId 必须一致
  clientTokenOptions: function (req) {
    var currency = req.query.currency || "USD";
    var mid =
      currency === "EUR"
        ? process.env.BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
        : process.env.BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID;
    return mid ? { merchantAccountId: mid } : {};
  },

  buildTransaction: function (nonce, amount, extra) {
    var currency = extra.currency || "USD";
    var params = {
      amount: amount,
      paymentMethodNonce: nonce,
      deviceData: extra.deviceData,
      merchantAccountId:
        currency === "EUR"
          ? process.env.BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
          : process.env.BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID,
      orderId: "DEMO-BT-HF-" + Date.now(),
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
      },
    };
    console.log(
      "[hosted-fields] buildTransaction params:",
      JSON.stringify(params, null, 2),
    );
    return params;
  },
});
