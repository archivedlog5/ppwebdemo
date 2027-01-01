# CLAUDE.md — demo-hub

> 派生自根目录 `CLAUDE.md`，聚焦 demo-hub app。根 CLAUDE.md 的所有通用规则在此同样适用。

## ⚠️ Opus 模型限制

**当前 model 为 Opus 时，只允许写 markdown，禁止写任何代码，禁止执行任何代码改动。**

- 允许：创建/编辑 `.md` 文件（需求、设计、计划、todo、进度等文档）
- 禁止：编写或修改任何代码文件（`.js`、`.ejs`、`.ts`、`.css`、`.json`、`.sql` 等）
- 禁止：执行任何代码生成、重构或 bug 修复的代码写入操作
- 需要写代码时：提示用户切换到非 Opus 模型（如 Sonnet）

---

## 核心开发原则（Karpathy）

**1. 先思考，再编码（Think Before Coding）**
不做无声假设，不掩盖困惑。需求存在多种解读时，列出来让用户确认，而不是随机选一种就跑。

**2. 简单优先（Simplicity First）**
不写没人要求的抽象层，50 行能解决的问题不写 200 行。避免过度设计。

**3. 精准修改（Surgical Changes）**
只碰需要改的地方，每一行 diff 都要能追溯到用户的具体需求。不"顺手"优化不相关的代码，不重构没坏的东西，不动没被要求改的文件。

**4. 目标驱动执行（Goal-Driven Execution）**
开始写代码之前，先定义"完成"长什么样。要有可验证的成功标准，而不是模糊地开工。

---

## App 定位

demo-hub 是支付产品集成演示中心，以最简洁的方式展示各支付提供商（PayPal、Braintree、Stripe、Adyen）的不同产品如何集成。面向技术开发者（主）、业务决策者（辅）、内部销售同事（辅）。

## 技术栈

| 层级 | 技术 |
|------|------|
| 运行时 | Node.js |
| Web 框架 | Express.js |
| 模板引擎 | EJS |
| 前端 | Vanilla JS（无框架） |
| 数据库 | Supabase（产品展示配置） |
| 样式 | 原生 CSS |

## 目录结构

```
apps/demo-hub/
├── CLAUDE.md                    # 本文件
├── DESIGN.md                    # UI/UX 设计系统（由 /design-consultation 生成）
├── docs/
│   ├── req/                     # 需求文档（按 provider 分子目录）
│   │   ├── 2026-05-15-req-demo-hub.md    # 全局 demo-hub 需求（无 provider）
│   │   ├── paypal/              # PayPal 相关需求
│   │   └── braintree/           # Braintree 相关需求
│   ├── design/                  # 设计文档（fe/be/db 分开，按 provider 分子目录）
│   │   ├── 2026-05-15-design-be-routing.md   # 全局路由设计
│   │   ├── 2026-06-10-design-fe-home-visual-hierarchy.md  # 首页视觉层级
│   │   ├── paypal/              # PayPal 相关设计
│   │   └── braintree/           # Braintree 相关设计
│   ├── plans/                   # 实现计划（按 provider 分子目录）
│   │   ├── paypal/              # PayPal 相关计划
│   │   └── braintree/           # Braintree 相关计划
│   ├── handover/                # 跨会话/跨模型交接文档（按 provider 分子目录）
│   │   └── braintree/          # <provider>/YYYY-MM-DD-handover-<topic>.md
│   ├── todos.md                 # 任务清单
│   ├── context.md               # App 目标与关键决策
│   ├── progress.md              # 进度日志
│   ├── debug-log.md             # 错误记录
│   └── test-cases.md            # 测试用例
├── src/
│   ├── app.js                   # Express 入口，启动时从 Supabase 加载产品配置
│   ├── config/
│   │   ├── products.js          # 内存 Map（启动时从 Supabase 填充）
│   │   ├── paypal.js            # Access token helper（CN + US，8h TTL 缓存）
│   │   ├── paypal-cp.js         # Connected Path：partner token + Auth-Assertion
│   │   └── connected-merchants.js  # Connected Path：商户本地 JSON 读写
│   ├── routes/
│   │   ├── index.js             # GET / → 首页产品目录
│   │   └── paypal/
│   │       ├── jssdk-v5/        # 22 个产品路由（含 _factory.js）
│   │       │   ├── _factory.js  # createStandardRoute + createVaultWithPurchaseRoute
│   │       │   ├── spb-ecm.js   # 工厂路由示例
│   │       │   ├── buttons.js   # 自定义（双 SDK：CN + US + CardFields ACDC）
│   │       │   └── ...          # 其余 19 个产品路由（含 apm/fastlane/contact/shipping）
│   │       ├── jssdk-v6/        # 20 个产品路由（createInstance 模式）
│   │       │   └── CLAUDE.md    # v6 专属规则（V6-* 编号规则）
│   │       └── connected-v5/    # Connected Path 3 个产品路由（见「Connected Path」节）
│   ├── views/
│   │   ├── partials/
│   │   │   ├── header.ejs       # HTML head + topbar + sidebar open
│   │   │   ├── footer.ejs       # 关闭 sidebar + body + html
│   │   │   └── sidebar.ejs      # 左侧产品列表
│   │   ├── index.ejs            # 首页产品目录（动态渲染）
│   │   └── paypal/
│   │       ├── jssdk-v5/        # 每产品独立 EJS 文件
│   │       ├── jssdk-v6/        # 每产品独立 EJS 文件
│   │       └── connected-v5/    # Connected Path EJS（onboarding / checkout-cp4 / checkout-cp3 / onboarding-return / fee-table）
│   └── public/
│       ├── css/
│       └── js/
├── .env                         # 本地环境变量（不提交 git）
├── .env.example
└── package.json
```

