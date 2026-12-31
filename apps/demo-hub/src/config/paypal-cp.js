/**
 * PayPal Connected Path (PPCP) shared helpers.
 * - Partner token（client credentials，8h 缓存）
 * - PayPal-Auth-Assertion（CP4）
 * - 通用请求头：Authorization、BN Code、PayPal-Request-ID、PayPal-Debug-Id 捕获
 * - Connected Path 订单 body 组装（CP4 / CP3 × 7 种支付方式）
 *
 * 凭证（.env）：PAYPAL_CP_CLIENT_ID / PAYPAL_CP_CLIENT_SECRET / PAYPAL_CP_BN_CODE / PAYPAL_CP_PARTNER_ID
 */
const fetch = require("node-fetch");
const crypto = require("crypto");
const C = require("./constants");

function apiBase() {
  return process.env.PAYPAL_API_BASE || "https://api-m.sandbox.paypal.com";
}

// Partner token cache: { accessToken, expiresAt }
let _partnerToken = null;

async function getPartnerToken() {
  if (_partnerToken && Date.now() < _partnerToken.expiresAt) {
    return _partnerToken.accessToken;
  }
  const clientId = process.env.PAYPAL_CP_CLIENT_ID;
  const clientSecret = process.env.PAYPAL_CP_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error("PAYPAL_CP_CLIENT_ID / PAYPAL_CP_CLIENT_SECRET not configured in .env");
  }
  const res = await fetch(`${apiBase()}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: "Basic " + Buffer.from(`${clientId}:${clientSecret}`).toString("base64"),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`PayPal partner auth failed (${res.status}): ${text}`);
  }
  const data = await res.json();
  _partnerToken = {
    accessToken: data.access_token,
    expiresAt: Date.now() + 8 * 60 * 60 * 1000,
  };
  return _partnerToken.accessToken;
}

/**
 * CP4 商户标识：PayPal-Auth-Assertion JWT（alg none）
 * base64url({"alg":"none"}) + "." + base64url({"iss": <partner client id>, "payer_id": <seller merchant id>}) + "."
 */
function buildAuthAssertion(merchantId) {
  if (!merchantId) throw new Error("merchantId required for PayPal-Auth-Assertion");
  const header = Buffer.from(JSON.stringify({ alg: "none" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({ iss: process.env.PAYPAL_CP_CLIENT_ID, payer_id: merchantId })
  ).toString("base64url");
  return `${header}.${payload}.`;
}

/**
 * 纯函数：组装 partner 请求头（便于单测）
 * 传入 merchantId 时加 PayPal-Auth-Assertion（CP4）；不传则不加（CP3）。
 */
function buildPartnerHeaders(token, { merchantId, requestId } = {}) {
  const headers = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    Prefer: "return=representation",
    "PayPal-Partner-Attribution-Id": process.env.PAYPAL_CP_BN_CODE || "",
    "PayPal-Request-ID": requestId || crypto.randomUUID(),
  };
  if (merchantId) headers["PayPal-Auth-Assertion"] = buildAuthAssertion(merchantId);
  return headers;
}

async function partnerHeaders({ merchantId } = {}) {
  const token = await getPartnerToken();
  return buildPartnerHeaders(token, { merchantId });
}

/**
 * 调用 PayPal REST API，捕获 PayPal-Debug-Id。
 * @returns {Promise<{ ok: boolean, status: number, data: object, debugId: string|null }>}
 */
async function cpRequest(path, { method = "GET", body, merchantId, extraHeaders = {} } = {}) {
  const headers = { ...(await partnerHeaders({ merchantId })), ...extraHeaders };
  const res = await fetch(`${apiBase()}${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const debugId = res.headers.get("paypal-debug-id") || null;
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch (e) {
    data = { raw: text };
  }
  return { ok: res.ok, status: res.status, data, debugId };
}

/**
 * Partner client token（浏览器用，response_type=client_token）。
 * 探针项：CP4 下是否需要在请求里带 PayPal-Auth-Assertion 待沙盒确认 —— 传 merchantId 时带上。
 * @returns {Promise<{ clientToken: string, debugId: string|null }>}
 */
async function getPartnerClientToken({ merchantId, domain } = {}) {
  const clientId = process.env.PAYPAL_CP_CLIENT_ID;
  const clientSecret = process.env.PAYPAL_CP_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error("PAYPAL_CP_CLIENT_ID / PAYPAL_CP_CLIENT_SECRET not configured in .env");
  }
  const params = new URLSearchParams({
    grant_type: "client_credentials",
    response_type: "client_token",
  });
  if (domain) params.append("domains[]", domain);
  const headers = {
    Authorization: "Basic " + Buffer.from(`${clientId}:${clientSecret}`).toString("base64"),
    "Content-Type": "application/x-www-form-urlencoded",
    "PayPal-Partner-Attribution-Id": process.env.PAYPAL_CP_BN_CODE || "",
    "PayPal-Request-ID": crypto.randomUUID(),
  };
  if (merchantId) headers["PayPal-Auth-Assertion"] = buildAuthAssertion(merchantId);
  const res = await fetch(`${apiBase()}/v1/oauth2/token`, {
    method: "POST",
    headers,
    body: params.toString(),
  });
  const debugId = res.headers.get("paypal-debug-id") || null;
  const data = await res.json();
  if (!res.ok) {
    throw new Error(
      `PayPal client_token failed (${res.status}): ${data.error_description || data.error || "unknown"}`
    );
  }
  return { clientToken: data.access_token, debugId };
}

