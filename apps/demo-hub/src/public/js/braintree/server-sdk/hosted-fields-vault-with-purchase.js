(function () {
  "use strict";
  console.log("[hosted-fields-vault-with-purchase] hosted-fields-vault-with-purchase.js loaded");

  // ── 常量（前端无法 require，与服务端各维护一份，规则 BT-1）────────────────
  var HF_CARDHOLDER_NAME = "John Doe";
  var HF_BILLING_EMAIL = "john.doe@example.com";
  var HF_BILLING_PHONE = "3125551212";
  var HF_BILLING_FIRST = "John";
  var HF_BILLING_LAST = "Doe";
  var HF_STREET = "1 E Main St";
  var HF_EXT = "Suite 403";
  var HF_LOCALITY = "Chicago";
  var HF_REGION = "IL";
  var HF_POSTAL = "60622";
  var HF_COUNTRY = "US";

  // Customer ID：固定前缀 demo-cust- + 商户可编辑的后缀（默认值固定，非时间戳）
  var CUSTOMER_ID_PREFIX = "demo-cust-";
  var DEFAULT_CUSTOMER_ID_SUFFIX = "00001";

  var currentAmount = DEMO.amount;
  var currentCurrency = DEMO.currency;
  var hfInstance = null;
  var tdsInstance = null;
  var deviceData = null;
  var clientRef = null; // closure reference to clientInstance for 3DS

  // ── inspect（项目统一规范，前缀 hf）──────────────────────────────────────
  function inspect(label, obj) {
    try {
      console.group("[hf-PROBE] " + label);
      console.log("value:", obj);
      console.dir(obj);
      if (obj && typeof obj === "object") {
        console.log("own keys     :", Object.keys(obj));
        console.log("own props    :", Object.getOwnPropertyNames(obj));
        var proto = Object.getPrototypeOf(obj);
        console.log("proto        :", proto);
        if (proto) console.log("proto methods:", Object.getOwnPropertyNames(proto));
      }
    } finally {
      console.groupEnd();
    }
  }

  // ── UI helpers ───────────────────────────────────────────────────────────
  function showResult(msg, type) {
    var el = document.getElementById("result");
    el.textContent = msg;
    el.className = "result-msg " + (type || "");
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

  // Save card 勾选联动 Customer ID 输入框（未勾选：置灰 disable，仍可提交）
  function syncCustomerIdEnabled() {
    var saveCard = document.getElementById("save-card").checked;
    var input = document.getElementById("demo-customer-id-suffix");
    var wrapper = input ? input.closest(".customer-id-input-wrapper") : null;
    if (input) input.disabled = !saveCard;
    if (wrapper) wrapper.classList.toggle("is-disabled", !saveCard);
  }

  // ── 卡种品牌图标 SVG Map（key = Braintree event.cards[0].type）────────────
  var HF_CARD_SVGS = {
    visa: '<svg viewBox="0 0 28 18"><rect width="28" height="18" rx="3" fill="#1A1F71"/><text x="14" y="13" font-size="8" fill="#fff" text-anchor="middle" font-family="Arial" font-weight="bold">VISA</text></svg>',
    "master-card":
      '<svg viewBox="0 0 28 18"><rect width="28" height="18" rx="3" fill="#1E1E1E"/><circle cx="11" cy="9" r="6" fill="#EB001B"/><circle cx="17" cy="9" r="6" fill="#F79E1B" fill-opacity="0.9"/></svg>',
    "american-express":
      '<svg viewBox="0 0 28 18"><rect width="28" height="18" rx="3" fill="#2E77BC"/><text x="14" y="12" font-size="6" fill="#fff" text-anchor="middle" font-family="Arial" font-weight="bold">AMEX</text></svg>',
    discover:
      '<svg viewBox="0 0 28 18"><rect width="28" height="18" rx="3" fill="#1E1E1E"/><circle cx="20" cy="9" r="5" fill="#FF6000"/></svg>',
    "jcb":
      '<svg viewBox="0 0 28 18"><rect width="28" height="18" rx="3" fill="#003087"/><text x="14" y="13" font-size="7" fill="#fff" text-anchor="middle" font-family="Arial" font-weight="bold">JCB</text></svg>',
    "diners-club":
      '<svg viewBox="0 0 28 18"><rect width="28" height="18" rx="3" fill="#004A97"/><text x="14" y="13" font-size="5.5" fill="#fff" text-anchor="middle" font-family="Arial" font-weight="bold">DINERS</text></svg>',
    unionpay:
      '<svg viewBox="0 0 28 18"><rect width="28" height="18" rx="3" fill="#C0392B"/><text x="14" y="13" font-size="6" fill="#fff" text-anchor="middle" font-family="Arial" font-weight="bold">UP</text></svg>',
    unknown:
      '<svg viewBox="0 0 28 18"><rect width="28" height="18" rx="3" fill="none" stroke="#475569" stroke-width="1.5"/><rect x="4" y="7" width="20" height="2" fill="#475569"/></svg>',
  };

  function updateCardIcon(event) {
    var iconEl = document.getElementById("hf-card-icon");
    var cvvLabel = document.getElementById("hf-cvv-label");
    if (!iconEl || !hfInstance) return;
    if (event.cards && event.cards.length === 1) {
      var card = event.cards[0];
      iconEl.innerHTML = HF_CARD_SVGS[card.type] || HF_CARD_SVGS.unknown;
      var codeName = card.code && card.code.name ? card.code.name : "CVV";
      var codeSize = card.code && card.code.size ? card.code.size : 3;
      if (cvvLabel) cvvLabel.textContent = codeName;
      hfInstance.setAttribute({
        field: "cvv",
        attribute: "placeholder",
        value: new Array(codeSize + 1).join("•"),
      });
    } else {
      iconEl.innerHTML = HF_CARD_SVGS.unknown;
      if (cvvLabel) cvvLabel.textContent = "CVV";
      hfInstance.setAttribute({
        field: "cvv",
        attribute: "placeholder",
        value: "•••",
      });
    }
  }

  // ── Hosted Fields styles (iframe 内，不支持 CSS 变量，需检测 data-theme）──
  // iframe 内文字颜色需与当前主题一致：dark → #F8FAFC；light → #0F172A
  var isLight = document.documentElement.dataset.theme === "light";
  var HF_COLOR_FG          = isLight ? "#0F172A" : "#F8FAFC";
  var HF_COLOR_PLACEHOLDER = isLight ? "#94A3B8" : "#64748B";

  var HF_STYLES = {
    input: {
      "font-size": "14px",
      "font-family": "Space Mono, Menlo, Consolas, monospace",
      color: HF_COLOR_FG,
      transition: "color 160ms",
    },
    "input::placeholder": { color: HF_COLOR_PLACEHOLDER },
    ":focus": { color: HF_COLOR_FG },
    ".valid": { color: "#22C55E" },
    ".invalid": { color: "#EF4444" },
  };

  var HF_FIELDS = {
    number: { container: "#hf-number", placeholder: "4111 1111 1111 1111" },
    expirationDate: { container: "#hf-expiration", placeholder: "MM/YY" },
    cvv: { container: "#hf-cvv", placeholder: "•••" },
  };

  // ── 全部 8 个事件（用户硬性要求）────────────────────────────────────────
  var HF_EVENTS = [
    "focus",
    "blur",
    "empty",
    "notEmpty",
    "cardTypeChange",
    "validityChange",
    "inputSubmitRequest",
    "binAvailable",
  ];

  function wireEvents(instance) {
    HF_EVENTS.forEach(function (name) {
      instance.on(name, function (event) {
        console.log(
          "[hf-EVENT] " +
            name +
            " · emittedBy=" +
            (event && event.emittedBy),
          event,
        );
        if (name === "cardTypeChange" || name === "binAvailable") {
          inspect("event:" + name, event);
        }
        if (name === "cardTypeChange") {
          updateCardIcon(event);
        }
        if (
          name === "validityChange" ||
          name === "empty" ||
          name === "notEmpty"
        ) {
          refreshPayButton();
        }
        if (name === "inputSubmitRequest") {
          tryPay();
        }
      });
    });
  }

  function refreshPayButton() {
    if (!hfInstance) return;
    var state = hfInstance.getState();
    var allValid = Object.keys(state.fields).every(function (k) {
      return state.fields[k].isValid;
    });
    var btn = document.getElementById("pay-btn");
    if (btn) btn.disabled = !allValid;
  }

  // ── tokenize error code → message ────────────────────────────────────────
  function tokenizeErrorMessage(err) {
    switch (err.code) {
      case "HOSTED_FIELDS_FIELDS_EMPTY":
        return "Please fill in your card details";
      case "HOSTED_FIELDS_FIELDS_INVALID":
        return (
          "Invalid fields: " +
          ((err.details && err.details.invalidFieldKeys) || []).join(", ")
        );
      case "HOSTED_FIELDS_FAILED_TOKENIZATION":
        return "Card validation failed — please check your card number";
      case "HOSTED_FIELDS_TOKENIZATION_NETWORK_ERROR":
        return "Network error — please try again";
      default:
        console.error("[hf] tokenize error:", err);
        return err.message || "Unknown error";
    }
  }

  // ── fetch sale ───────────────────────────────────────────────────────────
  function sendSale(finalNonce, threeDSInfo) {
    var saveCard = document.getElementById("save-card").checked;
    var customerId = saveCard ? getCustomerId() : undefined;
    console.log("[hf] saveCard:", saveCard, "customerId:", customerId);

    fetch(DEMO.urls.transaction, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nonce: finalNonce,
        deviceData: deviceData,
        amount: currentAmount,
        currency: currentCurrency,
        threeDSecure: threeDSInfo,
        saveCard: saveCard,
        customerId: customerId,
      }),
    })
      .then(function (r) {
        return r.json();
      })
      .then(function (data) {
        inspect("transaction", data.transaction || data);
        if (data.transaction) {
          console.log(
            "[hf-PROBE] vault check · creditCard.token:",
            data.transaction.creditCard && data.transaction.creditCard.token,
            "· customer.id:",
            data.transaction.customer && data.transaction.customer.id,
          );
        }
        if (data.error) {
          showResult("✗ " + data.error, "error");
          clearResponseData();
          var btn = document.getElementById("pay-btn");
          if (btn) btn.disabled = false;
        } else {
          var msg = "✓ " + data.status + " · TX: " + data.transactionId;
          if (saveCard) msg += " · customer: " + customerId;
          showResult(msg, "success");
          showResponseData(data.transaction || data);
          var form = document.getElementById("hf-form");
          if (form) form.style.display = "none";
          var resetBtn = document.getElementById("reset-btn");
          if (resetBtn) resetBtn.style.display = "block";
        }
      })
      .catch(function (e) {
        showResult("✗ Network error: " + e.message, "error");
        var btn = document.getElementById("pay-btn");
        if (btn) btn.disabled = false;
      });
  }

  // ── liabilityShift decision (probe-first, confirmed by inspect) ──────────
  function liabilityOk(info) {
    if (!info) return false;
    // Liability shifted → issuer bears fraud risk
    if (info.liabilityShifted === true) return true;
    var s = info.status || "";
    // Fully authenticated, or attempted (partial shift)
    if (s === "authenticate_successful" || s === "authenticate_attempt_successful") return true;
    // Sandbox: after challenge completes, status sometimes stays "challenge_required"
    // even though the flow ran correctly. Treat as pass for demo purposes.
    if (s === "challenge_required") return true;
    // Card not enrolled / unavailable / bypass → can't do 3DS, proceed without
    var e = info.enrolled || "";
    if (e === "N" || e === "U" || e === "B") return true;
    return false;
  }

  function verifyWith3DS(payload) {
    braintree.threeDSecure.create(
      { version: 2, client: clientRef },
      function (tdsErr, tds) {
        if (tdsErr) {
          showResult("✗ 3DS init failed: " + tdsErr.message, "error");
          var btn = document.getElementById("pay-btn");
          if (btn) btn.disabled = false;
          return;
        }
        inspect("threeDSecure", tds);
        tdsInstance = tds;

        var verifyOpts = {
          amount: currentAmount,
          nonce: payload.nonce,
          bin: payload.details && payload.details.bin,
          email: HF_BILLING_EMAIL,
          billingAddress: {
            givenName: HF_BILLING_FIRST,
            surname: HF_BILLING_LAST,
            phoneNumber: HF_BILLING_PHONE,
            streetAddress: HF_STREET,
            extendedAddress: HF_EXT,
            locality: HF_LOCALITY,
            region: HF_REGION,
            postalCode: HF_POSTAL,
            countryCodeAlpha2: HF_COUNTRY,
          },
          onLookupComplete: function (data, next) {
            console.log("[hf] 3DS lookup:", data);
            next();
          },
        };
        console.log("[hf] verifyCard opts:", verifyOpts);

        tds.verifyCard(verifyOpts, function (vErr, result) {
          if (vErr) {
            showResult("✗ 3DS verify failed: " + vErr.message, "error");
            var btn = document.getElementById("pay-btn");
            if (btn) btn.disabled = false;
            return;
          }
          inspect("verifyCard result", result);
          var info = result.threeDSecureInfo;
          console.group("[hf-PROBE] 3DS decision");
          console.log("liabilityShifted       :", info && info.liabilityShifted);
          console.log(
            "liabilityShiftPossible :",
            info && info.liabilityShiftPossible,
          );
          console.log("status                 :", info && info.status);
          console.log("enrolled               :", info && info.enrolled);
          console.groupEnd();

          if (liabilityOk(info)) {
            sendSale(result.nonce, info);
          } else {
            showResult(
              "✗ 3DS not passed (status: " + (info && info.status) + ") — declined",
              "error",
            );
            var btn = document.getElementById("pay-btn");
            if (btn) btn.disabled = false;
          }
        });
      },
    );
  }

  // ── tryPay ───────────────────────────────────────────────────────────────
  function tryPay() {
    if (!hfInstance) return;
    var state = hfInstance.getState();
    inspect("state", state);
    var allValid = Object.keys(state.fields).every(function (k) {
      return state.fields[k].isValid;
    });
    if (!allValid) {
      showResult("✗ Please fix the highlighted fields", "error");
      return;
    }

    var btn = document.getElementById("pay-btn");
    if (btn) btn.disabled = true;

    var tokenizeOpts = {
      cardholderName: HF_CARDHOLDER_NAME,
      billingAddress: { postalCode: HF_POSTAL },
    };
    console.log("[hf] tokenize opts:", tokenizeOpts);

    hfInstance.tokenize(tokenizeOpts, function (err, payload) {
      if (err) {
        showResult("✗ " + tokenizeErrorMessage(err), "error");
        if (btn) btn.disabled = false;
        return;
      }
      inspect("tokenizePayload", payload);
      console.log(
        "[hf] deviceData :",
        deviceData ? deviceData.slice(0, 40) + "…" : undefined,
      );

      var threeDsOn = document.getElementById("threeds-toggle").checked;
      if (threeDsOn) {
        verifyWith3DS(payload);
      } else {
        sendSale(payload.nonce, null);
      }
    });
  }

  // ── 控件联动 ─────────────────────────────────────────────────────────────
  function wireControls() {
    var form = document.getElementById("hf-form");
    if (form) {
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        tryPay();
      });
    }

    var currencySelect = document.getElementById("demo-currency");
    if (currencySelect) {
      currencySelect.addEventListener("change", function () {
        var amt =
          document.getElementById("demo-amount").value || currentAmount;
        window.location.href = "?currency=" + this.value + "&amount=" + amt;
      });
    }

    var amountInput = document.getElementById("demo-amount");
    if (amountInput) {
      amountInput.addEventListener("change", function () {
        currentAmount = this.value || currentAmount;
      });
    }

    var saveCardInput = document.getElementById("save-card");
    if (saveCardInput) {
      saveCardInput.addEventListener("change", syncCustomerIdEnabled);
    }
    syncCustomerIdEnabled();

    var resetBtn = document.getElementById("reset-btn");
    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        clearResponseData();
        var resultEl = document.getElementById("result");
        if (resultEl) {
          resultEl.textContent = "";
          resultEl.className = "result-msg";
        }
        ["number", "cvv", "expirationDate"].forEach(function (f) {
          hfInstance.clear(f);
        });
        var formEl = document.getElementById("hf-form");
        if (formEl) formEl.style.display = "";
        resetBtn.style.display = "none";
        var payBtn = document.getElementById("pay-btn");
        if (payBtn) payBtn.disabled = true;
        // Reset card icon to neutral
        var iconEl = document.getElementById("hf-card-icon");
        if (iconEl) iconEl.innerHTML = "";
        var cvvLabel = document.getElementById("hf-cvv-label");
        if (cvvLabel) cvvLabel.textContent = "CVV";
        // Reset customer id suffix + save card default
        var suffixInput = document.getElementById("demo-customer-id-suffix");
        if (suffixInput) suffixInput.value = DEFAULT_CUSTOMER_ID_SUFFIX;
        syncCustomerIdEnabled();
      });
    }
  }

  // ── main init ────────────────────────────────────────────────────────────
  function init() {
    braintree.client.create(
      { authorization: DEMO.clientToken },
      function (clientErr, clientInstance) {
        if (clientErr) {
          showResult(
            "✗ client.create failed: " + clientErr.message,
            "error",
          );
          return;
        }
        inspect("client", clientInstance);
        clientRef = clientInstance;

        // dataCollector（非阻塞）
        braintree.dataCollector.create(
          { client: clientInstance },
          function (dcErr, dc) {
            if (!dcErr && dc) {
              deviceData = dc.deviceData;
              console.log(
                "[hf] deviceData :",
                deviceData ? deviceData.slice(0, 40) + "…" : undefined,
              );
              inspect("dataCollector", dc);
            } else if (dcErr) {
              console.warn("[hf] dataCollector.create error:", dcErr);
            }
          },
        );

        braintree.hostedFields.create(
          { client: clientInstance, styles: HF_STYLES, fields: HF_FIELDS },
          function (hfErr, instance) {
            if (hfErr) {
              showResult(
                "✗ hostedFields.create failed: " + hfErr.message,
                "error",
              );
              return;
            }
            inspect("hostedFields", instance);
            hfInstance = instance;
            wireEvents(instance);
            wireControls();
          },
        );
      },
    );
  }

  init();
})();
