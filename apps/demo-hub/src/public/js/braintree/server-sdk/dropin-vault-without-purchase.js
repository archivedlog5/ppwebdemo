(function () {
  "use strict";

  console.log("[dropin-vault-noP] dropin-vault-without-purchase.js loaded");

  // ── 常量 ────────────────────────────────────────────────────────────────────
  var MERCHANT_NAME = "CWEN5 BT DROPIN DEMO STORE";

  // 内部验证金额：不下单，不展示给用户；只喂给钱包 sheet 渲染 + 3DS requestPaymentMethod
  var VERIFICATION_AMOUNT = "1.00";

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

  // 收货联系人 / 地址（3DS additionalInformation.shippingAddress）
  var SHIPPING_FIRST_NAME = "Jane";
  var SHIPPING_LAST_NAME = "Smith";
  var SHIPPING_STREET_ADDRESS = "456 Market St";
  var SHIPPING_EXTENDED_ADDRESS = "Apt 12";
  var SHIPPING_LOCALITY = "San Francisco";
  var SHIPPING_REGION = "CA";
  var SHIPPING_POSTAL_CODE = "94105";
  var SHIPPING_COUNTRY_CODE = "US";

  // PayPal Drop-in 专属配置常量
  var PAYPAL_DISPLAY_NAME = "Cross Wen BT Store";

  // Apple Pay Drop-in 专属配置常量
  var AP_BUTTON_STYLE = "black"; // 'black' | 'white' | 'white-outline'
  var AP_SESSION_VERSION = 4; // v4 支持 requiredBillingContactFields（BT-4）

  // Google Pay Drop-in 专属配置常量
  var GP_COUNTRY_CODE = "US";
  var GP_TOTAL_LABEL = "Card verification";
  var GP_BUTTON_COLOR = "black"; // 'black' | 'white' | 'white-outline'
  var GP_BUTTON_TYPE = "pay"; // 'pay' | 'buy' | 'checkout' | ...
  var GP_BUTTON_SIZE = "fill"; // 'fill' | 'static'

  var currentCurrency = DEMO.currency;
  var dropinInstance = null;

  // ── Debug probe ────────────────────────────────────────────────────────────
  function inspect(label, obj) {
    try {
      console.group("[dropin-vault-noP-PROBE] " + label);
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

  // Customer ID：固定前缀 demo-cust- + 商户可编辑的后缀（默认值固定，非时间戳）
  var CUSTOMER_ID_PREFIX = "demo-cust-";
  var DEFAULT_CUSTOMER_ID_SUFFIX = "00002";

  function getCustomerId() {
    var suffix = document.getElementById("demo-customer-id-suffix").value.trim();
    return CUSTOMER_ID_PREFIX + suffix;
  }

  function buildDropInOptions() {
    var opts = {
      authorization: DEMO.clientToken,
      container: "#dropin-container",
      dataCollector: true,
      translations: { chooseAWayToPay: "" },
      paymentOptionPriority: ["card", "paypal", "venmo", "applePay", "googlePay"],
      card: {
        vaultCard: false, // BT-3：真正入库在服务端 paymentMethod.create
        overrides: { fields: { cvv: { placeholder: "•••" } } },
      },
      paypal: {
        flow: "vault",
        displayName: PAYPAL_DISPLAY_NAME,
      },
      venmo: { allowNewBrowserTab: false },
      applePay: {
        buttonStyle: AP_BUTTON_STYLE,
        applePaySessionVersion: AP_SESSION_VERSION, // BT-4
        displayName: MERCHANT_NAME,
        paymentRequest: {
          // countryCode / merchantCapabilities / supportedNetworks 由 Braintree 从 gateway 自动注入
          currencyCode: currentCurrency,
          // 不下单：用 type:'pending'，避免向买家显示「final 扣款」误导（F3）
          total: {
            label: MERCHANT_NAME + " · card verification",
            amount: VERIFICATION_AMOUNT,
            type: "pending",
          },
          requiredBillingContactFields: ["name", "phone", "email", "postalAddress"],
        },
      },
      googlePay: {
        googlePayVersion: 2,
        // F2：两类卡（Google 账户卡 PAN_ONLY / 设备卡 CRYPTOGRAM_3DS）都能 vault，两个都请求
        allowedPaymentMethods: [
          {
            type: "CARD",
            parameters: {
              allowedAuthMethods: ["PAN_ONLY", "CRYPTOGRAM_3DS"],
              billingAddressRequired: true,
              billingAddressParameters: { format: "FULL" },
            },
          },
        ],
        transactionInfo: {
          countryCode: GP_COUNTRY_CODE,
          currencyCode: currentCurrency,
          totalPriceStatus: "FINAL",
          totalPrice: VERIFICATION_AMOUNT,
          totalPriceLabel: GP_TOTAL_LABEL,
        },
        button: {
          buttonColor: GP_BUTTON_COLOR,
          buttonType: GP_BUTTON_TYPE,
          buttonSizeMode: GP_BUTTON_SIZE,
        },
      },
    };
    // threeDSecure: true must be passed at create time (cannot be added dynamically)
    // F4：3DS 对 card + Google Pay 生效，Apple Pay 钱包内部跳过（无需代码特判）
    if (document.getElementById("threeds-toggle").checked) {
      opts.threeDSecure = true;
    }
    return opts;
  }

  function recreateDropIn() {
    var payBtn = document.getElementById("pay-btn");
    payBtn.disabled = true;
    payBtn.style.display = "";
    document.getElementById("reset-btn").style.display = "none";
    document.getElementById("dropin-container").innerHTML = "";
    var dropInOpts = buildDropInOptions();
    console.log("[dropin-vault-noP] dropin.create options:", dropInOpts);
    braintree.dropin.create(dropInOpts, function (err, instance) {
      if (err) {
        showResult("✗ Drop-in init failed: " + err.message, "error");
        return;
      }
      console.log("[dropin-vault-noP] instance created");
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

  function wireControls() {
    // 币种切换：需要新 clientToken（merchantAccountId 不同），自动 reload
    document
      .getElementById("demo-currency")
      .addEventListener("change", function () {
        var newCurrency = this.value;
        window.location.href = "?currency=" + newCurrency;
      });

    // 3DS toggle: threeDSecure option must be set at dropin.create time
    document
      .getElementById("threeds-toggle")
      .addEventListener("change", teardownAndRecreate);

    // 页面加载时填充默认 Customer ID 后缀（EJS 已设置 value="00001"，这里保持一致，供 reset 复用）
    document.getElementById("demo-customer-id-suffix").value = DEFAULT_CUSTOMER_ID_SUFFIX;

    document.getElementById("reset-btn").addEventListener("click", function () {
      clearResponseData();
      document.getElementById("demo-customer-id-suffix").value = DEFAULT_CUSTOMER_ID_SUFFIX;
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
      "[dropin-vault-noP] isPaymentMethodRequestable (initial):",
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

    // Use onclick assignment so each recreate replaces the old handler (avoids stale-instance calls)
    payBtn.onclick = function () {
      onPayClick(instance, payBtn);
    };
  }

  function onPayClick(instance, payBtn) {
    payBtn.disabled = true;

    var threeDsEnabled = document.getElementById("threeds-toggle").checked;

    var requestOpts = {};
    if (threeDsEnabled) {
      requestOpts.threeDSecure = {
        amount: VERIFICATION_AMOUNT,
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

    console.log("[dropin-vault-noP] requestPaymentMethod opts:", requestOpts);
    instance.requestPaymentMethod(requestOpts, function (err, payload) {
      if (err) {
        showResult("✗ " + err.message, "error");
        payBtn.disabled = false;
        return;
      }

      console.group("[dropin-vault-noP-PROBE] requestPaymentMethod payload");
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
      console.log("[dropin-vault-noP-PROBE] apBillingContact:", apBillingContact);

      var customerId = getCustomerId();
      console.log("[dropin-vault-noP] customerId:", customerId);

      fetch(DEMO.urls.vault, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nonce: payload.nonce,
          deviceData: payload.deviceData,
          paymentType: payload.type,
          currency: currentCurrency,
          customerId: customerId,
          // PayPal：从 payload.details 提取买家联系方式传给后端（BT-6）
          payerEmail: (payload.details && payload.details.email) || undefined,
          payerPhone: (payload.details && payload.details.phone) || undefined,
          payerCountry: (payload.details && payload.details.countryCode) || undefined,
          // Apple Pay：把 billingContact 直接传后端覆盖默认常量（BT-5）
          apBillingContact: apBillingContact,
        }),
      })
        .then(function (r) {
          return r.json();
        })
        .then(function (data) {
          inspect("vault result", data.paymentMethod || data);
          if (data.verification) {
            console.group("[dropin-vault-noP-PROBE] verification");
            console.log("status                :", data.verification.status);
            console.log("processorResponseCode :", data.verification.processorResponseCode);
            console.log("processorResponseText :", data.verification.processorResponseText);
            console.log("cvvResponseCode       :", data.verification.cvvResponseCode);
            console.log("avsPostalCodeResponseCode :", data.verification.avsPostalCodeResponseCode);
            console.log("full                  :", data.verification);
            console.groupEnd();
          }

          if (data.error) {
            var msg = "✗ " + data.error;
            if (data.verification) {
              msg +=
                " · " + data.verification.status +
                (data.verification.processorResponseText
                  ? " · " + data.verification.processorResponseText
                  : "") +
                "（未入库）";
            }
            showResult(msg, "error");
            clearResponseData();
            instance.clearSelectedPaymentMethod();
            payBtn.disabled = false;
          } else {
            var v = data.verification;
            var vSummary = v
              ? " · " + v.status +
                (v.cvvResponseCode ? " · CVV: " + v.cvvResponseCode : "") +
                (v.avsPostalCodeResponseCode ? " · AVS: " + v.avsPostalCodeResponseCode : "")
              : "";
            showResult(
              "✓ Vaulted · token: " + data.token + vSummary +
                " · customer: " + customerId + " · " + data.paymentType,
              "success",
            );
            showResponseData(data.paymentMethod || data);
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