## 域名路由规则

demo-hub 通过 `src/app.js` 中的 hostname 中间件实现子域名隔离：

| 域名 | 服务内容 | 说明 |
|------|---------|------|
| `demo.cwen5.com` | 首页（`/`） | 点击 PayPal demo → 302 到 `pp.cwen5.com`；点击 Braintree → 302 到 `bt.cwen5.com` |
| `pp.cwen5.com` | PayPal demos（`/paypal/…`） | 访问 `/braintree/…` 或 `/` → 302 到 `demo.cwen5.com/` |
| `bt.cwen5.com` | Braintree demos（`/braintree/…`） | 访问 `/paypal/…` 或 `/` → 302 到 `demo.cwen5.com/`；Apple Pay 使用此域名注册 |
| `localhost` | 全部不限制 | 本地开发，无 hostname 过滤 |

静态资源（`/css/`、`/js/`、`/img/`、`/favicon`）在所有子域名下均放行。

**为什么要隔离子域名：** Apple Pay 要求 merchant identity certificate 与访问域名一致。PayPal Apple Pay 用 `pp.cwen5.com`，Braintree Apple Pay 用 `bt.cwen5.com`，避免证书冲突。

**middleware 实现（`src/app.js`）：**

```js
app.use(function (req, res, next) {
  const host = req.hostname, p = req.path
  function isAsset(p) { return p.startsWith('/css/') || p.startsWith('/js/') || p.startsWith('/img/') || p.startsWith('/favicon') }

  if (host === 'pp.cwen5.com') {
    if (!p.startsWith('/paypal') && !isAsset(p)) return res.redirect(302, 'https://demo.cwen5.com/')
    return next()
  }
  if (host === 'bt.cwen5.com') {
    if (!p.startsWith('/braintree') && !isAsset(p)) return res.redirect(302, 'https://demo.cwen5.com/')
    return next()
  }
  if (host === 'demo.cwen5.com') {
    if (p.startsWith('/paypal'))    return res.redirect(302, 'https://pp.cwen5.com' + req.originalUrl)
    if (p.startsWith('/braintree')) return res.redirect(302, 'https://bt.cwen5.com' + req.originalUrl)
    return next()
  }
  next() // localhost / 其他不限制
})
```

**新增 provider 时**：在中间件 `RULES` 里登记对应子域名和路径前缀。

---

## 路由规范

**三层路由结构（所有 provider 统一）：`/{provider}/{sdk_version}/{product_key}`**

每个支付产品必须有独立路由文件，文件路径与 URL 完全对应，不允许跨产品共用。

