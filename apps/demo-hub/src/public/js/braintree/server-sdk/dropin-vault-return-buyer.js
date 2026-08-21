(function () {
  "use strict";

  console.log("[dropin-vault-return-buyer] dropin-vault-return-buyer.js loaded");

  // ── 常量 ────────────────────────────────────────────────────────────────────
  var MERCHANT_NAME = "CWEN5 BT DROPIN DEMO STORE";

  // 账单联系人 / 地址
  var BILLING_FIRST_NAME = "John";
  var BILLING_LAST_NAME = "Doe";
  var BILLING_PHONE = "3125551212";

  // 收货联系人 / 地址（PayPal shippingAddressOverride）
  var SHIPPING_FIRST_NAME = "Jane";
  var SHIPPING_LAST_NAME = "Smith";
  var SHIPPING_STREET_ADDRESS = "456 Market St";
  var SHIPPING_EXTENDED_ADDRESS = "Apt 12";
  var SHIPPING_LOCALITY = "San Francisco";
  var SHIPPING_REGION = "CA";
  var SHIPPING_POSTAL_CODE = "94105";
  var SHIPPING_COUNTRY_CODE = "US";

  // PayPal Drop-in 专属配置常量（前端无法 require bt-constants，故此处单独声明）
  var PAYPAL_DISPLAY_NAME = "Cross Wen BT Store";
  var PAYPAL_LANDING_PAGE = "login"; // 'login' | 'billing'
  var PP_ITEM_NAME = "Demo Product";
  var PP_ITEM_KIND = "debit";
  var PP_ITEM_QUANTITY = "1";
  var PP_ITEM_DESCRIPTION = "Braintree Drop-in Demo Purchase";
  var PP_ITEM_PRODUCT_CODE = "BT-DEMO-001";
  var PP_ITEM_URL = "https://cwen5.com";

  // Apple Pay Drop-in 专属配置常量
  var AP_BUTTON_STYLE    = "black";
  var AP_SESSION_VERSION = 4; // BT-4

  // Google Pay Drop-in 专属配置常量
  var GP_COUNTRY_CODE    = "US";
  var GP_TOTAL_LABEL     = "Total";
  var GP_CHECKOUT_OPTION = "COMPLETE_IMMEDIATE_PURCHASE";
  var GP_BUTTON_COLOR    = "black";
  var GP_BUTTON_TYPE     = "pay";
  var GP_BUTTON_SIZE     = "fill";

  var currentAmount = DEMO.amount;
  var currentCurrency = DEMO.currency;
  var dropinInstance = null;

  // Customer ID：固定前缀 demo-cust- + 商户可编辑的后缀
  var CUSTOMER_ID_PREFIX = "demo-cust-";

  // ── Debug probe ────────────────────────────────────────────────────────────
  function inspect(label, obj) {
    try {
      console.group("[dropin-vault-return-PROBE] " + label);
      console.log("value:", obj);
      console.dir(obj);
      if (obj && typeof obj === "object") {
        console.log("own keys     :", Object.keys(obj));
        console.log("own props    :", Object.getOwnPropertyNames(obj));
        var proto = Object.getPrototypeOf(obj);
        console.log("proto        :", proto);
        if (proto)
          console.log("proto methods:", Object.getOwnPropertyNames(proto));
      }
    } finally {
      console.groupEnd();
    }
  }

  function showResult(msg, type) {
    var el = document.getElementById("result");
    el.textContent = msg;
    el.className = "result-msg " + type;
  }

  function showResponseData(data) {
    var el = document.getElementById("response-data");
    el.textContent = JSON.stringify(data, null, 2);
    el.style.display = "block";
  }

  function clearResponseData() {
    var el = document.getElementById("response-data");
    el.textContent = "";
    el.style.display = "none";
  }

  function getCustomerId() {
    var suffix = document.getElementById("demo-customer-id-suffix").value.trim();
    return CUSTOMER_ID_PREFIX + suffix;
  }

  function buildDropInOptions() {
    var paypalConfig = {
      flow:                    "checkout",
      requestBillingAgreement: true,
      intent:                  "capture",
      offerCredit:             true,
      amount:                  currentAmount,
      currency:                currentCurrency,
      displayName:             PAYPAL_DISPLAY_NAME,
      enableShippingAddress:   true,
      shippingAddressEditable: false,
      landingPageType:         PAYPAL_LANDING_PAGE,
      userAction:              "COMMIT",
      shippingAddressOverride: {
        line1:         SHIPPING_STREET_ADDRESS,
        line2:         SHIPPING_EXTENDED_ADDRESS,
        city:          SHIPPING_LOCALITY,
        state:         SHIPPING_REGION,
        postalCode:    SHIPPING_POSTAL_CODE,
        countryCode:   SHIPPING_COUNTRY_CODE,
        recipientName: SHIPPING_FIRST_NAME + " " + SHIPPING_LAST_NAME,
        phone:         BILLING_PHONE,
      },
      lineItems: [{
        name:        PP_ITEM_NAME,
        kind:        PP_ITEM_KIND,
        quantity:    PP_ITEM_QUANTITY,
        unitAmount:  currentAmount,
        description: PP_ITEM_DESCRIPTION,
        productCode: PP_ITEM_PRODUCT_CODE,
        url:         PP_ITEM_URL,
      }],
      amountBreakdown: {
        itemTotal: currentAmount,
      },
    };

    var opts = {
      authorization: DEMO.clientToken,
      container: "#dropin-container",
      dataCollector: true,
      translations: { chooseAWayToPay: "" },
      paymentOptionPriority: ["card", "paypal", "venmo", "paypalCredit", "applePay", "googlePay"],
      // 无 3DS（v1 范围外）：vaultCard 恢复 Drop-in 默认，与服务端 storeInVaultOnSuccess 共同工作（探针确认是否重复入库）
      card: {},
      paypal:       paypalConfig,
      paypalCredit: paypalConfig,
      venmo: { allowNewBrowserTab: false },
      applePay: {
        buttonStyle:            AP_BUTTON_STYLE,
        applePaySessionVersion: AP_SESSION_VERSION,
        displayName:            MERCHANT_NAME,
        paymentRequest: {
          currencyCode:                 currentCurrency,
          total: { label: MERCHANT_NAME, amount: currentAmount, type: "final" },
          requiredBillingContactFields: ["name", "phone", "email", "postalAddress"],
          lineItems: [{ label: PP_ITEM_NAME, amount: currentAmount, type: "final" }],
        },
      },
      googlePay: {
        googlePayVersion: 2,
        transactionInfo: {
          countryCode:      GP_COUNTRY_CODE,
          currencyCode:     currentCurrency,
          totalPriceStatus: "FINAL",
          totalPrice:       currentAmount,
          totalPriceLabel:  GP_TOTAL_LABEL,
          checkoutOption:   GP_CHECKOUT_OPTION,
        },
        button: {
          buttonColor:    GP_BUTTON_COLOR,
          buttonType:     GP_BUTTON_TYPE,
          buttonSizeMode: GP_BUTTON_SIZE,
        },
      },
    };
    return opts;
  }

  function recreateDropIn() {
    var payBtn = document.getElementById("pay-btn");
    payBtn.disabled = true;
    payBtn.style.display = "";
    document.getElementById("reset-btn").style.display = "none";
    document.getElementById("dropin-container").innerHTML = "";
    var dropInOpts = buildDropInOptions();
    console.log("[dropin-vault-return-buyer] dropin.create options:", dropInOpts);
    braintree.dropin.create(dropInOpts, function (err, instance) {
      if (err) {
        showResult("✗ Drop-in init failed: " + err.message, "error");
        return;
      }
      console.log("[dropin-vault-return-buyer] instance created");
      inspect("instance", instance);
      dropinInstance = instance;
      wireDropIn(instance);
    });
  }

  function teardownAndRecreate() {
    if (dropinInstance) {
      dropinInstance.teardown(function () {
        dropinInstance = null;
        recreateDropIn();
      });
    } else {
      recreateDropIn();
    }
  }

  function reload() {
    var customerId = getCustomerId();
    window.location.href =
      "?currency=" + currentCurrency +
      "&amount=" + currentAmount +
      "&customerId=" + encodeURIComponent(customerId);
  }

  function wireControls() {
    // 币种切换：需要新 clientToken（merchantAccountId 不同）+ 保留 customerId，reload
    document
      .getElementById("demo-currency")
      .addEventListener("change", function () {
        currentCurrency = this.value;
        var newAmount = document.getElementById("demo-amount").value || currentAmount;
        currentAmount = newAmount;
        reload();
      });

    // 金额变更：更新变量 + 通知 Drop-in 各支付方式同步新金额（无需重建）
    document
      .getElementById("demo-amount")
      .addEventListener("change", function () {
        currentAmount = this.value || currentAmount;
        if (!dropinInstance) return;
        var newLineItems = [{
          name: PP_ITEM_NAME, kind: PP_ITEM_KIND, quantity: PP_ITEM_QUANTITY,
          unitAmount: currentAmount, description: PP_ITEM_DESCRIPTION,
          productCode: PP_ITEM_PRODUCT_CODE, url: PP_ITEM_URL,
        }];
        var newBreakdown = { itemTotal: currentAmount };
        ["paypal", "paypalCredit"].forEach(function (key) {
          dropinInstance.updateConfiguration(key, "amount", currentAmount);
          dropinInstance.updateConfiguration(key, "lineItems", newLineItems);
          dropinInstance.updateConfiguration(key, "amountBreakdown", newBreakdown);
        });
        dropinInstance.updateConfiguration("applePay", "paymentRequest", {
          currencyCode:                 currentCurrency,
          total: { label: MERCHANT_NAME, amount: currentAmount, type: "final" },
          requiredBillingContactFields: ["name", "phone", "email", "postalAddress"],
          lineItems: [{ label: PP_ITEM_NAME, amount: currentAmount, type: "final" }],
        });
        dropinInstance.updateConfiguration("googlePay", "transactionInfo", {
          countryCode:      GP_COUNTRY_CODE,
          currencyCode:     currentCurrency,
          totalPriceStatus: "FINAL",
          totalPrice:       currentAmount,
          totalPriceLabel:  GP_TOTAL_LABEL,
          checkoutOption:   GP_CHECKOUT_OPTION,
        });
      });

    // Customer ID 变更 → token 需要带新 customerId 重生成，必须 reload（与 with-purchase 的最大差异）
    document
      .getElementById("demo-customer-id-suffix")
      .addEventListener("change", function () {
        currentAmount = document.getElementById("demo-amount").value || currentAmount;
        reload();
      });

    document.getElementById("reset-btn").addEventListener("click", function () {
      clearResponseData();
      var el = document.getElementById("result");
      el.textContent = "";
      el.className = "result-msg";
      teardownAndRecreate();
    });
  }

  function wireDropIn(instance) {
    var payBtn = document.getElementById("pay-btn");

    var requestable = instance.isPaymentMethodRequestable();
    console.log(
      "[dropin-vault-return-buyer] isPaymentMethodRequestable (initial):",
      requestable,
    );
    if (requestable) payBtn.disabled = false;

    instance.on("paymentMethodRequestable", function () {
      payBtn.disabled = false;
    });
    instance.on("noPaymentMethodRequestable", function () {
      payBtn.disabled = true;
    });
    instance.on("paymentOptionSelected", function (event) {
      inspect("paymentOptionSelected", event);
    });

    payBtn.onclick = function () {
      onPayClick(instance, payBtn);
    };
  }

  function onPayClick(instance, payBtn) {
    payBtn.disabled = true;

    console.log("[dropin-vault-return-buyer] requestPaymentMethod opts: {}");
    instance.requestPaymentMethod({}, function (err, payload) {
      if (err) {
        showResult("✗ " + err.message, "error");
        payBtn.disabled = false;
        return;
      }

      console.group("[dropin-vault-return-PROBE] requestPaymentMethod payload");
      console.log("type       :", payload.type);
      console.log("nonce      :", payload.nonce);
      console.log("vaulted    :", payload.vaulted); // 待确认：是否存在此字段区分已存/新增
      console.log(
        "deviceData :",
        payload.deviceData ? payload.deviceData.slice(0, 40) + "…" : undefined,
      );
      console.log("full payload:", payload);
      console.groupEnd();

      var apBillingContact =
        payload.type === "ApplePayCard" &&
        payload.details &&
        payload.details.rawPaymentData &&
        payload.details.rawPaymentData.billingContact
          ? payload.details.rawPaymentData.billingContact
          : undefined;
      console.log("[dropin-vault-return-PROBE] apBillingContact:", apBillingContact);

      var customerId = getCustomerId();
      console.log("[dropin-vault-return-buyer] customerId:", customerId);

      fetch(DEMO.urls.transaction, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nonce:            payload.nonce,
          deviceData:       payload.deviceData,
          paymentType:      payload.type,
          amount:           currentAmount,
          currency:         currentCurrency,
          customerId:       customerId,
          vaulted:          payload.vaulted,
          payerEmail:       payload.details && payload.details.email   || undefined,
          payerPhone:       payload.details && payload.details.phone   || undefined,
          payerCountry:     payload.details && payload.details.countryCode || undefined,
          apBillingContact: apBillingContact,
        }),
      })
        .then(function (r) {
          return r.json();
        })
        .then(function (data) {
          inspect("transaction", data.transaction || data);
          if (data.error) {
            showResult("✗ " + data.error, "error");
            clearResponseData();
            instance.clearSelectedPaymentMethod();
            payBtn.disabled = false;
          } else {
            var methodLabel = payload.vaulted ? "used saved method" : "new method (now saved)";
            showResult(
              "✓ " + data.status + " · TX: " + data.transactionId +
                " · customer: " + customerId + " · " + payload.type +
                " · " + methodLabel,
              "success",
            );
            showResponseData(data.transaction || data);
            payBtn.style.display = "none";
            document.getElementById("reset-btn").style.display = "block";
          }
        })
        .catch(function (e) {
          showResult("✗ Network error: " + e.message, "error");
          payBtn.disabled = false;
        });
    });
  }

  wireControls();
  recreateDropIn();
})();
