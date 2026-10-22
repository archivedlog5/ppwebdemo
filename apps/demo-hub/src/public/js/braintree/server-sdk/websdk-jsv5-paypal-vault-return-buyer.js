(function () {
  "use strict";

  console.log(
    "[websdk-jsv5-paypal-vault-return-buyer] websdk-jsv5-paypal-vault-return-buyer.js loaded",
  );

  // ── 常量（浏览器端无法 require bt-constants，单独声明；与服务端各维护一份，BT-1 / 规则 8）──
  var PAYPAL_DISPLAY_NAME = "Cross Wen BT Store";
  var PP_ITEM_NAME = "Demo Product";
  var PP_ITEM_KIND = "debit";
  var PP_ITEM_QUANTITY = "1";
  var PP_ITEM_DESCRIPTION = "Braintree PayPal Returning Buyer Demo Purchase";
  var PP_ITEM_PRODUCT_CODE = "BT-DEMO-001";
  var PP_ITEM_URL = "https://cwen5.com";

  // 收货地址（shippingAddressOverride）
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
  // 捕获买家在 PayPal 弹窗里实际批准（createPayment）的金额/币种；
  // submitTransaction 只使用这一份，避免弹窗打开后改 input 导致扣款金额不一致。
  var pendingAmount = null;
  var pendingCurrency = null;
  var paypalCheckoutInstance = null;

  console.log(
    "[websdk-jsv5-paypal-vault-return-buyer] returningBuyer:",
    DEMO.returningBuyer,
    "customerId:",
    DEMO.customerId,
    "customerEmail:",
    DEMO.customerEmail || "(none)",
  );

  // ── Debug probe ────────────────────────────────────────────────────────────
  function inspect(label, obj) {
    try {
      console.group(
        "[websdk-jsv5-paypal-vault-return-buyer-PROBE] " + label,
      );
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

  function clearResult() {
    clearResponseData();
    var el = document.getElementById("result");
    el.textContent = "";
    el.className = "result-msg";
    var resetBtn = document.getElementById("reset-btn");
    if (resetBtn) resetBtn.style.display = "none";
  }

  function setAmountLocked(locked) {
    var input = document.getElementById("demo-amount");
    if (input) input.disabled = locked;
  }

  // ── 探针：确认 autoSetDataUserIdToken 是否真的注入了 data-user-id-token ──
  function probePayPalScript() {
    var scripts = document.querySelectorAll('script[src*="paypal.com/sdk/js"]');
    var s = scripts[scripts.length - 1];
    if (!s) {
      console.log(
        "[websdk-jsv5-paypal-vault-return-buyer] PayPal SDK script not found",
      );
      return;
    }
    var token = s.getAttribute("data-user-id-token");
    console.group(
      "[websdk-jsv5-paypal-vault-return-buyer-PROBE] PayPal SDK script",
    );
    console.log("src:", s.src);
    console.log(
      "data-user-id-token:",
      token ? token.slice(0, 12) + "…" : null,
    );
    console.log("data-page-type:", s.getAttribute("data-page-type"));
    console.groupEnd();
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
          {
            client: clientInstance,
            // Returning customer 的关键：Braintree 自动给 PayPal SDK 注入
            // data-user-id-token，从而启用 view/edit FI flow（Change payment method）。
            // 仅在确认有 vaulted PayPal 时为 true；否则退化为普通 one-time。
            autoSetDataUserIdToken: DEMO.returningBuyer === true,
          },
          function (paypalCheckoutErr, ppInstance) {
            if (paypalCheckoutErr) {
              showResult(
                "✗ Error creating PayPal Checkout: " +
                  paypalCheckoutErr.message,
                "error",
              );
              return;
            }

            console.log(
              "[websdk-jsv5-paypal-vault-return-buyer] paypalCheckout instance created",
            );
            inspect("paypalCheckoutInstance", ppInstance);
            paypalCheckoutInstance = ppInstance;

            // currency / intent 必须与 createPayment 中一致
            ppInstance.loadPayPalSDK(
              {
                currency: currentCurrency,
                intent: "capture",
                components: "buttons",
                "buyer-country": "US",
                commit: true,
                // 只保留 PayPal 钱包：禁用 Venmo / Pay Later / 卡 + 欧陆本地 APM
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
                  "[websdk-jsv5-paypal-vault-return-buyer] PayPal JS SDK loaded, window.paypal =",
                  window.paypal,
                );
                console.log(
                  "[websdk-jsv5-paypal-vault-return-buyer] window.paypal.version:",
                  window.paypal && window.paypal.version,
                );
                probePayPalScript();
                renderButtons();
              },
            );
          },
        );
      },
    );
  }

  // ── 按钮渲染：只渲染 PayPal 钱包按钮 ─────────────────────────────────────
  function renderButtons() {
    window.paypal
      .Buttons({
        style: { layout: "vertical", color: "gold", shape: "rect" },

        // returning-customer 的 Change payment method 链接由 PayPal 弹窗内部决定，
        // 不在我们页面上；这里只保证渲染的是 PayPal 钱包按钮。
        fundingSource: window.paypal.FUNDING.PAYPAL,

        createOrder: function () {
          // 每次点击时从 DOM 读取当前金额 → 金额变更无需重建按钮
          var rawAmount =
            document.getElementById("demo-amount").value || currentAmount;
          var parsedAmount = parseFloat(rawAmount);
          if (!isFinite(parsedAmount) || parsedAmount <= 0) {
            showResult("✗ Please enter a valid amount", "error");
            return Promise.reject(new Error("invalid amount"));
          }

          currentAmount = parsedAmount.toFixed(2);
          var amountInput = document.getElementById("demo-amount");
          if (amountInput) amountInput.value = currentAmount;
          // ★ 锁定本次支付金额/币种：PayPal 弹窗按此金额创建，
          //   submitTransaction 必须使用同一份值，不能再读 live 变量。
          pendingAmount = currentAmount;
          pendingCurrency = currentCurrency;
          setAmountLocked(true);
          clearResult();

          var opts = {
            flow: "checkout", // 必填：One-time Payments flow（不是 'vault'）
            amount: pendingAmount, // 必填
            currency: pendingCurrency, // 必填：与 loadPayPalSDK 一致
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
                unitAmount: pendingAmount,
                description: PP_ITEM_DESCRIPTION,
                productCode: PP_ITEM_PRODUCT_CODE,
                url: PP_ITEM_URL,
              },
            ],
            amountBreakdown: {
              itemTotal: pendingAmount,
            },
          };
          console.log(
            "[websdk-jsv5-paypal-vault-return-buyer] createPayment opts:",
            opts,
          );
          return paypalCheckoutInstance.createPayment(opts);
        },

        onApprove: function (data) {
          console.log(
            "[websdk-jsv5-paypal-vault-return-buyer] onApprove data:",
            data,
          );
          paypalCheckoutInstance.tokenizePayment(
            data,
            function (tokenizeErr, payload) {
              if (tokenizeErr) {
                setAmountLocked(false);
                clearResult();
                showResult(
                  "✗ Tokenize failed: " + tokenizeErr.message,
                  "error",
                );
                return;
              }
              inspect("tokenizePayload", payload);
              submitTransaction(payload);
            },
          );
        },

        onCancel: function (data) {
          console.log(
            "[websdk-jsv5-paypal-vault-return-buyer] PayPal payment cancelled",
            JSON.stringify(data, 0, 2),
          );
          setAmountLocked(false);
          clearResult();
          showResult("PayPal payment cancelled", "info");
        },

        onError: function (err) {
          console.error(
            "[websdk-jsv5-paypal-vault-return-buyer] PayPal error",
            err,
          );
          setAmountLocked(false);
          clearResult();
          showResult(
            "✗ PayPal error: " + (err.message || JSON.stringify(err)),
            "error",
          );
        },
      })
      .render("#paypal-button-container")
      .then(function () {
        console.log(
          "[websdk-jsv5-paypal-vault-return-buyer] PayPal buttons rendered",
        );
      })
      .catch(function (err) {
        setAmountLocked(false);
        showResult(
          "✗ Failed to render PayPal button: " +
            (err.message || JSON.stringify(err)),
          "error",
        );
      });
  }

  // ── 支付主流程：tokenizePayload → 服务端 transaction.sale ────────────────
  function submitTransaction(payload) {
    // 使用 createOrder 时捕获的 approved 金额/币种；不读 live 变量
    var amountToCharge = pendingAmount || currentAmount;
    var currencyToCharge = pendingCurrency || currentCurrency;

    clearResult();

    var body = {
      nonce: payload.nonce,
      paymentType: payload.type, // 恒为 PayPalAccount
      amount: amountToCharge,
      currency: currencyToCharge,
      // PayPal：从 payload.details 提取买家联系方式传给后端（BT-6）
      payerEmail: (payload.details && payload.details.email) || undefined,
      payerPhone: (payload.details && payload.details.phone) || undefined,
      payerCountry: (payload.details && payload.details.countryCode) || undefined,
    };
    console.log(
      "[websdk-jsv5-paypal-vault-return-buyer] POST body:",
      body,
    );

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
        if (data.transaction && data.transaction.paypal) {
          console.log(
            "[websdk-jsv5-paypal-vault-return-buyer] paypal payerId:",
            data.transaction.paypal.payerId,
            "paymentStatus:",
            data.transaction.paypal.paymentStatus,
          );
        }
        if (data.error) {
          clearResult();
          showResult("✗ " + data.error, "error");
        } else {
          var payerId =
            data.transaction &&
            data.transaction.paypal &&
            data.transaction.paypal.payerId;
          var buyerLabel = DEMO.returningBuyer
            ? " · Returning buyer: " + DEMO.customerId
            : "";
          showResult(
            "✓ " +
              data.status +
              " · TX: " +
              data.transactionId +
              buyerLabel +
              (payerId ? " · Payer: " + payerId : ""),
            "success",
          );
          showResponseData(data.transaction || data);
          document.getElementById("reset-btn").style.display = "block";
        }
      })
      .catch(function (e) {
        clearResult();
        showResult("✗ Network error: " + e.message, "error");
      })
      .finally(function () {
        setAmountLocked(false);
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
          "?currency=" +
          encodeURIComponent(newCurrency) +
          "&amount=" +
          encodeURIComponent(newAmount);
      });

    // 金额变更：仅更新变量，createOrder 每次点击时读取（无需重建组件）
    document
      .getElementById("demo-amount")
      .addEventListener("change", function () {
        currentAmount = this.value || currentAmount;
      });

    document.getElementById("reset-btn").addEventListener("click", function () {
      clearResult();
    });
  }

  wireControls();
  init();
})();
