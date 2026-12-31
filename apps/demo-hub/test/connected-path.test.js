/**
 * Connected Path (connected-v5) 单元测试
 * 运行：cd apps/demo-hub && npm test
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

process.env.PAYPAL_CP_CLIENT_ID = "partner-client-id";
process.env.PAYPAL_CP_CLIENT_SECRET = "partner-secret";
process.env.PAYPAL_CP_BN_CODE = "PARTNER_BN_CODE";
process.env.PAYPAL_CP_PARTNER_ID = "PARTNER_MERCHANT_ID";
// products.js 在 require 时创建 Supabase client，测试环境给占位值（不发请求）
process.env.SUPABASE_URL = process.env.SUPABASE_URL || "http://localhost:54321";
process.env.SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY || "test-service-key";

const cp = require("../src/config/paypal-cp");
const merchants = require("../src/config/connected-merchants");
const onboarding = require("../src/routes/paypal/connected-v5/onboarding");

function decodeBase64Url(s) {
  return Buffer.from(s, "base64url").toString("utf-8");
}

test("buildAuthAssertion: 三段、末尾为点、字段正确", () => {
  const assertion = cp.buildAuthAssertion("ABCDEFGHIJKLM");
  const parts = assertion.split(".");
  assert.equal(parts.length, 3);
  assert.equal(parts[2], "");
  assert.equal(decodeBase64Url(parts[0]), JSON.stringify({ alg: "none" }));
  assert.deepEqual(JSON.parse(decodeBase64Url(parts[1])), {
    iss: "partner-client-id",
    payer_id: "ABCDEFGHIJKLM",
  });
  assert.ok(!/[+/=]/.test(parts[0] + parts[1]), "must be base64url without padding");
});

test("buildAuthAssertion: 缺少 merchantId 抛错", () => {
  assert.throws(() => cp.buildAuthAssertion(""));
});

test("buildPartnerHeaders: 带 BN Code、Request-ID 和 Auth-Assertion", () => {
  const h = cp.buildPartnerHeaders("tok", { merchantId: "M1", requestId: "req-1" });
  assert.equal(h.Authorization, "Bearer tok");
  assert.equal(h["PayPal-Partner-Attribution-Id"], "PARTNER_BN_CODE");
  assert.equal(h["PayPal-Request-ID"], "req-1");
  assert.equal(h["PayPal-Auth-Assertion"], cp.buildAuthAssertion("M1"));
  assert.equal(h["Content-Type"], "application/json");
});

test("buildPartnerHeaders: 不传 merchantId 时没有 Auth-Assertion（CP3）", () => {
  const h = cp.buildPartnerHeaders("tok", { requestId: "req-2" });
  assert.equal(h["PayPal-Auth-Assertion"], undefined);
  assert.equal(h["PayPal-Partner-Attribution-Id"], "PARTNER_BN_CODE");
});

test("buildConnectedOrderBody: CP4 + paypal 无 payee，带 payment_source.paypal 预填买家 name/address", () => {
  const body = cp.buildConnectedOrderBody({
    amount: "100.00",
    currency: "USD",
    paymentMethod: "paypal",
    merchantId: "M1",
    mode: "cp4",
  });
  assert.equal(body.intent, "CAPTURE");
  assert.equal(body.purchase_units[0].amount.value, "100.00");
  assert.deepEqual(body.purchase_units[0].payment_instruction, { disbursement_mode: "INSTANT", platform_fees: [{ amount: { currency_code: "USD", value: "2.00" } }] });
  assert.equal(body.purchase_units[0].payee, undefined);
  assert.equal(body.purchase_units[0].items[0].name, "Monkey Toy");
  assert.equal(body.payment_source.paypal.email_address, "cwenup@personal.com");
  assert.deepEqual(body.payment_source.paypal.name, { given_name: "Cross", surname: "Wen" });
  assert.equal(body.payment_source.paypal.address.address_line_1, "123 Townsend St");
  assert.equal(body.payment_source.paypal.address.postal_code, "94107");
  assert.ok(body.payment_source.paypal.phone.phone_number.national_number);
  assert.ok(body.payment_source.paypal.experience_context.brand_name);
});

test("buildConnectedOrderBody: paylater / bcdc 同样带 payment_source.paypal；venmo 不带", () => {
  for (const method of ["paylater", "bcdc"]) {
    const b = cp.buildConnectedOrderBody({
      amount: "10.00",
      currency: "USD",
      paymentMethod: method,
      merchantId: "M1",
      mode: "cp4",
    });
    assert.equal(b.payment_source.paypal.name.surname, "Wen", method);
    assert.equal(b.payment_source.paypal.address.postal_code, "94107", method);
  }
  const venmo = cp.buildConnectedOrderBody({
    amount: "10.00",
    currency: "USD",
    paymentMethod: "venmo",
    merchantId: "M1",
    mode: "cp4",
  });
  assert.equal(venmo.payment_source, undefined);
});

test("buildConnectedOrderBody: CP3 带 payee.merchant_id", () => {
  const body = cp.buildConnectedOrderBody({
    amount: "100.00",
    currency: "USD",
    paymentMethod: "paypal",
    merchantId: "M1",
    mode: "cp3",
  });
  assert.deepEqual(body.purchase_units[0].payee, { merchant_id: "M1" });
});

test("buildConnectedOrderBody: CP3/CP4 的各支付方式生成唯一 UUID invoice_id 和可追踪 custom_id", () => {
  const ids = new Set();
  const merchantId = "FD4CEYUDB2QD2";
  for (const mode of ["cp3", "cp4"]) {
    for (const paymentMethod of ["paypal", "paylater", "venmo", "bcdc", "acdc", "applepay", "googlepay"]) {
      const opts = { amount: "100.00", currency: "USD", mode, merchantId, paymentMethod };
      for (let i = 0; i < 2; i++) {
        const unit = cp.buildConnectedOrderBody(opts).purchase_units[0];
        assert.match(unit.invoice_id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
        assert.equal(ids.has(unit.invoice_id), false);
        ids.add(unit.invoice_id);
        assert.equal(unit.custom_id, `connected-v5:${mode}:${merchantId}:${paymentMethod}`);
        assert.deepEqual(unit.payment_instruction, { disbursement_mode: "INSTANT", platform_fees: [{ amount: { currency_code: "USD", value: "2.00" } }] });
        const delayed = cp.buildConnectedOrderBody({ ...opts, disbursementMode: "DELAYED" }).purchase_units[0];
        assert.equal(delayed.payment_instruction.disbursement_mode, "DELAYED");
      }
    }
  }
});

test("platform fee follows every supported order currency and uses correct precision", () => {
  const C = require("../src/config/constants");
  for (const mode of ["cp3", "cp4"]) {
    for (const currency of C.SUPPORTED_CURRENCIES) {
      const unit = cp.buildConnectedOrderBody({ amount: "100", currency, mode, merchantId: "M1", paymentMethod: "paypal" }).purchase_units[0];
      assert.equal(unit.amount.currency_code, currency);
      assert.deepEqual(unit.payment_instruction.platform_fees, [{ amount: { currency_code: currency, value: C.isZeroDecimal(currency) ? "2" : "2.00" } }]);
    }
  }
});

test("buildConnectedOrderBody: acdc 带 payment_source.card", () => {
  const body = cp.buildConnectedOrderBody({
    amount: "10.00",
    currency: "USD",
    paymentMethod: "acdc",
    merchantId: "M1",
    mode: "cp4",
    cardholderName: "Cross Wen",
    billingAddress: { addressLine1: "123 Townsend St", postalCode: "94107", countryCode: "US" },
    scaMethod: "SCA_WHEN_REQUIRED",
  });
  assert.equal(body.payment_source.card.name, "Cross Wen");
  assert.equal(body.payment_source.card.billing_address.address_line_1, "123 Townsend St");
  assert.equal(body.payment_source.card.attributes.verification.method, "SCA_WHEN_REQUIRED");
  assert.ok(body.payment_source.card.experience_context.return_url);
});

test("buildConnectedOrderBody: applepay 带 apple_pay.experience_context", () => {
  const body = cp.buildConnectedOrderBody({
    amount: "10.00",
    currency: "USD",
    paymentMethod: "applepay",
    merchantId: "M1",
    mode: "cp4",
    returnUrl: "https://pp.cwen5.com/paypal/connected-v5/checkout-cp4",
  });
  assert.equal(
    body.payment_source.apple_pay.experience_context.return_url,
    "https://pp.cwen5.com/paypal/connected-v5/checkout-cp4"
  );
  assert.equal(
    body.payment_source.apple_pay.experience_context.cancel_url,
    "https://pp.cwen5.com/paypal/connected-v5/checkout-cp4"
  );
});

test("buildConnectedOrderBody: googlepay 带 phone_number 和可选 email", () => {
  const body = cp.buildConnectedOrderBody({
    amount: "10.00",
    currency: "USD",
    paymentMethod: "googlepay",
    merchantId: "M1",
    mode: "cp4",
    returnUrl: "https://pp.cwen5.com/paypal/connected-v5/checkout-cp4",
    email: "buyer@example.com",
    scaMethod: "SCA_WHEN_REQUIRED",
  });
  assert.ok(body.payment_source.google_pay.phone_number.national_number);
  assert.equal(body.payment_source.google_pay.email_address, "buyer@example.com");
  assert.equal(body.payment_source.google_pay.attributes.verification.method, "SCA_WHEN_REQUIRED");
  assert.ok(body.payment_source.google_pay.experience_context.return_url);
});

test("connected-merchants: 空/不存在文件返回 []", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cp-merchants-"));
  process.env.CONNECTED_MERCHANTS_FILE = path.join(dir, "connected-merchants.json");
  assert.deepEqual(await merchants.list(), []);
});

test("connected-merchants: upsert 新增 / 保留 created_at / 更新 status / 非法 JSON 容错", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cp-merchants-"));
  const file = path.join(dir, "connected-merchants.json");
  process.env.CONNECTED_MERCHANTS_FILE = file;

  const created = await merchants.upsertByTrackingId({ tracking_id: "t-1", status: "pending" });
  assert.equal(created.status, "pending");
  assert.equal(created.merchant_id, null);
  assert.ok(created.created_at);
  assert.equal(created.updated_at, created.created_at);

  await new Promise((r) => setTimeout(r, 5));
  const updated = await merchants.updateByTrackingId("t-1", {
    status: "ready",
    merchant_id: "M1",
    payments_receivable: true,
    primary_email_confirmed: true,
    products: [{ name: "PPCP" }],
    capabilities: [],
  });
  assert.equal(updated.status, "ready");
  assert.equal(updated.merchant_id, "M1");
  assert.equal(updated.created_at, created.created_at);
  assert.notEqual(updated.updated_at, updated.created_at);

  assert.equal((await merchants.list()).length, 1);
  assert.equal((await merchants.findByTrackingId("t-1")).merchant_id, "M1");
  assert.equal((await merchants.findByMerchantId("M1")).tracking_id, "t-1");
  assert.equal(await merchants.findByTrackingId("nope"), null);

  fs.writeFileSync(file, "{ not valid json", "utf-8");
  assert.deepEqual(await merchants.list(), []);
});

test("onboarding.extractMerchantId: 兼容常见响应形状", () => {
  assert.equal(onboarding.extractMerchantId({ merchant_id: "A" }), "A");
  assert.equal(
    onboarding.extractMerchantId({ merchant_integrations: [{ merchant_id: "B" }] }),
    "B"
  );
  assert.equal(onboarding.extractMerchantId([{ merchant_id: "C" }]), "C");
  assert.equal(onboarding.extractMerchantId({}), null);
  assert.equal(onboarding.extractMerchantId(null), null);
});

test("onboarding.extractReferralDetails: 保存 action token 与 self ID，保留 base64 字符", () => {
  const action = "https://www.sandbox.paypal.com/bizsignup/partner/entry?referralToken=YWJj+%2F%3D";
  const result = onboarding.extractReferralDetails({ links: [
    { rel: "action_url", href: action },
    { rel: "self", href: "https://api-m.sandbox.paypal.com/v2/customer/partner-referrals/QUJD%2B%2F%3D" },
  ] });
  assert.deepEqual(result, { action_url: action, referral_token: "YWJj+/=", partner_referral_id: "QUJD+/=" });
  assert.equal(onboarding.extractReferralDetails({ links: [{ rel: "action_url", href: "https://www.sandbox.paypal.com/signup?token=dGVzdA==" }] }).referral_token, "dGVzdA==");
  assert.deepEqual(onboarding.extractReferralDetails({}), { action_url: null, referral_token: null, partner_referral_id: null });
});

test("connected-merchants: referral identifiers survive JSON writes and merchant status refresh", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cp-referral-"));
  const file = path.join(dir, "connected-merchants.json");
  process.env.CONNECTED_MERCHANTS_FILE = file;
  await merchants.upsertByTrackingId({ tracking_id: "referral-test", referral_token: "first-token", partner_referral_id: "first-id" });
  await merchants.updateByTrackingId("referral-test", { merchant_id: "M1", status: "ready" });
  await merchants.upsertByTrackingId({ tracking_id: "referral-test", referral_token: "second-token", partner_referral_id: "second-id" });
  const record = JSON.parse(fs.readFileSync(file, "utf8"))[0];
  assert.equal(record.referral_token, "second-token");
  assert.equal(record.partner_referral_id, "second-id");
  assert.equal(record.merchant_id, "M1");
  assert.equal(record.status, "ready");
});

test("onboarding.deriveStatus: 两个布尔都为 true 才是 ready", () => {
  assert.equal(
    onboarding.deriveStatus({ payments_receivable: true, primary_email_confirmed: true }),
    "ready"
  );
  assert.equal(
    onboarding.deriveStatus({ payments_receivable: true, primary_email_confirmed: false }),
    "not_ready"
  );
  assert.equal(onboarding.deriveStatus({}), "not_ready");
});

test("onboarding.buildReferralBody: 固定字段 + 可选预填", () => {
  const body = onboarding.buildReferralBody(
    { tracking_id: "t-1", email_address: "a@b.com", country: "US", business_name: "Demo Shop" },
    "https://pp.cwen5.com/paypal/connected-v5/onboarding"
  );
  assert.equal(body.tracking_id, "t-1");
  assert.equal(
    body.partner_config_override.return_url,
    "https://pp.cwen5.com/paypal/connected-v5/onboarding"
  );
  assert.equal(body.operations[0].operation, "API_INTEGRATION");
  const rest = body.operations[0].api_integration_preference.rest_api_integration;
  assert.equal(rest.integration_method, "PAYPAL");
  assert.equal(rest.integration_type, "THIRD_PARTY");
  assert.deepEqual(rest.third_party_details.features, ["PAYMENT", "REFUND", "PARTNER_FEE"]);
  assert.deepEqual(body.products, ["EXPRESS_CHECKOUT"]);
  assert.deepEqual(body.legal_consents, [{ type: "SHARE_DATA_CONSENT", granted: true }]);
  assert.equal(body.email_address, "a@b.com");
  assert.equal(body.business_entity.business_name, "Demo Shop");
  assert.equal(body.business_entity.address.country_code, "US");

  const minimal = onboarding.buildReferralBody({ tracking_id: "t-2" }, "https://x/return");
  assert.deepEqual(minimal.products, ["EXPRESS_CHECKOUT"]);
  assert.deepEqual(onboarding.buildReferralBody({ tracking_id: "t-3", products: ["PAYMENT_METHODS", "PPCP"] }, "https://x/return").products, ["PAYMENT_METHODS", "PPCP"]);
  assert.deepEqual(onboarding.buildReferralBody({ tracking_id: "t-delay", delayedDisbursement: true }, "https://x/return").operations[0].api_integration_preference.rest_api_integration.third_party_details.features, ["PAYMENT", "REFUND", "PARTNER_FEE", "DELAY_FUNDS_DISBURSEMENT"]);
  assert.equal(minimal.email_address, undefined);
  assert.equal(minimal.business_entity, undefined);
});

test("onboarding.reconcileReturnMerchant: return 页按 tracking_id / merchantId 匹配或创建本地记录", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cp-return-"));
  process.env.CONNECTED_MERCHANTS_FILE = path.join(dir, "connected-merchants.json");

  // 1) tracking_id 命中已有 pending 记录 + merchantIdInPayPal → 更新 merchant_id
  await merchants.upsertByTrackingId({ tracking_id: "rt-1", status: "pending" });
  const r1 = await onboarding.reconcileReturnMerchant({
    tracking_id: "rt-1",
    merchantIdInPayPal: "M1",
  });
  assert.equal(r1.created, false);
  assert.equal(r1.record.tracking_id, "rt-1");
  assert.equal(r1.record.merchant_id, "M1");
  assert.equal(r1.record.status, "pending");

  // 2) tracking_id 本地没有记录 → 新建 pending 记录（带 merchant_id）
  const r2 = await onboarding.reconcileReturnMerchant({
    tracking_id: "rt-2",
    merchantId: "M2",
  });
  assert.equal(r2.created, true);
  assert.equal(r2.record.merchant_id, "M2");
  assert.equal(r2.record.status, "pending");

  // 3) 只有 merchantId → 按 merchant_id 匹配已有记录
  const r3 = await onboarding.reconcileReturnMerchant({ merchantIdInPayPal: "M1" });
  assert.equal(r3.created, false);
  assert.equal(r3.record.tracking_id, "rt-1");

  // 4) 完全未知 → null
  const r4 = await onboarding.reconcileReturnMerchant({ merchantIdInPayPal: "NOPE" });
  assert.equal(r4.record, null);
});