```
GET /                                           → 首页（动态渲染）
GET /paypal/jssdk-v5/spb-ecm
GET /paypal/jssdk-v5/spb-ecs
GET /paypal/jssdk-v5/buttons                    # 双 SDK（CN + US）+ ACDC CardFields
GET /paypal/jssdk-v5/acdc
GET /paypal/jssdk-v5/applepay-ecm
GET /paypal/jssdk-v5/vault-paypal-with-purchase
GET /paypal/jssdk-v5/vault-paypal-setup-only
GET /paypal/jssdk-v5/vault-return
...（共 22 个 JSSDK v5 demo）

GET /paypal/jssdk-v6/paypal-ecm                  # v6 createInstance 模式
GET /paypal/jssdk-v6/acdc
GET /paypal/jssdk-v6/applepay-ecm
GET /paypal/jssdk-v6/googlepay-ecm
GET /paypal/jssdk-v6/venmo-ecm
GET /paypal/jssdk-v6/paylater-ecm
GET /paypal/jssdk-v6/bcdc-ecm
GET /paypal/jssdk-v6/vault-paypal-with-purchase
...（共 20 个 JSSDK v6 demo；v6 专属规则 → src/routes/paypal/jssdk-v6/CLAUDE.md）

GET /paypal/connected-v5/onboarding              # Connected Path：商户接入
GET /paypal/connected-v5/checkout-cp4            # Connected Path：CP4 收款（PayPal-Auth-Assertion）
GET /paypal/connected-v5/checkout-cp3            # Connected Path：CP3 收款（payee.merchant_id）
GET /braintree/server-sdk/dropin-ui
GET /braintree/server-sdk/hosted-fields
GET /braintree/server-sdk/dropin-vault-with-purchase
GET /braintree/server-sdk/dropin-vault-without-purchase
GET /braintree/server-sdk/dropin-vault-return-buyer
GET /braintree/server-sdk/dropin-auto-vs-manual
GET /braintree/server-sdk/hosted-fields-vault-with-purchase
GET /braintree/server-sdk/hosted-fields-vault-without-purchase
GET /braintree/server-sdk/websdk-jsv5-paypal-onetime
GET /braintree/server-sdk/websdk-jsv5-paypal-onetime-direct-load
GET /braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase
GET /braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase
GET /braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer
GET /braintree/graphql/<product>                # 预留
GET /stripe/stripe-js/<product>                 # 预留
GET /adyen/web-components/<product>             # 预留

POST /paypal/jssdk-v5/api/spb-ecm/create-order
POST /paypal/jssdk-v5/api/spb-ecm/capture-order
... 每个产品有对应的后端 API 路由
```

**命名规范：** provider 小写无连字符 / sdk_version + product_key 均为 kebab-case

**Vault 命名规范：**
- `-with-purchase`：首次购买同时完成 Vault 签约
- `-setup-only`：纯 Vault 签约，无购买（setup token）
- `-return` / `-return-buyer`：已签约回头买家体验（PayPal JSSDK v5 用 `-return`，Braintree 用 `-return-buyer`）

## Connected Path（connected-v5）

PayPal PPCP Connected Path 演示：Partner 用 BN Code 代商户调用 API，CP4 / CP3 两种商户标识方式。代码已实现（2026-12-29），沙盒实测待补；设计与计划见 `docs/ppintdocs/connected_path/`。

| product_key | 页面路由 | 说明 |
|---|---|---|
| `onboarding` | `/paypal/connected-v5/onboarding` | Partner Referrals 生成接入链接、查 merchant-integrations、保存商户状态 |
| `checkout-cp4` | `/paypal/connected-v5/checkout-cp4` | 商户标识在请求头 `PayPal-Auth-Assertion` |
| `checkout-cp3` | `/paypal/connected-v5/checkout-cp3` | 商户标识在请求体 `purchase_units[0].payee.merchant_id` |
| `webhook-display` | `/paypal/connected-v5/webhook-display` | 展示 Partner Webhook 事件、验签结果、Headers 和完整 JSON |

API 前缀 `/paypal/connected-v5/api/`：`onboarding/create-referral`、`onboarding/referral-data`、`onboarding/status`、`onboarding/merchants`、`checkout-cp4|checkout-cp3/create-order|capture-order`、`checkout-cp4|checkout-cp3/order/:orderID`、`checkout-cp4|checkout-cp3/card-client-token`。

