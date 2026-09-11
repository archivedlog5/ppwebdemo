(function () {
  "use strict";

  console.log("[websdk-jsv5-paypal-vault-without-purchase] websdk-jsv5-paypal-vault-without-purchase.js loaded");

  // ── 常量 ────────────────────────────────────────────────────────────────────
  // 与服务端 bt-constants 各维护一份（前端无法 require，BT-1 / 规则 8）
  var CUSTOMER_ID_PREFIX = "demo-cust-"; // 与 dropin vault 系列一致
  var DEFAULT_CUSTOMER_SUFFIX = "00002";
  // billing agreement 描述（弹窗内向买家展示的协议描述）
  var BA_DESCRIPTION = "CWEN5 PayPal Vault Demo";

  // 收货地址（shippingAddressOverride，vault flow 允许买家在 PayPal 内确认/添加地址）
  var SHIPPING_FIRST_NAME = "Jane";
  var SHIPPING_LAST_NAME = "Smith";
  var SHIPPING_STREET_ADDRESS = "456 Market St";
  var SHIPPING_EXTENDED_ADDRESS = "Apt 12";
  var SHIPPING_LOCALITY = "San Francisco";
  var SHIPPING_REGION = "CA";
  var SHIPPING_POSTAL_CODE = "94105";
  var SHIPPING_COUNTRY_CODE = "US";
  var BILLING_PHONE = "3125551212";

  var paypalCheckoutInstance = null;

  // ── Debug probe ────────────────────────────────────────────────────────────
  function inspect(label, obj) {
    try {
      console.group("[websdk-jsv5-paypal-vault-without-purchase-PROBE] " + label);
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
    el.className = "result-msg" + (type ? " " + type : "");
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

  // ── Customer ID：固定前缀 demo-cust- + 可编辑后缀（提交时读取，变更无需 reload）──
  function getCustomerId() {
    var suffix = document.getElementById("demo-customer-id-suffix").value.trim();
    return CUSTOMER_ID_PREFIX + suffix;
  }

  // ── 初始化链：client → paypalCheckout → loadPayPalSDK({ vault: true }) → 渲染按钮 ──
  function init() {
    braintree.client.create(
      { authorization: DEMO.clientToken },
      function (clientErr, clientInstance) {
        if (clientErr) {
          showResult("✗ Error creating client: " + clientErr.message, "error");
          return;
        }

        braintree.paypalCheckout.create(
          { client: clientInstance },
          function (paypalCheckoutErr, ppInstance) {
            if (paypalCheckoutErr) {
              showResult(
                "✗ Error creating PayPal Checkout: " + paypalCheckoutErr.message,
                "error",
              );
              return;
            }

            console.log(
              "[websdk-jsv5-paypal-vault-without-purchase] paypalCheckout instance created",
            );
            inspect("paypalCheckoutInstance", ppInstance);
            paypalCheckoutInstance = ppInstance;

            // vault flow 无金额语义：只传 vault: true（不带 currency/intent）
            paypalCheckoutInstance.loadPayPalSDK(
              { vault: true },
              function (loadSDKErr) {
                if (loadSDKErr) {
                  showResult(
                    "✗ Error loading PayPal SDK: " + loadSDKErr.message,
                    "error",
                  );
                  return;
                }
                console.log(
                  "[websdk-jsv5-paypal-vault-without-purchase] PayPal JS SDK loaded",
                );
                // 探针：确认 loadPayPalSDK 后 window.paypal 的 SDK 版本与 Buttons 可用性
                console.log(
                  "[websdk-jsv5-paypal-vault-without-purchase] window.paypal.version:",
                  window.paypal && window.paypal.version,
                );
                console.log(
                  "[websdk-jsv5-paypal-vault-without-purchase] window.paypal:",
                  window.paypal,
                );
                renderButtons();
              },
            );
          },
        );
      },
    );
  }

  // ── 按钮渲染：vault flow 只渲染 PayPal 主按钮（Vault 不支持 Pay Later；Venmo 不参与）──
  function renderButtons() {
    window.paypal.Buttons({
      style: { layout: "vertical", color: "gold", shape: "rect" },
      fundingSource: paypal.FUNDING.PAYPAL,

      // vault flow 没有 order：用 createBillingAgreement 而非 createOrder
      createBillingAgreement: function () {
        var opts = {
          flow: "vault", // 必填：Vault flow
          billingAgreementDetails: {
            // ⚠️ API reference 用嵌套对象（官方指南示例的 billingAgreementDescription 是别名写法，见 debug-log 记录）
            description: BA_DESCRIPTION,
          },
          enableShippingAddress: true, // 允许买家在 PayPal 内确认/添加收货地址
          shippingAddressEditable: false,
          shippingAddressOverride: {
            recipientName: SHIPPING_FIRST_NAME + " " + SHIPPING_LAST_NAME,
            line1: SHIPPING_STREET_ADDRESS,
            line2: SHIPPING_EXTENDED_ADDRESS,
            city: SHIPPING_LOCALITY,
            state: SHIPPING_REGION,
            postalCode: SHIPPING_POSTAL_CODE,
            countryCode: SHIPPING_COUNTRY_CODE,
            phone: BILLING_PHONE,
          },
        };
        console.log(
          "[websdk-jsv5-paypal-vault-without-purchase] createPayment opts:",
          opts,
        );
        return paypalCheckoutInstance.createPayment(opts);
      },

      onApprove: function (data) {
        console.log(
          "[websdk-jsv5-paypal-vault-without-purchase] onApprove data:",
          data,
        );
        paypalCheckoutInstance.tokenizePayment(data, function (
          tokenizeErr,
          payload,
        ) {
          if (tokenizeErr) {
            showResult("✗ Tokenize failed: " + tokenizeErr.message, "error");
            return;
          }
          inspect("tokenizePayload", payload);
          submitVault(payload);
        });
      },

      onCancel: function (data) {
        console.log(
          "[websdk-jsv5-paypal-vault-without-purchase] PayPal vault cancelled",
          JSON.stringify(data, 0, 2),
        );
        showResult("PayPal vault cancelled", "info");
      },

      onError: function (err) {
        console.error(
          "[websdk-jsv5-paypal-vault-without-purchase] PayPal error",
          err,
        );
        showResult(
          "✗ PayPal error: " + (err.message || JSON.stringify(err)),
          "error",
        );
      },
    })
      .render("#paypal-button-container")
      .then(function () {
        console.log(
          "[websdk-jsv5-paypal-vault-without-purchase] PayPal buttons rendered",
        );
      });
  }

  // ── Vault 主流程：tokenizePayload → 服务端 paymentMethod.create（纯存储，无扣款）──
  function submitVault(payload) {
    var body = {
      nonce: payload.nonce,
      customerId: getCustomerId(),
      paymentType: payload.type, // 恒为 PayPalAccount
      // PayPal：从 payload.details 提取买家联系方式传给后端（BT-6，仅新建 customer 时覆盖）
      payerEmail: (payload.details && payload.details.email) || undefined,
      payerPhone: (payload.details && payload.details.phone) || undefined,
      payerCountry: (payload.details && payload.details.countryCode) || undefined,
    };
    console.log("[websdk-jsv5-paypal-vault-without-purchase] POST body:", body);

    fetch(DEMO.urls.vault, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
      .then(function (r) {
        return r.json();
      })
      .then(function (data) {
        inspect("vaultResponse", data.paymentMethod || data);
        if (data.error) {
          showResult("✗ " + data.error, "error");
          clearResponseData();
        } else {
          showResult(
            "✓ Vaulted · " + data.paymentType + " · token: " + data.token +
              " · customer: " + data.customerId,
            "success",
          );
          showResponseData(data.paymentMethod || data);
          document.getElementById("reset-btn").style.display = "block";
        }
      })
      .catch(function (e) {
        showResult("✗ Network error: " + e.message, "error");
      });
  }

  // ── 控件事件绑定 ──────────────────────────────────────────────────────────
  function wireControls() {
    // Customer ID 变更：无需重建任何组件（值在 submitVault 时才读取），仅打日志
    document
      .getElementById("demo-customer-id-suffix")
      .addEventListener("change", function () {
        console.log(
          "[websdk-jsv5-paypal-vault-without-purchase] customerId:",
          getCustomerId(),
        );
      });

    document.getElementById("reset-btn").addEventListener("click", function () {
      clearResponseData();
      var el = document.getElementById("result");
      el.textContent = "";
      el.className = "result-msg";
      document.getElementById("reset-btn").style.display = "none";
    });
  }

  wireControls();
  init();
})();
