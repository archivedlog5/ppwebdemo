(function () {
  "use strict";

  console.log("[dropin-avm] dropin-auto-vs-manual.js loaded");

  // ── 常量 ────────────────────────────────────────────────────────────────────
  var MERCHANT_NAME = "CWEN5 BT DROPIN DEMO STORE";

  // 账单联系人 / 地址（3DS billingAddress）
  var BILLING_FIRST_NAME = "John";
  var BILLING_LAST_NAME = "Doe";
  var BILLING_EMAIL = "john.doe@example.com";
  var BILLING_PHONE = "3125551212";
  var BILLING_STREET_ADDRESS = "1 E Main St";
  var BILLING_EXTENDED_ADDRESS = "Suite 403";
  var BILLING_LOCALITY = "Chicago";
  var BILLING_REGION = "IL";
  var BILLING_POSTAL_CODE = "60622";
  var BILLING_COUNTRY_CODE = "US";

  // 收货联系人 / 地址（3DS additionalInformation.shippingAddress + PayPal shippingAddressOverride）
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
  // PayPal lineItems（字段与 Braintree transaction.sale lineItems 一致）
  var PP_ITEM_NAME = "Demo Product";
  var PP_ITEM_KIND = "debit";
  var PP_ITEM_QUANTITY = "1";
  var PP_ITEM_DESCRIPTION = "Braintree Drop-in Demo Purchase";
  var PP_ITEM_PRODUCT_CODE = "BT-DEMO-001";
  var PP_ITEM_URL = "https://cwen5.com";

  // Apple Pay Drop-in 专属配置常量
  var AP_BUTTON_STYLE    = "black"; // 'black' | 'white' | 'white-outline'
  var AP_SESSION_VERSION = 4;       // ApplePaySession version (Braintree default: 2; v4 supports requiredBillingContactFields)

  // Google Pay Drop-in 专属配置常量
  var GP_COUNTRY_CODE    = "US";
  var GP_TOTAL_LABEL     = "Total";
  var GP_CHECKOUT_OPTION = "COMPLETE_IMMEDIATE_PURCHASE"; // 按钮显示 "Pay now"
  var GP_BUTTON_COLOR    = "black";  // 'black' | 'white' | 'white-outline'
  var GP_BUTTON_TYPE     = "pay";    // 'pay' | 'buy' | 'checkout' | ...
  var GP_BUTTON_SIZE     = "fill";   // 'fill' | 'static'

  var currentAmount = DEMO.amount;
  var currentCurrency = DEMO.currency;

  // 双实例状态
  var instances = { manual: null, auto: null };
  // 防重复自动提交（探针4）：paymentMethodRequestable 可能对同一次选择多次 fire
  var submitting = { manual: false, auto: false };

  // ── Debug probe ────────────────────────────────────────────────────────────
  function inspect(label, obj) {
    try {
      console.group("[dropin-avm-PROBE] " + label);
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

  function showResult(mode, msg, type) {
    var el = document.getElementById("result-" + mode);
    el.textContent = msg;
    el.className = "result-msg " + type;
  }

  function showResponseData(mode, data) {
    var el = document.getElementById("response-data-" + mode);
    el.textContent = JSON.stringify(data, null, 2);
    el.style.display = "block";
  }

  function clearResponseData(mode) {
    var el = document.getElementById("response-data-" + mode);
    el.textContent = "";
    el.style.display = "none";
  }

  function buildDropInOptions(containerSelector) {
    // paypal 和 paypalCredit 共享同一份配置对象
    var paypalConfig = {
      flow:                    "checkout",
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
      container: containerSelector,
      dataCollector: true,
      translations: { chooseAWayToPay: "" },
      paymentOptionPriority: ["card", "paypal", "venmo", "paypalCredit", "applePay", "googlePay"],
      card: {
        vaultCard: false, // 3DS + CVV rules: default vaulting causes processor CVV error (Braintree docs)
        overrides: { fields: { cvv: { placeholder: "•••" } } },
      },
      paypal:       paypalConfig,
      paypalCredit: paypalConfig, // 同一对象，配置始终一致
      venmo: { allowNewBrowserTab: false },
      applePay: {
        buttonStyle:            AP_BUTTON_STYLE,
        applePaySessionVersion: AP_SESSION_VERSION,
        displayName:            MERCHANT_NAME,
        paymentRequest: {
          // countryCode / merchantCapabilities / supportedNetworks are auto-set by Braintree from gateway config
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
    // threeDSecure: true must be passed at create time (cannot be added dynamically)
    if (document.getElementById("threeds-toggle").checked) {
      opts.threeDSecure = true;
    }
    return opts;
  }

  // 探针实测后定型：paymentOptionSelected 事件里卡的判断（探针1）
  function isCardOption(e) {
    return !!(e && e.paymentOption === "card");
  }

  function createOne(mode, container, wireFn) {
    var payBtn = document.getElementById("pay-btn-" + mode);
    payBtn.disabled = true;
    // manual 按钮常显；auto 按钮默认隐藏（等 paymentOptionSelected 决定）
    payBtn.style.display = (mode === "manual") ? "" : "none";
    document.getElementById("reset-btn-" + mode).style.display = "none";
    document.getElementById(container.slice(1)).innerHTML = "";
    var dropInOpts = buildDropInOptions(container);
    console.log("[dropin-avm] dropin.create (" + mode + ") options:", dropInOpts);
    braintree.dropin.create(dropInOpts, function (err, instance) {
      if (err) {
        showResult(mode, "✗ Drop-in init failed: " + err.message, "error");
        return;
      }
      console.log("[dropin-avm] " + mode + " instance created");
      inspect(mode + " instance", instance);
      instances[mode] = instance;
      wireFn(instance);
    });
  }

  function recreateBoth() {
    createOne("manual", "#dropin-manual", wireManual);
    createOne("auto", "#dropin-auto", wireAuto);
  }

  function teardownOne(mode, cb) {
    if (instances[mode]) {
      instances[mode].teardown(function () {
        instances[mode] = null;
        cb();
      });
    } else {
      cb();
    }
  }

  function teardownBothAndRecreate() {
    teardownOne("manual", function () {
      teardownOne("auto", recreateBoth);
    });
  }

  // ── 左栏：Manual（永不自动送）──────────────────────────────────────────────
  function wireManual(instance) {
    var payBtn = document.getElementById("pay-btn-manual");

    if (instance.isPaymentMethodRequestable()) payBtn.disabled = false;
    instance.on("paymentMethodRequestable", function () {
      payBtn.disabled = false;
    });
    instance.on("noPaymentMethodRequestable", function () {
      payBtn.disabled = true;
    });
    instance.on("paymentOptionSelected", function (e) {
      inspect("manual paymentOptionSelected", e);
    });

    // ⚠️ 关键：manual 不监听自动提交，PayPal/Venmo 完成后仍需点 Pay（探针项 3）。
    payBtn.onclick = function () {
      onPayClick("manual", instance);
    };
  }

  // ── 右栏：Auto（外部流程完成即自动送；卡仍需手动点）───────────────────────
  function wireAuto(instance) {
    var payBtn = document.getElementById("pay-btn-auto");

    // ① paymentOptionSelected：控按钮显隐（视觉层）
    instance.on("paymentOptionSelected", function (e) {
      inspect("auto paymentOptionSelected", e); // 探针1：确认字段名与取值
      var isCard = isCardOption(e);
      payBtn.style.display = isCard ? "" : "none";
    });

    // ② paymentMethodRequestable：控是否自动送（行为层）
    instance.on("paymentMethodRequestable", function (event) {
      inspect("auto paymentMethodRequestable", event);
      if (event.paymentMethodIsSelected) {
        onPayClick("auto", instance); // 外部流程完成 → 自动提交（探针4：submitting 防抖防重复）
      } else {
        payBtn.disabled = false; // 卡校验通过 → 亮按钮，等手动点
      }
    });
    instance.on("noPaymentMethodRequestable", function () {
      payBtn.disabled = true;
    });

    payBtn.onclick = function () {
      onPayClick("auto", instance);
    };
  }

  function build3DSRequestOpts() {
    var requestOpts = {};
    if (document.getElementById("threeds-toggle").checked) {
      requestOpts.threeDSecure = {
        amount: currentAmount,
        email: BILLING_EMAIL,
        billingAddress: {
          givenName: BILLING_FIRST_NAME,
          surname: BILLING_LAST_NAME,
          phoneNumber: BILLING_PHONE,
          streetAddress: BILLING_STREET_ADDRESS,
          extendedAddress: BILLING_EXTENDED_ADDRESS,
          locality: BILLING_LOCALITY,
          region: BILLING_REGION,
          postalCode: BILLING_POSTAL_CODE,
          countryCodeAlpha2: BILLING_COUNTRY_CODE,
        },
        collectDeviceData: true,
        additionalInformation: {
          shippingGivenName: SHIPPING_FIRST_NAME,
          shippingSurname: SHIPPING_LAST_NAME,
          shippingAddress: {
            streetAddress: SHIPPING_STREET_ADDRESS,
            extendedAddress: SHIPPING_EXTENDED_ADDRESS,
            locality: SHIPPING_LOCALITY,
            region: SHIPPING_REGION,
            postalCode: SHIPPING_POSTAL_CODE,
            countryCodeAlpha2: SHIPPING_COUNTRY_CODE,
          },
        },
      };
    }
    return requestOpts;
  }

  function onPayClick(mode, instance) {
    if (submitting[mode]) {
      console.log("[dropin-avm] " + mode + " already submitting, ignoring duplicate trigger");
      return; // 防重复（探针项 4）
    }
    submitting[mode] = true;
    var payBtn = document.getElementById("pay-btn-" + mode);
    payBtn.disabled = true;

    var requestOpts = build3DSRequestOpts();
    console.log("[dropin-avm] " + mode + " requestPaymentMethod opts:", requestOpts);
    instance.requestPaymentMethod(requestOpts, function (err, payload) {
      if (err) {
        showResult(mode, "✗ " + err.message, "error");
        submitting[mode] = false;
        payBtn.disabled = false;
        return;
      }

      console.group("[dropin-avm-PROBE] " + mode + " requestPaymentMethod payload");
      console.log("type       :", payload.type);
      console.log("nonce      :", payload.nonce);
      console.log(
        "deviceData :",
        payload.deviceData ? payload.deviceData.slice(0, 40) + "…" : undefined,
      );
      if (payload.threeDSecureInfo)
        console.log("3DS info   :", payload.threeDSecureInfo);
      console.log("full payload:", payload);
      console.groupEnd();

      var apBillingContact =
        payload.type === "ApplePayCard" &&
        payload.details &&
        payload.details.rawPaymentData &&
        payload.details.rawPaymentData.billingContact
          ? payload.details.rawPaymentData.billingContact
          : undefined;
      console.log("[dropin-avm-PROBE] " + mode + " apBillingContact:", apBillingContact);

      fetch(DEMO.urls.transaction, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nonce:             payload.nonce,
          deviceData:        payload.deviceData, // 各实例各自的 deviceData（探针项 6：提交时取本 payload 的，不混用）
          paymentType:       payload.type,
          amount:            currentAmount,
          currency:          currentCurrency,
          // PayPal：从 payload.details 提取买家联系方式传给后端
          payerEmail:        payload.details && payload.details.email   || undefined,
          payerPhone:        payload.details && payload.details.phone   || undefined,
          payerCountry:      payload.details && payload.details.countryCode || undefined,
          // Apple Pay：把 billingContact 直接传后端覆盖默认常量
          apBillingContact:  apBillingContact,
        }),
      })
        .then(function (r) {
          return r.json();
        })
        .then(function (data) {
          submitting[mode] = false;
          inspect(mode + " transaction", data.transaction || data);
          if (data.error) {
            showResult(mode, "✗ " + data.error, "error");
            clearResponseData(mode);
            instance.clearSelectedPaymentMethod();
            payBtn.disabled = false;
          } else {
            showResult(
              mode,
              "✓ " + data.status + " · TX: " + data.transactionId + " · " + payload.type,
              "success",
            );
            showResponseData(mode, data.transaction || data);
            payBtn.style.display = "none";
            document.getElementById("reset-btn-" + mode).style.display = "block";
          }
        })
        .catch(function (e) {
          submitting[mode] = false;
          showResult(mode, "✗ Network error: " + e.message, "error");
          payBtn.disabled = false;
        });
    });
  }

  // ── 共享控件 ────────────────────────────────────────────────────────────────
  function syncAmount(instance) {
    if (!instance) return;
    var newLineItems = [{
      name: PP_ITEM_NAME, kind: PP_ITEM_KIND, quantity: PP_ITEM_QUANTITY,
      unitAmount: currentAmount, description: PP_ITEM_DESCRIPTION,
      productCode: PP_ITEM_PRODUCT_CODE, url: PP_ITEM_URL,
    }];
    var newBreakdown = { itemTotal: currentAmount };
    // paypal 和 paypalCredit 保持同步
    ["paypal", "paypalCredit"].forEach(function (key) {
      instance.updateConfiguration(key, "amount", currentAmount);
      instance.updateConfiguration(key, "lineItems", newLineItems);
      instance.updateConfiguration(key, "amountBreakdown", newBreakdown);
    });
    instance.updateConfiguration("applePay", "paymentRequest", {
      currencyCode:                 currentCurrency,
      total: { label: MERCHANT_NAME, amount: currentAmount, type: "final" },
      requiredBillingContactFields: ["name", "phone", "email", "postalAddress"],
      lineItems: [{ label: PP_ITEM_NAME, amount: currentAmount, type: "final" }],
    });
    instance.updateConfiguration("googlePay", "transactionInfo", {
      countryCode:      GP_COUNTRY_CODE,
      currencyCode:     currentCurrency,
      totalPriceStatus: "FINAL",
      totalPrice:       currentAmount,
      totalPriceLabel:  GP_TOTAL_LABEL,
      checkoutOption:   GP_CHECKOUT_OPTION,
    });
  }

  function resetColumn(mode) {
    clearResponseData(mode);
    var el = document.getElementById("result-" + mode);
    el.textContent = "";
    el.className = "result-msg";
  }

  function wireControls() {
    // 币种切换：需要新 clientToken（merchantAccountId 不同），自动 reload
    document
      .getElementById("demo-currency")
      .addEventListener("change", function () {
        var newCurrency = this.value;
        var newAmount =
          document.getElementById("demo-amount").value || currentAmount;
        window.location.href =
          "?currency=" + newCurrency + "&amount=" + newAmount;
      });

    // 金额变更：更新变量 + 对两个实例各同步一次
    document
      .getElementById("demo-amount")
      .addEventListener("change", function () {
        currentAmount = this.value || currentAmount;
        syncAmount(instances.manual);
        syncAmount(instances.auto);
      });

    // 3DS toggle: threeDSecure option must be set at dropin.create time → 重建两实例
    document
      .getElementById("threeds-toggle")
      .addEventListener("change", teardownBothAndRecreate);

    // 两个 reset 按钮：各自只重建本栏，互不影响
    document.getElementById("reset-btn-manual").addEventListener("click", function () {
      resetColumn("manual");
      teardownOne("manual", function () {
        createOne("manual", "#dropin-manual", wireManual);
      });
    });
    document.getElementById("reset-btn-auto").addEventListener("click", function () {
      resetColumn("auto");
      teardownOne("auto", function () {
        createOne("auto", "#dropin-auto", wireAuto);
      });
    });
  }

  wireControls();
  recreateBoth();
})();
