const { createBraintreeRoute } = require("./_factory");
const { getGateway } = require("./_config");
const C = require("../../../config/bt-constants");

function pickMerchantAccountId(currency) {
  return currency === "EUR"
    ? process.env.BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
    : process.env.BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID;
}

function fallbackCustomerId() {
  return "demo-cust-" + Date.now();
}

module.exports = createBraintreeRoute({
  productKey: "hosted-fields-vault-with-purchase",
  view: "braintree/server-sdk/hosted-fields-vault-with-purchase",

  // 规则 BT-2：clientToken 与 transaction.sale 的 merchantAccountId 必须一致
  clientTokenOptions: function (req) {
    var currency = req.query.currency || "USD";
    var mid = pickMerchantAccountId(currency);
    return mid ? { merchantAccountId: mid } : {};
  },

  buildTransaction: async function (nonce, amount, extra) {
    var currency = extra.currency || "USD";
    var saveCard = extra.saveCard === true;

    var params = {
      amount: amount,
      paymentMethodNonce: nonce,
      deviceData: extra.deviceData,
      merchantAccountId: pickMerchantAccountId(currency),
      orderId: "DEMO-BT-HFV-" + Date.now(),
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

    if (saveCard) {
      params.options.storeInVaultOnSuccess = true;

      var customerId = extra.customerId || fallbackCustomerId();

      // Customer ID 可能被复用（用户没改后缀）→ 已存在的 Customer 不能再用 customer:{id} 新建，
      // 否则 Braintree 报 "Customer ID has already been taken"。先查一次决定走哪种模式。
      var customerExists = false;
      try {
        await getGateway().customer.find(customerId);
        customerExists = true;
      } catch (e) {
        customerExists = false;
      }

      if (customerExists) {
        // 已存在的 Customer：只挂新支付方式，不能再传 customer:{id}（会报 "has already been taken"）
        params.customerId = customerId;
      } else {
        // 新客户 + 新支付方式（braintree-transaction-sale-node.md「Storing in Vault」）
        params.customer = {
          id: customerId,
          firstName: C.BILLING_FIRST_NAME,
          lastName: C.BILLING_LAST_NAME,
          email: C.BILLING_EMAIL,
          internationalPhone: {
            countryCode: C.COUNTRY_DIAL_MAP[C.BILLING_COUNTRY_CODE] || "1",
            nationalNumber: C.BILLING_PHONE,
          },
        };
      }
    } else {
      // 未勾选 Save card：普通扣款，不建 Customer、不入 Vault
      params.customer = {
        firstName: C.BILLING_FIRST_NAME,
        lastName: C.BILLING_LAST_NAME,
        email: C.BILLING_EMAIL,
        internationalPhone: {
          countryCode: C.COUNTRY_DIAL_MAP[C.BILLING_COUNTRY_CODE] || "1",
          nationalNumber: C.BILLING_PHONE,
        },
      };
    }

    console.log(
      "[hosted-fields-vault-with-purchase] buildTransaction params:",
      JSON.stringify(params, null, 2),
    );
    return params;
  },
});
