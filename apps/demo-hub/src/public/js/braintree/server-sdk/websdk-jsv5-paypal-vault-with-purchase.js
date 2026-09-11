(function () {
  "use strict";

  console.log(
    "[websdk-jsv5-paypal-vault-with-purchase] websdk-jsv5-paypal-vault-with-purchase.js loaded",
  );

  // ── 常量 ────────────────────────────────────────────────────────────────────
  // PayPal 专属配置常量（前端无法 require bt-constants，故此处单独声明）
  var PAYPAL_DISPLAY_NAME = "Cross Wen BT Store";
  // PayPal lineItems（字段与 Braintree transaction.sale lineItems 一致）
  var PP_ITEM_NAME = "Demo Product";
  var PP_ITEM_KIND = "debit";
  var PP_ITEM_QUANTITY = "1";
  var PP_ITEM_DESCRIPTION =
    "Braintree PayPal Checkout with Vault Demo Purchase";
  var PP_ITEM_PRODUCT_CODE = "BT-DEMO-001";
  var PP_ITEM_URL = "https://cwen5.com";

  // Billing Agreement 描述：Checkout with Vault 弹窗内向买家展示的协议描述
  var BA_DESCRIPTION = "CWEN5 PayPal Vault Demo";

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

  // Customer ID：固定前缀 + 可编辑后缀（提交时读取，变更无需 reload）
  var CUSTOMER_ID_PREFIX = "demo-cust-";

  var currentAmount = DEMO.amount;
  var currentCurrency = DEMO.currency;
  var paypalCheckoutInstance = null;

  // ── Debug probe ────────────────────────────────────────────────────────────
  function inspect(label, obj) {
    try {
      console.group("[websdk-jsv5-paypal-vault-with-purchase-PROBE] " + label);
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

  function getCustomerId() {
    var suffix = document
      .getElementById("demo-customer-id-suffix")
      .value.trim();
    return CUSTOMER_ID_PREFIX + suffix;
  }

  // ── 初始化链：client → paypalCheckout → loadPayPalSDK → 渲染按钮 ──────────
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
              "[websdk-jsv5-paypal-vault-with-purchase] paypalCheckout instance created",
            );
            inspect("paypalCheckoutInstance", ppInstance);
            paypalCheckoutInstance = ppInstance;

            // currency / intent 必须与 createPayment 中一致
            // 注意：Checkout with Vault 不需要 vault: true（那只服务 flow: 'vault'）—— R5 待实测
            paypalCheckoutInstance.loadPayPalSDK(
              {
                currency: currentCurrency,
                intent: "capture",
                components: "buttons,messages",
                "buyer-country": "US",
                commit: true,
                // venmo / paylater / card 一并 disable：本 demo 只验证 PayPal 钱包的
                // Checkout with Vault，非钱包资金源不支持建立 Billing Agreement
                // 注意：同一资金源不能同时出现在 enable-funding 与 disable-funding
                "disable-funding":
                  "venmo,paylater,card,bancontact,blik,eps,giropay,ideal,mercadopago,mybank,p24,sepa,sofort",
              },
              function (loadSDKErr) {
                if (loadSDKErr) {
                  showResult(
                    "✗ Error loading PayPal SDK: " + loadSDKErr.message,
                    "error",
                  );
                  return;
                }
                console.log(
                  "[websdk-jsv5-paypal-vault-with-purchase] PayPal JS SDK loaded, window.paypal =",
                  window.paypal,
                );
                // R5 探针：确认 loadPayPalSDK 后加载的 SDK 版本
                console.log(
                  "[websdk-jsv5-paypal-vault-with-purchase] window.paypal.version:",
                  window.paypal && window.paypal.version,
                );
                renderButtons();
              },
            );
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
          flow: "checkout", // 必填；Checkout with Vault 仍是 checkout，不是 vault
          // ★ Checkout with Vault 的唯一开关：结账同时建立 Billing Agreement
          requestBillingAgreement: true,
          // ★ 弹窗内向买家展示的协议描述
          billingAgreementDetails: {
            description: BA_DESCRIPTION,
          },
          amount: currentAmount, // 必填
          currency: currentCurrency, // 必填：与 loadPayPalSDK 一致
          intent: "capture", // 与 loadPayPalSDK 一致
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
          lineItems: [
            {
              name: PP_ITEM_NAME,
              kind: PP_ITEM_KIND,
              quantity: PP_ITEM_QUANTITY,
              unitAmount: currentAmount,
              description: PP_ITEM_DESCRIPTION,
              productCode: PP_ITEM_PRODUCT_CODE,
              url: PP_ITEM_URL,
            },
          ],
          amountBreakdown: {
            itemTotal: currentAmount,
          },
        };
        // R2 探针：核对 requestBillingAgreement + billingAgreementDetails 是否被接受
        console.log(
          "[websdk-jsv5-paypal-vault-with-purchase] createPayment opts:",
          opts,
        );
        return paypalCheckoutInstance.createPayment(opts);
      },

      onApprove: function (data) {
        console.log(
          "[websdk-jsv5-paypal-vault-with-purchase] onApprove data:",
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
          submitTransaction(payload);
        });
      },

      onCancel: function (data) {
        console.log(
          "[websdk-jsv5-paypal-vault-with-purchase] PayPal payment cancelled",
          JSON.stringify(data, 0, 2),
        );
        showResult("PayPal payment cancelled", "info");
      },

      onError: function (err) {
        console.error(
          "[websdk-jsv5-paypal-vault-with-purchase] PayPal error",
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
          "[websdk-jsv5-paypal-vault-with-purchase] PayPal buttons rendered",
        );
      });
  }

  // ── 支付主流程：tokenizePayload → 服务端 transaction.sale（扣款 + 入库）──
  function submitTransaction(payload) {
    var body = {
      nonce: payload.nonce,
      paymentType: payload.type,
      amount: currentAmount,
      currency: currentCurrency,
      // ★ Vault 归属目标（服务端 find-first 分流）
      customerId: getCustomerId(),
      // PayPal：从 payload.details 提取买家联系方式传给后端
      payerEmail: (payload.details && payload.details.email) || undefined,
      payerPhone: (payload.details && payload.details.phone) || undefined,
      payerCountry:
        (payload.details && payload.details.countryCode) || undefined,
    };
    console.log("[websdk-jsv5-paypal-vault-with-purchase] POST body:", body);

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
        // R1 探针：Checkout with Vault 是否生效的判定字段
        if (data.transaction && data.transaction.paypal) {
          console.log(
            "[websdk-jsv5-paypal-vault-with-purchase] paypal.implicitlyVaultedPaymentMethodToken:",
            data.transaction.paypal.implicitlyVaultedPaymentMethodToken,
          );
        }
        if (data.error) {
          showResult("✗ " + data.error, "error");
          clearResponseData();
        } else {
          showResult(
            "✓ " +
              data.status +
              " · TX: " +
              data.transactionId +
              " · customer: " +
              body.customerId +
              " · PayPalAccount",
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

    // Customer ID 变更：仅打印，提交时读取（clientToken 不带 customerId，无需 reload）
    document
      .getElementById("demo-customer-id-suffix")
      .addEventListener("change", function () {
        console.log(
          "[websdk-jsv5-paypal-vault-with-purchase] customerId:",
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