支持页面（非产品，无 product_key）：
- `POST /paypal/connected-v5/webhook-listener` — Partner App 专用 Webhook；设置 `PAYPAL_CP_WEBHOOK_ID` 后使用 Partner OAuth 验签；独立日志 `data/webhooks/connected-v5-webhooks.jsonl`。
- `GET /paypal/connected-v5/onboarding/return` — Return URL 落地页：create-referral 的 `return_url` 带 `?tracking_id=`；页面按 `tracking_id` / `merchantIdInPayPal` 匹配本地记录（命中更新 merchant_id；无记录则新建 pending），随后自动刷新 merchant-integrations 状态（ready / not_ready / pending）并展示 Debug-Id
- `GET /paypal/connected-v5/fee-table` — Fee Table base URI（HTML 说明页，占位费率 + 三个 URL 清单）
- `/img/connected-v5-logo.png`（+ `.svg` 源文件）— Logo URL

关键规则：

- 凭证：`.env` 的 `PAYPAL_CP_CLIENT_ID` / `PAYPAL_CP_CLIENT_SECRET` / `PAYPAL_CP_BN_CODE` / `PAYPAL_CP_PARTNER_ID`，不 hardcode
- 每个请求必带 `PayPal-Partner-Attribution-Id`（BN Code）和 `PayPal-Request-ID`（UUID）；保存并向前端展示响应里的 `PayPal-Debug-Id`
- CP4 与 CP3 共用前端 `public/js/paypal/connected-v5/checkout.js`（按 `window.DEMO.mode` 区分 `'cp4' | 'cp3'`），差异只在后端
- 付款页商户下拉框：原生 `<select>` + `<optgroup>` 列出**所有**商户——「可收款」组为 `status=ready`；`pending` / `not_ready` 放「未就绪」组并 `<option disabled>` 置灰 + 状态标签（`pending（等待商户授权）` / `not_ready（邮箱未确认 | 暂不可收款）`）。初始占位「请选择商户」，不自动选中；切换商户要销毁并重载 SDK（`merchant-id` 变化）并重新做 `isEligible()`
- SDK 加载：每个商户只加载**一次**全组件 SDK（`components=buttons,card-fields,funding-eligibility,applepay,googlepay` + `enable-funding=paylater,credit,venmo` + `buyer-country=US`）；radio 切换只切 slot 显示 / 首次选中懒初始化，不重载 SDK；换商户串行重载，重载前先 `window.paypal.__internal_destroy__()`（否则 Bootstrap Error）；失败清除 Promise 并显示 Retry SDK loading
- Apple Pay 域名验证（Sandbox）：`demo-20251229-001` 映射 `cpmerchant1.cwen5.com`，其他测试商户映射 `cpmerchant2.cwen5.com`。CP3 / CP4 共用 `/paypal/connected-v5/api/applepay/domains` GET/POST，使用商户 Auth-Assertion；三个 PayPal host 共用官方验证文件，直接返回 HTTP 200。选择商户自动导航到映射域名、保留 CP3/CP4 及付款参数。取消选择（Select a merchant）时保留 CP3/CP4、币种与金额并返回 `pp.cwen5.com`，URL 不带 `merchantId`；商户域名仅保留已选商户的 CP3/CP4 Checkout、Connected-v5 API 和静态资源，访问其他 PayPal Demo 或无商户 Checkout 时重定向至 `pp.cwen5.com`，主页仍走 `demo.cwen5.com`。详见 `docs/ppintdocs/connected_path/2026-12-25-design-connected-path-demo.md`。
- CP3/CP4 放款：默认 `INSTANT`，可选 `DELAYED`；服务器固定 `platform_fees` 金额为 2，币种随订单下拉框（默认 2.00 USD，零小数币种用 2），订单金额必须大于费用。DELAYED capture 成功后显示 Disburse Money，手动调用 `/api/checkout-cp3|checkout-cp4/disburse`；先查订单实际 capture ID，再调用 `/v1/payments/referenced-payouts-items`（Partner Token + BN Code）。显示 HTTP 状态、Debug-Id、响应 JSON；支持输入历史 DELAYED Order ID。Onboarding 可勾选 `DELAY_FUNDS_DISBURSEMENT`，需要 Partner App 支持且商户授权。
- 付款页 radio：所有支付方式 radio 初始隐藏；每个商户 PayPal SDK 加载后统一检查 PayPal/Pay Later+Credit/Venmo/BCDC Buttons、ACDC CardFields、Apple Pay 浏览器及 merchant config、Google Pay merchant config 与 isReadyToPay。仅 eligible 的 radio 显示，保留当前已选且 eligible 的方式，否则选中首个 eligible 方式；无 eligible 时显示提示。按钮仍在列表底部首次选中才渲染。Apple/Google 配置及 ACDC 实例复用资格检查所得结果。
- 付款资格与错误处理：Buttons 分开判断 funding source、eligibility 与 render；Pay Later 同时支持 PAYLATER 和 CREDIT；ACDC 三字段渲染成功后启用提交，`getState().isFormValid` 前置校验；Apple/Google Pay 分别检查 SDK、浏览器和商户资格。Token 验证、最新测试见 `docs/test-cases.md` 与 `docs/debug-log.md`。
- 商户数据：第一期存本地 JSON `data/connected-merchants.json`（加入 `.gitignore`），`onboarding/merchants` 返回全部商户；JSON 结构与 Supabase 表见 `docs/ppintdocs/connected_path/2026-12-25-design-connected-path-demo.md` §5、`docs/ppintdocs/connected_path/2026-12-25-sql-connected-path-demo.md`
- Onboarding 商户列表：HTTP 502/503/504 自动重试一次，列表错误单独展示并保留已有列表和 Referral Link 创建结果；非 JSON 响应显示 HTTP 状态，Refresh 可手动重试。
- Create Referral 表单提供四个 `products` 复选框（默认 `EXPRESS_CHECKOUT`，可选 `PAYMENT_METHODS`、`ADVANCED_VAULTING`、`PPCP`），附产品用途说明，提交所选数组；至少选择一个。
- Onboarding 页 action_url 支持两种打开方式：普通跳转（Copy / Open ↗）和 `partner.js` mini-browser 弹窗（页面加载 partner.js，链接 `data-paypal-button="true"` + `target="PPFrame"` + `href=<action_url>&displayMode=minibrowser`）
- 首页颜色：`paypal / connected-v5` 登记橙色 `#FB923C`（深档 `#EA580C` 预留），有意与蓝色家族区分

