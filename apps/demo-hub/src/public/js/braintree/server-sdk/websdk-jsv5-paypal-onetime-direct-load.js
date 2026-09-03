(function () {
  "use strict";

  console.log("[websdk-jsv5-paypal-onetime-direct-load] websdk-jsv5-paypal-onetime-direct-load.js loaded");

  // ── 常量 ────────────────────────────────────────────────────────────────────
  // PayPal 专属配置常量（前端无法 require bt-constants，故此处单独声明）
  var PAYPAL_DISPLAY_NAME = "Cross Wen BT Store";
  // PayPal lineItems（字段与 Braintree transaction.sale lineItems 一致）
  var PP_ITEM_NAME = "Demo Product";
  var PP_ITEM_KIND = "debit";
  var PP_ITEM_QUANTITY = "1";
  var PP_ITEM_DESCRIPTION = "Braintree PayPal One-Time Demo Purchase";
  var PP_ITEM_PRODUCT_CODE = "BT-DEMO-001";
  var PP_ITEM_URL = "https://cwen5.com";

  // 收货联系人 / 地址（PayPal shippingAddressOverride）
  var SHIPPING_FIRST_NAME = "Jane";
  var SHIPPING_LAST_NAME = "Smith";
  var SHIPPING_STREET_ADDRESS = "456 Market St";
  var SHIPPING_EXTENDED_ADDRESS = "Apt 12";
  var SHIPPING_LOCALITY = "San Francisco";
  var SHIPPING_REGION = "CA";
  var SHIPPING_POSTAL_CODE = "94105";
  var SHIPPING_COUNTRY_CODE = "US";
  var BILLING_PHONE = "3125551212";

  var currentAmount = DEMO.amount;
  var currentCurrency = DEMO.currency;
  var paypalCheckoutInstance = null;

  // ── Debug probe ────────────────────────────────────────────────────────────
  function inspect(label, obj) {
    try {
      console.group("[websdk-jsv5-paypal-onetime-direct-load-PROBE] " + label);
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

  // ── waitForPayPal：script tag 引导脚本异步加载真实 SDK → 轮询等 window.paypal ──
  // （loadPayPalSDK 有 loadSDKErr 回调；手动 script tag 没有 → 轮询 + 超时模拟同等守卫）
  function waitForPayPal(callback, attempts) {
    if (window.paypal && window.paypal.Buttons) {
      console.log(
        "[websdk-jsv5-paypal-onetime-direct-load] PayPal JS SDK ready, window.paypal =",
        window.paypal,
      );
      callback();
      return;
    }
    if (!attempts) {
      console.error(
        "[websdk-jsv5-paypal-onetime-direct-load] PayPal JS SDK 加载超时 —— " +
          "检查 paypalSdkUrl（env client-id 是否正确、网络可达 paypal.com）",
      );
      showResult(
        "✗ PayPal JS SDK failed to load (timeout). Check console / env BRAINTREE_US_PAYPAL_CLIENT_ID.",
        "error",
      );
      return;
    }
    setTimeout(function () {
      waitForPayPal(callback, attempts - 1);
    }, 100);
  }

  // ── 初始化链：client → paypalCheckout → waitForPayPal → 渲染按钮 ──────────
  // （兄弟 demo 在组件创建后调 loadPayPalSDK 动态加载；本 demo script tag 已在 EJS 输出 → 直接等 window.paypal）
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
              "[websdk-jsv5-paypal-onetime-direct-load] paypalCheckout instance created",
            );
            inspect("paypalCheckoutInstance", ppInstance);
            paypalCheckoutInstance = ppInstance;

            // script tag 引导脚本异步加载真实 SDK → 轮询等待（100ms × 150 = 15s 超时）
            waitForPayPal(renderButtons, 150);
          },
        );
      },
    );
  }

  // ── 按钮渲染：不传 fundingSource，PayPal 自动渲染所有可用按钮 ─────────────
  function renderButtons() {
    window.paypal.Buttons({
      style: { layout: "vertical", color: "gold", shape: "rect" },

      createOrder: function () {
        // 每次点击时从 DOM 读取当前金额 → 金额变更无需重建组件
        currentAmount =
          document.getElementById("demo-amount").value || currentAmount;

        var opts = {
          flow: "checkout", // 必填：一次性支付
          amount: currentAmount, // 必填
          currency: currentCurrency, // 必填：与 script URL currency 一致
          intent: "capture", // 与 script URL intent 一致
          userAction: "COMMIT", // 按钮文案 "Pay Now"
          displayName: PAYPAL_DISPLAY_NAME,
          enableShippingAddress: true,
          shippingAddressEditable: false,
          shippingAddressOverride: {
            line1: SHIPPING_STREET_ADDRESS,
            line2: SHIPPING_EXTENDED_ADDRESS,
            city: SHIPPING_LOCALITY,
            state: SHIPPING_REGION,
            postalCode: SHIPPING_POSTAL_CODE,
            countryCode: SHIPPING_COUNTRY_CODE,
            recipientName: SHIPPING_FIRST_NAME + " " + SHIPPING_LAST_NAME,
            phone: BILLING_PHONE,
          },
          lineItems: [{
            name: PP_ITEM_NAME,
            kind: PP_ITEM_KIND,
            quantity: PP_ITEM_QUANTITY,
            unitAmount: currentAmount,
            description: PP_ITEM_DESCRIPTION,
            productCode: PP_ITEM_PRODUCT_CODE,
            url: PP_ITEM_URL,
          }],
          amountBreakdown: {
            itemTotal: currentAmount,
          },
        };
        console.log(
          "[websdk-jsv5-paypal-onetime-direct-load] createPayment opts:",
          opts,
        );
        return paypalCheckoutInstance.createPayment(opts);
      },

      onApprove: function (data) {
        console.log("[websdk-jsv5-paypal-onetime-direct-load] onApprove data:", data);
        paypalCheckoutInstance.tokenizePayment(data, function (
          tokenizeErr,
          payload,
        ) {
          if (tokenizeErr) {
            showResult("✗ Tokenize failed: " + tokenizeErr.message, "error");
            return;
          }
          inspect("tokenizePayload", payload);
          submitTransaction(payload);
        });
      },

      onCancel: function (data) {
        console.log(
          "[websdk-jsv5-paypal-onetime-direct-load] PayPal payment cancelled",
          JSON.stringify(data, 0, 2),
        );
        showResult("PayPal payment cancelled");
      },

      onError: function (err) {
        console.error("[websdk-jsv5-paypal-onetime-direct-load] PayPal error", err);
        showResult(
          "✗ PayPal error: " + (err.message || JSON.stringify(err)),
          "error",
        );
      },
    })
      .render("#paypal-button-container")
      .then(function () {
        console.log("[websdk-jsv5-paypal-onetime-direct-load] PayPal buttons rendered");
      });
  }

  // ── 支付主流程：tokenizePayload → 服务端 transaction.sale ────────────────
  function submitTransaction(payload) {
    var body = {
      nonce: payload.nonce,
      paymentType: payload.type,
      amount: currentAmount,
      currency: currentCurrency,
      // PayPal：从 payload.details 提取买家联系方式传给后端
      payerEmail: payload.details && payload.details.email || undefined,
      payerPhone: payload.details && payload.details.phone || undefined,
      payerCountry: payload.details && payload.details.countryCode || undefined,
    };
    console.log("[websdk-jsv5-paypal-onetime-direct-load] POST body:", body);

    fetch(DEMO.urls.transaction, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
      .then(function (r) {
        return r.json();
      })
      .then(function (data) {
        inspect("transaction", data.transaction || data);
        if (data.error) {
          showResult("✗ " + data.error, "error");
          clearResponseData();
        } else {
          showResult(
            "✓ " + data.status + " · TX: " + data.transactionId + " · PayPalAccount",
            "success",
          );
          showResponseData(data.transaction || data);
          document.getElementById("reset-btn").style.display = "block";
        }
      })
      .catch(function (e) {
        showResult("✗ Network error: " + e.message, "error");
      });
  }

  // ── 控件事件绑定 ──────────────────────────────────────────────────────────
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

    // 金额变更：仅更新变量，createOrder 每次点击时读取（无需重建组件）
    document
      .getElementById("demo-amount")
      .addEventListener("change", function () {
        currentAmount = this.value || currentAmount;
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
