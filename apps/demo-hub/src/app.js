require("dotenv").config();
const express = require("express");
///
const https = require("https");
const fs = require("fs");
///
const path = require("path");
const { loadProductConfig } = require("./config/products");
const { TEST_DOMAINS } = require("./config/connected-applepay-domains");

const app = express();

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(express.urlencoded({ extended: true }));
// PayPal Sandbox association file must be served directly before hostname redirects.
app.get('/.well-known/apple-developer-merchantid-domain-association', (req, res, next) => {
  if (req.hostname !== 'pp.cwen5.com' && !TEST_DOMAINS.includes(req.hostname)) return next();
  res.type('application/octet-stream').sendFile(path.join(__dirname, '../.well-known/apple-developer-merchantid-domain-association'), { dotfiles: 'allow' });
});
app.use(express.static(path.join(__dirname, "public")));

const v5 = "/paypal/jssdk-v5";
// ── Webhook listener (must be before express.json to get raw body) ──────
app.use("/paypal/jssdk-v5/webhook-listener", express.raw({ type: "application/json" }));
app.use(v5, require("./routes/paypal/jssdk-v5/webhook-listener"));

app.use(express.json());

// ── Hostname-based routing ───────────────────────────────────────────
// pp.cwen5.com   → PayPal demos only
// bt.cwen5.com   → Braintree demos only
// demo.cwen5.com → home page (all demos listed)
// localhost/*    → unrestricted (dev)
app.use(function (req, res, next) {
  const host = req.hostname
  const p    = req.path
  function isAsset(p) {
    return p.startsWith('/css/') || p.startsWith('/js/') || p.startsWith('/img/') || p.startsWith('/favicon')
  }

  // Merchant hosts are only for a selected Connected-v5 checkout and its API calls.
  if (TEST_DOMAINS.includes(host)) {
    const selectedCheckout = /^\/paypal\/connected-v5\/checkout-cp[34]\/?$/.test(p) &&
      typeof req.query.merchantId === 'string' && req.query.merchantId
    if (selectedCheckout || p.startsWith('/paypal/connected-v5/api/') || isAsset(p)) return next()
    if (p.startsWith('/paypal/')) return res.redirect(302, 'https://pp.cwen5.com' + req.originalUrl)
    return res.redirect(302, 'https://demo.cwen5.com/')
  }

  // pp.cwen5.com → 只服务 PayPal + 静态资源
  if (host === 'pp.cwen5.com') {
    if (!p.startsWith('/paypal') && !isAsset(p)) return res.redirect(302, 'https://demo.cwen5.com/')
    return next()
  }

  // bt.cwen5.com → 只服务 Braintree + 静态资源
  if (host === 'bt.cwen5.com') {
    if (!p.startsWith('/braintree') && !isAsset(p)) return res.redirect(302, 'https://demo.cwen5.com/')
    return next()
  }

  // demo.cwen5.com → 首页；点击 demo 跳到对应子域名
  if (host === 'demo.cwen5.com') {
    if (p.startsWith('/paypal'))    return res.redirect(302, 'https://pp.cwen5.com' + req.originalUrl)
    if (p.startsWith('/braintree')) return res.redirect(302, 'https://bt.cwen5.com' + req.originalUrl)
    return next()
  }

  // localhost / 其他 → 不限制（本地开发）
  next()
})

// ── Routes ──────────────────────────────────────────────────────────
app.use("/", require("./routes/index"));

app.use(v5, require("./routes/paypal/jssdk-v5/spb-ecm"));
app.use(v5, require("./routes/paypal/jssdk-v5/spb-ecs"));
app.use(v5, require("./routes/paypal/jssdk-v5/buttons"));
app.use(v5, require("./routes/paypal/jssdk-v5/acdc"));
app.use(v5, require("./routes/paypal/jssdk-v5/applepay-ecm"));
app.use(v5, require("./routes/paypal/jssdk-v5/applepay-ecs"));
app.use(v5, require("./routes/paypal/jssdk-v5/googlepay-ecm"));
app.use(v5, require("./routes/paypal/jssdk-v5/googlepay-ecs"));
app.use(v5, require("./routes/paypal/jssdk-v5/vault-paypal-with-purchase"));
app.use(v5, require("./routes/paypal/jssdk-v5/vault-paypal-setup-only"));
app.use(v5, require("./routes/paypal/jssdk-v5/vault-acdc-with-purchase"));
app.use(v5, require("./routes/paypal/jssdk-v5/vault-acdc-setup-only"));
app.use(v5, require("./routes/paypal/jssdk-v5/vault-applepay-with-purchase"));
app.use(v5, require("./routes/paypal/jssdk-v5/vault-return"));
app.use(v5, require("./routes/paypal/jssdk-v5/plm-div"));
app.use(v5, require("./routes/paypal/jssdk-v5/plm-js"));
app.use(v5, require("./routes/paypal/jssdk-v5/fastlane-pui"));
app.use(v5, require("./routes/paypal/jssdk-v5/fastlane-fp"));
app.use(v5, require("./routes/paypal/jssdk-v5/shipping-module"));
app.use(v5, require("./routes/paypal/jssdk-v5/contact-module"));
app.use(v5, require("./routes/paypal/jssdk-v5/apm-jssdk"));
app.use(v5, require("./routes/paypal/jssdk-v5/apm-ordersv2"));
app.use(v5, require("./routes/paypal/jssdk-v5/webhook-display"));