## 路由工厂模式

大多数标准产品路由通过工厂函数创建，避免重复代码。

### `buildBody(amount, currency)` — 推荐模式

产品路由文件中提供 `buildBody` 函数，完整 order body 在**一个文件**里定义，可以直接 `require` 整个 constants 文件引用常量：

```js
// spb-ecm.js（推荐写法）
const C = require('../../../config/constants')  // 整个文件引入

module.exports = createStandardRoute({
  productKey: 'spb-ecm',
  sdkParams:  'components=buttons&...',
  view:       'paypal/jssdk-v5/spb-ecm',

  buildBody: function (amount, currency) {
    // 完整 body 在这里定义，amount + currency 由工厂注入
    // 用 C.xxx 引用任何常量
    return {
      intent: C.INTENT.CAPTURE,
      purchase_units: [{
        amount: { currency_code: currency, value: amount, ... },
        description: C.DEMO_DESCRIPTION,
        items: [{ ...C.DEMO_ITEM, unit_amount: { currency_code: currency, value: amount } }],
        shipping: C.SANDBOX_SHIPPING,
        // 加任何产品专属字段：reference_id, invoice_id, custom_id, payment_source 等
      }]
    }
  },
})
```

**好处**：产品的所有 API 参数只在一个文件——改参数只改路由文件，无需动 `_factory.js`。

### 降级模式（`orderBody`）— 向后兼容

不提供 `buildBody` 时，工厂自动调用 `buildOrderBody(amount, { currency, topLevel: orderBody })`：

```js
// 简单产品，不需要自定义 body 结构
module.exports = createStandardRoute({
  productKey: 'spb-ecs',
  sdkParams:  'components=buttons&...',
  view:       'paypal/jssdk-v5/spb-ecs',
  // 不写 buildBody → 自动用 buildOrderBody 生成标准 body
})
```

### 工厂函数汇总

```js
createStandardRoute({ productKey, sdkParams, view, buildBody?, orderBody?, extraScripts? })
  // buildBody 优先；无 buildBody 时用 orderBody 降级

createVaultWithPurchaseRoute({ productKey, sdkParams, view, buildBody?, paymentSource })
  // buildBody 优先；无 buildBody 时用 paymentSource

// 需要完全自定义实现的路由：
// 各产品路由实现备注 → src/routes/paypal/jssdk-v5/CLAUDE.md
```

## Supabase 产品配置

demo-hub 与 admin-console 通过 Supabase `demohub.products` 表交互：

**表结构关键字段：** `provider`, `sdk_version`, `product_key`, `display_name`, `description`, `enabled`, `sort_order`