function snakeBillingAddress(ba = {}) {
  return {
    address_line_1: ba.addressLine1 || "",
    address_line_2: ba.addressLine2 || "",
    admin_area_1: ba.adminArea1 || "",
    admin_area_2: ba.adminArea2 || "",
    postal_code: ba.postalCode || "",
    country_code: ba.countryCode || "",
  };
}

/**
 * Connected Path 订单 body（CP4 / CP3 共用，差异只在 payee）
 *
 * @param {object} opts
 * @param {string} opts.amount
 * @param {string} opts.currency
 * @param {'paypal'|'paylater'|'venmo'|'bcdc'|'acdc'|'applepay'|'googlepay'} opts.paymentMethod
 * @param {string} opts.merchantId
 * @param {'cp4'|'cp3'} opts.mode         cp3 时写入 purchase_units[0].payee.merchant_id
 * @param {string} [opts.returnUrl]       applepay / googlepay 的 experience_context 用
 * @param {string} [opts.cardholderName]  acdc
 * @param {object} [opts.billingAddress]  acdc（camelCase）
 * @param {string} [opts.scaMethod]       acdc / googlepay
 * @param {string} [opts.email]           googlepay（从 Google Pay sheet 拿到的 email）
 */
function buildConnectedOrderBody(opts) {
  const {
    amount,
    currency: requestedCurrency,
    paymentMethod,
    merchantId,
    mode,
    returnUrl,
    cardholderName,
    billingAddress,
    scaMethod,
    email,
    disbursementMode = "INSTANT",
  } = opts;

  const currency = C.SUPPORTED_CURRENCIES.includes(requestedCurrency) ? requestedCurrency : C.DEFAULT_CURRENCY;
  const purchaseUnit = {
    invoice_id: crypto.randomUUID(),
    custom_id: `connected-v5:${mode}:${merchantId}:${paymentMethod}`,
    payment_instruction: {
      disbursement_mode: disbursementMode,
      platform_fees: [{ amount: { currency_code: currency, value: C.isZeroDecimal(currency) ? "2" : "2.00" } }],
    },
  };
  if (mode === "cp3") {
    purchaseUnit.payee = { merchant_id: merchantId };
  }

  const topLevel = {};
  const sca = scaMethod || "SCA_WHEN_REQUIRED";

  if (paymentMethod === "paypal" || paymentMethod === "paylater" || paymentMethod === "bcdc") {
    // 预填买家 name / address / email / phone（PayPal 结账页与 BCDC 展开卡表单的 Billing address 预填）
    topLevel.payment_source = {
      paypal: {
        ...C.SANDBOX_BUYER,
        experience_context: C.EXPERIENCE_CONTEXT,
      },
    };
  } else if (paymentMethod === "acdc") {
    topLevel.payment_source = {
      card: {
        name: cardholderName || "",
        billing_address: snakeBillingAddress(billingAddress || C.SANDBOX_BILLING),
        experience_context: C.ACDC_EXPERIENCE_CONTEXT,
        attributes: { verification: { method: sca } },
      },
    };
  } else if (paymentMethod === "applepay") {
    topLevel.payment_source = {
      apple_pay: {
        experience_context: {
          return_url: returnUrl,
          cancel_url: returnUrl,
        },
      },
    };
  } else if (paymentMethod === "googlepay") {
    topLevel.payment_source = {
      google_pay: {
        ...(email ? { email_address: email } : {}),
        phone_number: C.SANDBOX_PHONE,
        experience_context: {
          return_url: returnUrl,
          cancel_url: returnUrl,
        },
        attributes: { verification: { method: sca } },
      },
    };
  }

  return C.buildOrderBody(amount, {
    currency,
    purchaseUnit,
    topLevel,
  });
}

module.exports = {
  API: apiBase(),
  getPartnerToken,
  buildAuthAssertion,
  buildPartnerHeaders,
  partnerHeaders,
  cpRequest,
  getPartnerClientToken,
  buildConnectedOrderBody,
};
