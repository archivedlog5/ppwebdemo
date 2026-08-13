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
  productKey: "dropin-vault-with-purchase",
  view: "braintree/server-sdk/dropin-vault-with-purchase",

  clientTokenOptions: function (req) {
    var currency = req.query.currency || "USD";
    var mid = pickMerchantAccountId(currency);
    return mid ? { merchantAccountId: mid } : {};
  },

  buildTransaction: async function (nonce, amount, extra) {
    var paymentType = extra.paymentType || "";
    var currency    = extra.currency    || "USD";
    var customerId  = extra.customerId || fallbackCustomerId();

    // Customer ID 可能被复用（用户没改后缀）→ 已存在的 Customer 不能再用 customer:{id} 新建，
    // 否则 Braintree 报 "Customer ID has already been taken"。先查一次决定走哪种模式。
    var customerExists = false;
    try {
      await getGateway().customer.find(customerId);
      customerExists = true;
    } catch (e) {
      customerExists = false;
    }

    var params = {
      amount:             amount,
      paymentMethodNonce: nonce,
      deviceData:         extra.deviceData,
      merchantAccountId:  pickMerchantAccountId(currency),
      orderId:            "DEMO-BT-VAULT-" + Date.now(),
      billing: {
        firstName:         C.BILLING_FIRST_NAME,
        lastName:          C.BILLING_LAST_NAME,
        streetAddress:     C.BILLING_STREET_ADDRESS,
        extendedAddress:   C.BILLING_EXTENDED_ADDRESS,
        locality:          C.BILLING_LOCALITY,
        region:            C.BILLING_REGION,
        postalCode:        C.BILLING_POSTAL_CODE,
        countryCodeAlpha2: C.BILLING_COUNTRY_CODE,
      },
      shipping: {
        firstName:         C.SHIPPING_FIRST_NAME,
        lastName:          C.SHIPPING_LAST_NAME,
        streetAddress:     C.SHIPPING_STREET_ADDRESS,
        extendedAddress:   C.SHIPPING_EXTENDED_ADDRESS,
        locality:          C.SHIPPING_LOCALITY,
        region:            C.SHIPPING_REGION,
        postalCode:        C.SHIPPING_POSTAL_CODE,
        countryCodeAlpha2: C.SHIPPING_COUNTRY_CODE,
        shippingMethod:    C.SHIPPING_METHOD,
        internationalPhone: {
          countryCode:    C.COUNTRY_DIAL_MAP[C.SHIPPING_COUNTRY_CODE] || "1",
          nationalNumber: C.BILLING_PHONE,
        },
      },
      taxAmount:           C.TAX_AMOUNT,
      purchaseOrderNumber: C.PURCHASE_ORDER_NUMBER,
      lineItems: [{
        name:            C.LINE_ITEM_NAME,
        kind:            C.LINE_ITEM_KIND,
        quantity:        C.LINE_ITEM_QUANTITY,
        unitAmount:      amount,
        totalAmount:     amount,
        description:     C.LINE_ITEM_DESCRIPTION,
        productCode:     C.LINE_ITEM_PRODUCT_CODE,
        commodityCode:   C.LINE_ITEM_COMMODITY_CODE,
        unitOfMeasure:   C.LINE_ITEM_UNIT_OF_MEASURE,
        url:             C.LINE_ITEM_URL,
      }],
      descriptor: {
        name:  C.DESCRIPTOR_NAME,
        phone: C.DESCRIPTOR_PHONE,
        url:   C.DESCRIPTOR_URL,
      },
      options: {
        submitForSettlement:   true,
        storeInVaultOnSuccess: true, // BT-3：vault 在服务端做，不在 Drop-in 层
      },
    };

    if (customerExists) {
      // 已存在的 Customer：只挂新支付方式，不能再传 customer:{id}（会报 "has already been taken"）
      params.customerId = customerId;
    } else {
      // 新客户 + 新支付方式（braintree-transaction-sale-node.md「Storing in Vault」）
      params.customer = {
        id:                customerId,
        firstName:         C.BILLING_FIRST_NAME,
        lastName:          C.BILLING_LAST_NAME,
        email:             C.BILLING_EMAIL,
        internationalPhone: {
          countryCode:    C.COUNTRY_DIAL_MAP[C.BILLING_COUNTRY_CODE] || "1",
          nationalNumber: C.BILLING_PHONE,
        },
      };
    }

    if (paymentType === "PayPalAccount") {
      params.options.paypal = {
        description: C.PAYPAL_DESC,
        customField: C.PAYPAL_FIELD,
      };

      if (extra.payerEmail && params.customer) {
        params.customer.email = extra.payerEmail;
      }
      if (extra.payerPhone) {
        var dialCode = C.COUNTRY_DIAL_MAP[extra.payerCountry] || "1";
        var intlPhone = { countryCode: dialCode, nationalNumber: extra.payerPhone };
        if (params.customer) params.customer.internationalPhone = intlPhone;
        params.shipping.internationalPhone = intlPhone;
      }
    }

    if (paymentType === "ApplePayCard" && extra.apBillingContact) {
      var bc = extra.apBillingContact;
      if (bc.givenName || bc.familyName) {
        if (params.customer) {
          params.customer.firstName = bc.givenName  || C.BILLING_FIRST_NAME;
          params.customer.lastName  = bc.familyName || C.BILLING_LAST_NAME;
        }
        params.billing.firstName  = bc.givenName  || C.BILLING_FIRST_NAME;
        params.billing.lastName   = bc.familyName || C.BILLING_LAST_NAME;
      }
      if (bc.addressLines && bc.addressLines[0]) {
        params.billing.streetAddress   = bc.addressLines[0];
        params.billing.extendedAddress = bc.addressLines[1] || "";
      }
      if (bc.locality)           params.billing.locality           = bc.locality;
      if (bc.administrativeArea) params.billing.region             = bc.administrativeArea;
      if (bc.postalCode)         params.billing.postalCode         = bc.postalCode;
      if (bc.countryCode)        params.billing.countryCodeAlpha2  = bc.countryCode;
      if (bc.emailAddress && params.customer) params.customer.email = bc.emailAddress;
      if (bc.phoneNumber) {
        var apDialCode = C.COUNTRY_DIAL_MAP[bc.countryCode] || "1";
        if (params.customer) {
          params.customer.internationalPhone = {
            countryCode:    apDialCode,
            nationalNumber: bc.phoneNumber.replace(/\D/g, ""),
          };
        }
      }
    }

    if (paymentType === "VenmoAccount") {
      params.descriptor = { name: C.DESCRIPTOR_NAME };
    }

    console.log(
      "[dropin-vault-with-purchase] buildTransaction params:",
      JSON.stringify(params, null, 2),
    );
    return params;
  },
});