```
启动时：
  SELECT * FROM demohub.products ORDER BY provider, sort_order
  → 存入内存 Map：
    key = 'paypal/jssdk-v5/spb-ecm'   (provider/sdk_version/product_key)
    value = { displayName, description, enabled, sortOrder, ... }

首页渲染：
  读内存 Map → 只展示 enabled=true 的产品，按 provider → sdk_version → sort_order 分组

产品页标题：
  getProduct('paypal', 'jssdk-v5', 'spb-ecm') → display_name（找不到则 fallback product_key）
```

**Access token 缓存：** `config/paypal.js` 中 CN 和 US 账户的 token 各自缓存 8 小时，避免每次 API 调用重新获取。

**配置变更后需重启 demo-hub 生效。**

**Supabase keep-alive：** `config/supabase-keepalive.js` 每天一次对 `demohub.products` 做一次 `select product_key limit 1`（默认 24h；`SUPABASE_KEEPALIVE_INTERVAL_MS` 可调，最小 60s），`src/app.js` 加载时启动（standalone / gateway 都生效），防止免费版 Supabase 项目因长时间无访问被暂停。

## 页面设计原则

- **极简沙盒风格**：只有支付 widget + 测试金额，无电商 UI 元素
- **EJS 布局**：每个产品视图 include `partials/header.ejs`（开头）和 `partials/footer.ejs`（结尾），中间写正常 HTML/JS，不使用 `layout.ejs` 模式
- **Tab 结构预留**：`[ Demo ] [ Code ] [ Logs ]`，现阶段只激活 Demo Tab（在 header.ejs 中定义）
- 页面标题来自 Supabase `display_name` 字段
- **首页三层视觉层级**（2026-06-10 B 色块分区）：provider 大类（品牌色左边框 + 淡背景带）→ sdk 小类（同色系深浅 chip）→ 卡片（按 sdk 深浅色调）。详见 `DESIGN.md` + `docs/design/2026-06-10-design-fe-home-visual-hierarchy.md`
- **颜色登记规则**：新增 provider/sdk 时，必须在 `DESIGN.md` 的「Provider Color Map」/「SDK 深浅色表」登记对应颜色，否则首页卡片退化为兜底色

## 回复规范

每次完成任务后，必须列出本次改动涉及的所有文件：

```
改动文件：
- path/to/file1.js
- path/to/file2.ejs
```

---

## 关键开发规则

1. 每个路由文件只处理一个产品，不跨产品共用逻辑
2. 凭证/密钥从 `.env` 环境变量读取，绝不 hardcode
3. EJS 视图结构：`<%- include('../partials/header', vars) %>` + HTML + `<%- include('../partials/footer') %>`
4. **EJS/JS 分离模式**（重要）：EJS 只负责 HTML 结构和配置注入，所有 SDK 逻辑放静态 JS 文件
5. `product_key` 与路由 slug 完全对应（`/paypal/jssdk-v5/spb-ecm` → `product_key: 'spb-ecm'`）
6. 新增产品：写路由代码 → 在 Supabase 插入行（含 sdk_version） → 重启 app
7. Access token 由 `config/paypal.js` 的 `getCNToken()` / `getUSToken()` 统一管理，8h 缓存
7a. 工厂 GET handler 透传 `country: req.query.country || ''` 给所有 EJS（非破坏性，普通产品忽略；PLM demo 用此区分同属 EUR 的 DE/ES/FR/IT）
8. **API 常量引入方式**：路由文件整体引入常量文件，不逐个解构：
   - **PayPal 路由**：`const C = require('../../../config/constants')`，用 `C.INTENT`、`C.SANDBOX_SHIPPING` 等
   - **Braintree 路由**：`const C = require('../../../config/bt-constants')`，用 `C.FIRST_NAME`、`C.STREET_ADDRESS`、`C.DESCRIPTOR_NAME` 等
   - **前端 JS（`public/js/`）**：运行在浏览器，无法 `require()`；常量以 `var` 声明在 IIFE 顶部的「常量块」中，与服务端各自维护一份