// ── PayPal JSSDK v6 ──────────────────────────────────────────────────────────
const v6 = '/paypal/jssdk-v6'
app.use(v6, require('./routes/paypal/jssdk-v6/paypal-ecm'));
app.use(v6, require('./routes/paypal/jssdk-v6/paypal-ecs'));
app.use(v6, require('./routes/paypal/jssdk-v6/paylater-ecm'));
app.use(v6, require('./routes/paypal/jssdk-v6/paylater-ecs'));
app.use(v6, require('./routes/paypal/jssdk-v6/venmo-ecm'));
app.use(v6, require('./routes/paypal/jssdk-v6/venmo-ecs'));
app.use(v6, require('./routes/paypal/jssdk-v6/bcdc-ecm'));
app.use(v6, require('./routes/paypal/jssdk-v6/bcdc-ecs'));
app.use(v6, require('./routes/paypal/jssdk-v6/acdc'));
app.use(v6, require('./routes/paypal/jssdk-v6/applepay-ecm'))
app.use(v6, require('./routes/paypal/jssdk-v6/applepay-ecs'))
app.use(v6, require('./routes/paypal/jssdk-v6/applepay-branded-ecm'))
app.use(v6, require('./routes/paypal/jssdk-v6/googlepay-ecm'))
app.use(v6, require('./routes/paypal/jssdk-v6/googlepay-ecs'))
app.use(v6, require('./routes/paypal/jssdk-v6/plm-html'))
app.use(v6, require('./routes/paypal/jssdk-v6/plm-js'))
app.use(v6, require('./routes/paypal/jssdk-v6/buttons'))
app.use(v6, require('./routes/paypal/jssdk-v6/vault-paypal-with-purchase'))
app.use(v6, require('./routes/paypal/jssdk-v6/vault-paypal-setup-only'))
app.use(v6, require('./routes/paypal/jssdk-v6/vault-acdc-setup-only'))
app.use(v6, require('./routes/paypal/jssdk-v6/vault-acdc-with-purchase'))

// ── PayPal Connected Path (PPCP) connected-v5 ───────────────────────
const cp = '/paypal/connected-v5'
app.use(cp, require('./routes/paypal/connected-v5/onboarding'))
app.use(cp, require('./routes/paypal/connected-v5/webhook-listener'))
app.use(cp, require('./routes/paypal/connected-v5/applepay-domains'))
app.use(cp, require('./routes/paypal/connected-v5/checkout-cp4'))
app.use(cp, require('./routes/paypal/connected-v5/checkout-cp3'))

// ── Braintree server-sdk ─────────────────────────────────────────────
const btSdk = '/braintree/server-sdk'
app.use(btSdk, require('./routes/braintree/server-sdk/dropin-ui'))
app.use(btSdk, require('./routes/braintree/server-sdk/hosted-fields'))
app.use(btSdk, require('./routes/braintree/server-sdk/hosted-fields-vault-with-purchase'))
app.use(btSdk, require('./routes/braintree/server-sdk/dropin-vault-with-purchase'))
app.use(btSdk, require('./routes/braintree/server-sdk/dropin-vault-without-purchase'))
app.use(btSdk, require('./routes/braintree/server-sdk/dropin-vault-return-buyer'))
app.use(btSdk, require('./routes/braintree/server-sdk/dropin-auto-vs-manual'))
app.use(btSdk, require('./routes/braintree/server-sdk/hosted-fields-vault-without-purchase'))
app.use(btSdk, require('./routes/braintree/server-sdk/websdk-jsv5-paypal-onetime'))
app.use(btSdk, require('./routes/braintree/server-sdk/websdk-jsv5-paypal-onetime-direct-load'))
app.use(btSdk, require('./routes/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase'))
app.use(btSdk, require('./routes/braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase'))
app.use(btSdk, require('./routes/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer'))

app.use((req, res) => res.status(404).send("Route not found"));

// ── Supabase keep-alive：定期轻量 select，防止免费项目因长时间无访问被暂停 ──
require("./config/supabase-keepalive").startKeepAlive();

// ── 导出供 gateway 复用 ──────────────────────────────────────────────
module.exports = { app, loadProductConfig };

// ── 独立运行（开发模式：node/nodemon src/app.js）────────────────────
if (require.main === module) {
  loadProductConfig()
    .then(() => {
      const port = process.env.PORT || 3000;
      const host = process.env.HOST || "127.0.0.1";
      app.listen(port, host, () => {
        console.log(`demo-hub running at http://${host}:${port}`);
      });
    //   https
    //     .createServer(
    //       {
    //         key: fs.readFileSync("certs/server.key"),
    //         cert: fs.readFileSync("certs/server.cert"),
    //       },
    //       app
    //     )
    //     .listen(port, host, () => {
    //       console.log(`demo-hub running at http://${host}:${port}`);
    //     });
    })
    .catch((err) => {
      console.error("Startup failed:", err);
      process.exit(1);
    });
}