9. **Order body 规范**：所有工厂路由产品（`createStandardRoute` / `createVaultWithPurchaseRoute`）**必须**提供 `buildBody(amount, currency)` 函数；自定义路由（buttons/acdc/googlepay-ecm/vault-setup-only/vault-return）直接在 POST handler 里控制 body
10. **金额动态传递**：前端从 `#demo-amount` 读值 → fetch body `{ amount, currency }` → 后端 `req.body.amount` / `req.body.currency`
11. **币种选择**：`#demo-currency` 下拉框切换时刷新页面（`?currency=EUR&amount=xxx`）；服务端读 `req.query.currency` 并注入 SDK URL；零小数位货币（JPY/KRW/TWD/CLP/IDR）金额自动取整
12. **币种校验**：后端用 `SUPPORTED_CURRENCIES` 白名单校验，无效则 fallback 到 `DEFAULT_CURRENCY`
13. **Capture 成功判断**：capture order API 返回后，必须检查 `purchase_units[0].payments.captures[0].status === 'COMPLETED'` 才算成功扣款。不能用 `order.status`（订单级状态，不代表扣款成功）也不能仅靠 `order.error` 缺失来判断。非 COMPLETED 状态（如 DECLINED、PENDING）必须显示错误。
    ```js
    var capture = order.purchase_units &&
                  order.purchase_units[0] &&
                  order.purchase_units[0].payments &&
                  order.purchase_units[0].payments.captures &&
                  order.purchase_units[0].payments.captures[0]
    if (!capture || capture.status !== 'COMPLETED') {
      showResult('✗ Capture failed · status: ' + (capture ? capture.status : 'unknown'), 'error')
      return
    }
    ```
14. **Inspect/Probe 调试规范**：每个新 demo 的静态 JS 文件都必须包含 `inspect()` 函数和关键探针，帮助在沙盒阶段确认 SDK 对象结构、返回值和实际 API 行为。详见下方「Inspect/Probe 调试规范」章节。

> JSSDK v5 专属规则（15–20：Google Pay、Apple Pay、Vault Return）→ `src/routes/paypal/jssdk-v5/CLAUDE.md`

---

## Inspect/Probe 调试规范

**目的：** 新集成的 SDK 对象结构往往与文档描述有出入（方法名、返回类型、是否 Promise 等）。每个 demo 在实现阶段必须埋探针，实测确认后再定型，不要凭文档假设。

### `inspect()` 函数（每个 demo 的 JS 文件必须包含）

```js
function inspect(label, obj) {
  try {
    console.group('[<DEMO>-PROBE] ' + label)
    console.log('value:', obj)
    console.dir(obj)
    if (obj && typeof obj === 'object') {
      console.log('own keys     :', Object.keys(obj))
      console.log('own props    :', Object.getOwnPropertyNames(obj))
      var proto = Object.getPrototypeOf(obj)
      console.log('proto        :', proto)
      if (proto) console.log('proto methods:', Object.getOwnPropertyNames(proto))
    }
  } finally { console.groupEnd() }
}
```

`<DEMO>` 用 `ACDC` / `dropin` / `APPLEPAY` 等前缀区分来源。

### 必须埋探针的时机

| 时机 | 探针内容 |
|------|---------|
| JS 文件加载 | `console.log('[<demo>] <file>.js loaded')` |
| SDK 实例/会话创建后 | `inspect('instance', instance)` / `inspect('session', session)` |
| 资格检查返回后 | `inspect('eligibility', eligibility)` |
| 核心 API 调用前 | `console.log('[<demo>] 调用名 opts:', opts)` |
| 核心 API 回调/resolve 后 | `console.group` 打印所有关键字段 + `console.log('full:', obj)` |
| 服务端响应后 | `console.group` 打印 transactionId / status / error / full |

### 探针格式规范

```js
// 单行 log
console.log('[demo-id] 动作描述:', value)

// 多字段分组（用于 payload / response / 3DS 结果等）
console.group('[demo-PROBE] 标签')
console.log('field1 :', value1)
console.log('field2 :', value2)
console.log('full   :', fullObj)
console.groupEnd()

// 对象结构探查（方法集、是否 Promise 等）
inspect('标签', sdkObject)
```

### deviceData 打印规范

`deviceData` 是长字符串，打印截断前 40 字符：

```js
console.log('deviceData :', payload.deviceData ? payload.deviceData.slice(0, 40) + '…' : undefined)
```

### 定型后处理

探针只用于开发/调试阶段。当某个探针的结论已确认（例如「instance 确实有 `teardown` 方法」），**保留探针代码，但结论记入对应 `docs/debug-log.md`**。不要删除探针代码——下次修改这个 demo 时仍有参考价值。

### 参考实现

- PayPal JSSDK v6 ACDC：`src/public/js/paypal/jssdk-v6/acdc.js`（`inspect` 函数 + session/instance/payload 探针）
- Braintree Drop-in UI：`src/public/js/braintree/server-sdk/dropin-ui.js`（`inspect` 函数 + Drop-in instance/payload/transaction 探针）

---

## EJS/JS 分离模式

**核心原则**：EJS 文件不写业务 JS，只注入配置到 `window.DEMO`，然后引入静态 JS 文件。

```
EJS 文件职责：
  1. HTML 结构（sandbox-card、amount-display 等）
  2. window.DEMO 配置注入（API URL、client ID 等）
  3. <script src="/js/..."> 引入静态 JS 文件

静态 JS 文件职责：
  1. PayPal SDK 初始化（Buttons、CardFields、Applepay 等）
  2. fetch 调用后端 API（create-order、capture-order 等）
  3. 结果展示（showResult('✓ ...', 'success')）
```

**EJS 注入示例：**
```html
<script>
  window.DEMO = {
    urls: {
      createOrder:  '/paypal/jssdk-v5/api/<product>/create-order',
      captureOrder: '/paypal/jssdk-v5/api/<product>/capture-order',
    }
  }
</script>
<script src="/js/paypal/jssdk-v5/spb.js"></script>
```

**静态 JS 文件位置与对应关系：**

完整文件对应表 → `docs/design/paypal/2026-05-18-design-be-jssdk-v5-file-map.md`

**新增 JS 文件时的规范：**
- 用 IIFE 包裹（`(function() { 'use strict'; ... })()`）
- 从 `window.DEMO.urls` 读取 API 端点
- 导出函数用于复用（如 `showResult`、`clearLoading`）
- 不写 ES6 模块语法，保持浏览器直接运行兼容

## 开发命令

```bash
# 在 apps/demo-hub/ 目录下
npm install        # 安装依赖（首次）
npm run dev        # 独立运行，http://localhost:3000

# 或在根目录
npm run dev:demo-hub
```

nodemon 仅监听 `src/` 源码目录，匹配的源码文件变更自动重启。`data/` 下的商户 JSON 和 Webhook 日志更新不会重启服务。生产环境可使用 `npm start` 启动，无文件监听。

## 新增支付产品 Demo

详细步骤见 `docs/guides/add-product.md`。

## 记忆恢复（Memory Compaction 后）

1. 读 `docs/context.md`
2. 读 `docs/todos.md`
3. 读 `docs/progress.md`
4. 读 `docs/debug-log.md`


## 参考文档

- 通用新增 Demo 步骤：`docs/guides/add-product.md`
- Connected Path 资料：`docs/ppintdocs/connected_path/connected_path_partner_integration.md`
- Connected Path 需求 / 设计 / 计划 / SQL / todo：`docs/ppintdocs/connected_path/2026-12-25-*-connected-path-demo.md`
- Connected Path 商户下拉框设计（2026-12-29）：`docs/ppintdocs/connected_path/2026-12-29-design-connected-path-merchant-dropdown.md`
- JSSDK v5 专属规则 + 文件速查：`src/routes/paypal/jssdk-v5/CLAUDE.md`
- Braintree 专属规则（BT-1 ~ BT-9）：`src/routes/braintree/CLAUDE.md`
- Braintree 设计总览：`docs/design/braintree/2026-06-11-design-be-braintree.md`
- PayPal JS v5 Returning Customer Experience（2026-10-20）：`docs/req/braintree/2026-10-20-req-braintree-websdk-jsv5-paypal-vault-return-buyer.md`（design/plan 同日期同前缀）
- 需求：`docs/req/2026-05-15-req-demo-hub.md`
- JSSDK v5 产品：`docs/req/paypal/2026-05-15-req-jssdk-v5.md`
- 实现计划：`docs/plans/paypal/2026-05-15-plan-jssdk-v5-v1.md`
- 路由设计：`docs/design/2026-05-15-design-be-routing.md`
- v5 文件映射：`docs/design/paypal/2026-05-18-design-be-jssdk-v5-file-map.md`
- 首页视觉层级（B 色块分区）：`docs/design/2026-06-10-design-fe-home-visual-hierarchy.md`
- UI/UX 设计系统：`DESIGN.md`
- 根项目指南：`../../CLAUDE.md`
