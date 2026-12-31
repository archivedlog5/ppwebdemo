# 设计：Connected Path Demo（前端 + 后端 + 数据）

日期：2026-12-25 · 对应需求：`2026-12-25-req-connected-path-demo.md`

## 1. 产品与路由

`provider = paypal`，新增 `sdk_version = connected-v5`，三个产品，各一个路由文件：

| product_key | 页面路由 | 路由文件 | EJS | 前端 JS |
|---|---|---|---|---|
| `onboarding` | `/paypal/connected-v5/onboarding` | `routes/paypal/connected-v5/onboarding.js` | `views/paypal/connected-v5/onboarding.ejs` | `public/js/paypal/connected-v5/onboarding.js` |
| `checkout-cp4` | `/paypal/connected-v5/checkout-cp4` | `routes/paypal/connected-v5/checkout-cp4.js` | `views/paypal/connected-v5/checkout-cp4.ejs` | `public/js/paypal/connected-v5/checkout.js`（共用） |
| `checkout-cp3` | `/paypal/connected-v5/checkout-cp3` | `routes/paypal/connected-v5/checkout-cp3.js` | `views/paypal/connected-v5/checkout-cp3.ejs` | 同上（共用） |

共享后端模块（不是产品路由，不对应 URL）：
- `config/paypal-cp.js`：partner token 缓存（8 小时）、`buildAuthAssertion(merchantId)`、通用请求头构造（Authorization、BN Code、Request-ID）。
- `config/connected-merchants.js`：读写本地 JSON。

## 2. Onboarding 流程（Upfront）

```
页面填 tracking_id + 商户预填信息
  → POST create-referral   后端：partner token → POST /v2/customer/partner-referrals
  → 页面显示 action_url（跳转 或 partner.js 弹窗）
  → 商户登录/注册 PayPal 并授权 → 跳回 return_url（/paypal/connected-v5/onboarding/return?tracking_id=<tracking_id>）
  → Return 页：按 tracking_id / merchantIdInPayPal 匹配本地记录，自动刷新状态（见下）
  → GET status?tracking_id=   后端：GET /v1/customer/partners/{PARTNER_ID}/merchant-integrations?tracking_id=
  → 取到 merchant_id → GET .../merchant-integrations/{merchant_id}
  → payments_receivable && primary_email_confirmed → status = ready，否则 not_ready
```

Referral 请求体要点：
- `tracking_id`、`partner_config_override.return_url`（带 `?tracking_id=<tracking_id>`，和可选 logo）。
- `operations[0].operation = API_INTEGRATION`，`api_integration_preference.rest_api_integration`：`integration_method = PAYPAL`，`integration_type = THIRD_PARTY`，`third_party_details.features = [PAYMENT, REFUND, PARTNER_FEE]`（需要延迟放款时勾选 `DELAY_FUNDS_DISBURSEMENT`，Partner App 需启用该 feature）。
- `products` 由 Onboarding 复选框决定，默认 `["EXPRESS_CHECKOUT"]`，可选 `PAYMENT_METHODS`（Apple Pay / Google Pay）、`ADVANCED_VAULTING`（保存付款方式，需与 EXPRESS_CHECKOUT 或 PPCP 同时申请）、`PPCP`（完整支付功能）。所勾选的数组原样发给 PayPal，至少选择一个，组合是否获批由 PayPal 决定。
- `legal_consents = [{ type: SHARE_DATA_CONSENT, granted: true }]`。
- 商户预填信息（邮箱、国家等）来自页面表单。

Webhook：在 Partner REST App 中配置 `https://pp.cwen5.com/paypal/connected-v5/webhook-listener`，订阅 `MERCHANT.ONBOARDING.COMPLETED` 及需要测试的支付事件。将生成的 Webhook ID 设置为 `PAYPAL_CP_WEBHOOK_ID` 后重启服务，使用 Partner OAuth 验签。收到的事件独立保存至 `data/webhooks/connected-v5-webhooks.jsonl`，在 `/paypal/connected-v5/webhook-display` 查看（从首页产品卡片、侧边栏、移动端标签页或 Onboarding 页面进入；在 `demohub.products` 中登记 `webhook-display`，重启后加载）。未配置 ID 时仍记录事件并标记 `NOT_CONFIGURED`；验签成功的 onboarding 事件按 `tracking_id` 或 merchant_id 刷新本地状态。

页面区域：①创建链接表单 ②链接结果（可复制、可 Open ↗ 新标签、可 `partner.js` 站内 mini-browser 弹窗） ③商户列表（状态、merchant_id、刷新按钮） ④最近一次 API 的 `PayPal-Debug-Id` 和原始响应折叠区。

Signup link 的两种打开方式（对应 PayPal 文档「Add signup link to your site」）：
- 普通跳转：`action_url` 复制 / 新标签打开。
- `partner.js` mini-browser：页面加载 `https://www.paypal.com/webapps/merchantboarding/js/lib/lightbox/partner.js`，链接 `<a id="referral-partnerjs-link" data-paypal-button="true" target="PPFrame" href="<action_url>&displayMode=minibrowser">Sign up for PayPal</a>`（拿到 action_url 后由 JS 设置 href；URL 无 `?` 时用 `?`），点击在页内 PPFrame lightbox 打开 PayPal 注册流。

Return 页（`GET /paypal/connected-v5/onboarding/return`，2026-12-29 追加）：
- 展示 PayPal 回传的 query 参数（突出 `merchantIdInPayPal` / `merchantId`）。
- 自动记录 / 刷新：`tracking_id` 命中本地记录 → 若带 `merchantIdInPayPal` 且不同则更新 `merchant_id`；`tracking_id` 本地无记录 → 新建一条 pending 记录（带 merchant_id）；只有 `merchantIdInPayPal` 时按 `merchant_id` 找已有记录。匹配到记录后自动调用 merchant-integrations 刷新为 `ready` / `not_ready`（或维持 pending），页面展示状态 + `PayPal-Debug-Id`；刷新失败保留本地记录并显示错误，可回 onboarding 页 Check status。完全匹配不到时不写，提示回 onboarding 页查询。

配置用 URL 页面（2026-12-29 追加，供 PayPal onboarding 配置表单填写）：
- Logo URL：`/img/connected-v5-logo.png`（另存 `.svg` 源文件）。
- Return URL：`/paypal/connected-v5/onboarding/return`。
- Fee Table base URI：`/paypal/connected-v5/fee-table`（HTML 说明页，占位费率 + 三个 URL 清单）。

## 3. 付款页（CP4 / CP3 共用前端）

```
[ 商户下拉框（列出所有商户，未就绪置灰不可选；见 2026-12-29-design-connected-path-merchant-dropdown.md） ]   金额 / 币种（默认 USD）
[ Disbursement mode: INSTANT / DELAYED ] [ Platform fee: 2 × 订单币种（默认 2.00 USD） ]

( ) PayPal   ( ) Pay Later   ( ) Venmo   ( ) BCDC   ( ) ACDC 卡   ( ) Apple Pay   ( ) Google Pay

[ 对应控件的容器：只渲染当前选中的一个 ]
[ 结果区：showResult + PayPal-Debug-Id ]
[ DELAYED: Order ID + Disburse Money + API response ]
```

- SDK 加载（每个商户只加载**一次**全组件 SDK，2026-12-29 改）：`https://www.paypal.com/sdk/js?client-id=<PARTNER_CLIENT_ID>&merchant-id=<SELLER_MERCHANT_ID>&components=buttons,card-fields,funding-eligibility,applepay,googlepay&enable-funding=paylater,credit,venmo&buyer-country=US&currency=...`，脚本标签加 `data-partner-attribution-id=<BN_CODE>`。
- radio 切换**不再重载 SDK**（同 `jssdk-v5/buttons` 一次加载多组件模式）：每个支付方式一个持久 slot，首次选中才渲染对应控件，之后只切 `hidden`；Apple SDK 在页面 head 加载；Google Pay 的 `pay.google.com` SDK 在商户资格检查时加载，多个初始化共享加载 Promise。
- 换商户才重载 SDK（`merchant-id` 在 SDK URL 里）：重载前先调用 `window.paypal.__internal_destroy__()` 销毁旧实例（否则 `paypal-buttons` custom element / zoid 监听残留导致 Bootstrap Error），再移除旧脚本、置空 `window.paypal`、加载新 SDK；清空 slots。
- 每个 radio 首次渲染前按 SDK 能力检查资格，区分 SDK 加载、组件缺失、资格不足、检查及渲染异常；共享 SDK 失败清除 Promise 并提供重试入口。
- Apple Pay 支持 `pp.cwen5.com` 和当前商户映射的 `cpmerchant1.cwen5.com` / `cpmerchant2.cwen5.com`；其他域名显示切换提示。
- 页面 JS 用 IIFE，按 `window.DEMO` 读取 URL 和模式（`mode: 'cp4' | 'cp3'`），含 `inspect()` 和关键探针（前缀 `[CP-PROBE]`）。
- 捕获成功只认 `purchase_units[0].payments.captures[0].status === 'COMPLETED'`。

## 4. 后端 API

前缀 `/paypal/connected-v5/api/`。

| 路由 | 方法 | 说明 |
|---|---|---|
| `onboarding/create-referral` | POST | 生成接入链接，写入一条 `pending` 记录 |
| `onboarding/status` | GET | `?tracking_id=`，查 merchant-integrations 并更新本地状态 |
| `onboarding/merchants` | GET | 返回本地商户列表 |
| `checkout-cp4/create-order` | POST | body `{ merchantId, amount, currency, paymentMethod, disbursementMode }` |
| `checkout-cp4/capture-order` | POST | body `{ merchantId, orderId }` |
| `checkout-cp3/create-order` | POST | 同上 |
| `checkout-cp3/capture-order` | POST | 同上 |
| `checkout-cp3/disburse` / `checkout-cp4/disburse` | POST | `{ merchantId, orderId }`；先查询实际订单，核实商户、DELAYED 和已完成 capture 后调用 Referenced Payout |
| `checkout-cp4/card-client-token` | POST | ACDC 探针；CP3/CP4 无 Token 已验证可渲染卡字段，交易阶段仍待验证 |

### CP4 与 CP3 的差异（只在后端）

| | CP4 | CP3 |
|---|---|---|
| Authorization | `Bearer <partner token>` | `Bearer <partner token>` |
| 商户标识 | 请求头 `PayPal-Auth-Assertion` | 请求体 `purchase_units[0].payee.merchant_id` |
| `PayPal-Partner-Attribution-Id` | 必带 | 必带 |
| Vault 归属（todo 里再做） | 商户 | 平台 |

`PayPal-Auth-Assertion` 生成：`base64url({"alg":"none"}) + "." + base64url({"iss": <partner client id>, "payer_id": <seller merchant id>}) + "."`（末尾保留一个点）。

通用规则：
- 所有请求保存响应的 `PayPal-Debug-Id`，返回给前端并显示。
- `PayPal-Request-ID` 每次普通请求生成 UUID；Referenced Payout 使用由 capture ID 派生的固定 request ID 便于重试。
- CP3/CP4 保留 30 种订单币种下拉框，默认 USD，订单金额必须大于 2；PayPal 要求平台费币种与订单一致。零小数币种（JPY 等）的金额和费用使用整数格式。
- 所有七种支付方式的 `purchase_units[0].payment_instruction` 都包含 `disbursement_mode`（默认 INSTANT，可选 DELAYED）和 `platform_fees: [{ amount: { currency_code: <订单币种>, value: "2.00" } }]`（零小数币种为 `"2"`）。费用金额由后端固定。切换币种或商户域名保留放款模式。
- DELAYED 在 capture 成功后预填 Order ID，也可填入之前完成的 DELAYED Order ID 手动放款。后端先 GET `/v2/checkout/orders/{order_id}`（CP4 使用商户 Auth-Assertion，CP3 使用 Partner Token），校验 payee、payment_instruction 和 completed capture；再用 Partner Token + BN Code 调用 `POST /v1/payments/referenced-payouts-items`，`reference_id` 为 capture ID、`reference_type` 为 `TRANSACTION_ID`，展示 HTTP 状态、Debug-Id 和原始响应。参考 [PayPal delayed disbursement](https://developer.paypal.com/platforms/checkout/delayed-disbursement#5-disburse-money)。放款需要商户已授权 `DELAY_FUNDS_DISBURSEMENT`，平台费需要 `PARTNER_FEE`。
- 创建订单带行项目（沿用 `C.DEMO_ITEM`），让 PayPal 结账页完整展示。
- CP3、CP4 的所有七种支付方式共用 `purchase_units[0].invoice_id`（每次 Create Order 生成 UUID v4）与 `custom_id`（`connected-v5:<mode>:<merchantId>:<paymentMethod>`），用于订单跟踪与对账。
- buttons 类（`paypal` / `paylater` / `bcdc`）的 create-order body 带 `payment_source.paypal = { ...SANDBOX_BUYER, experience_context: EXPERIENCE_CONTEXT }`：预填买家 name / address / email / phone（PayPal 结账页与 BCDC 展开卡表单的 Billing address 预填）；`venmo` 不带 `payment_source`。
- 错误响应原样透传（含 `debug_id`），前端展示，不吞掉。

## 5. 数据

### 5.1 本地 JSON（第一期）

文件：`apps/demo-hub/data/connected-merchants.json`（加入 `.gitignore`），数组，每项：

```json
{
  "tracking_id": "demo-20261225-001",
  "merchant_id": "ABCDEFGHIJKLM",
  "referral_token": null,
  "partner_referral_id": null,
  "status": "ready",
  "payments_receivable": true,
  "primary_email_confirmed": true,
  "products": ["PPCP"],
  "capabilities": [],
  "created_at": "2026-12-25T08:00:00.000Z",
  "updated_at": "2026-12-25T08:10:00.000Z"
}
```

`status`：`pending`（链接已生成，商户未回来）、`ready`（可收款）、`not_ready`（已授权但不能收款，如邮箱未确认）。`merchant_id` 在 pending 时为 `null`。`products` 和 `capabilities` 来自 merchant-integrations 响应里的 `products[]`、`capabilities[]` 的名称和状态，原样保存，便于判断某支付方式是否开通。

`referral_token` 由创建 referral 的 `action_url` 中 `referralToken`（或 `token`）提取；`partner_referral_id` 从 HATEOAS `self` 链接的 `/v2/customer/partner-referrals/{partner_referral_id}` 提取，保留完整 ID。Onboarding 商户行提供 Get Referral Data，通过 `GET /paypal/connected-v5/api/onboarding/referral-data?tracking_id=...` 查询已保存的 `partner_referral_id`，服务端使用 Partner Access Token 调用 `GET /v2/customer/partner-referrals/{partner_referral_id}`，在 Latest API response 显示原始响应、HTTP 状态和 PayPal-Debug-Id。此查询可刷新 action_url。两字段为可空 text，旧记录允许缺失；重复创建更新到最新 referral，已有 merchant_id/status 保留。商户列表及状态接口仅返回商户摘要，referral 标识保留在服务端。

写入用"写临时文件再 rename"，避免半写损坏。

### 5.2 Supabase（用户手动执行，见 `2026-12-25-sql-connected-path-demo.md`）

- 表 `demohub.connected_merchants`，字段与 JSON 一一对应。
- 登记三个新产品到 `demohub.products`。
- 后续把 `config/connected-merchants.js` 的存储实现换成 Supabase，接口不变。

### 5.3 环境变量（`.env` 和 `.env.example` 新增）

`PAYPAL_CP_CLIENT_ID`、`PAYPAL_CP_CLIENT_SECRET`、`PAYPAL_CP_BN_CODE`、`PAYPAL_CP_PARTNER_ID`（partner 的 payer ID，用于 merchant-integrations 查询）。

## 6. 首页颜色

`paypal / connected-v5` 在 `DESIGN.md`「SDK 深浅色表」登记**橙色系**：`#FB923C`（主色，浅），深档 `#EA580C` 预留。这与"sdk 取 provider 品牌色家族"的原规则不同，是用户有意选择，登记时注明原因，避免与 v5/v6 的蓝色混淆。

## 7. 探针（沙盒阶段必须实测）

| 探针 | 目的 |
|---|---|
| Buttons / CardFields / ApplePay / GooglePay 实例的 `inspect()` | 确认对象结构和 `isEligible()` |
| `onApprove` 的 data、capture 响应全文 | 确认 payer、captures 字段 |
| CP4 下 ACDC 的 client token 请求和响应 | 确认是否需要 token、如何带 Auth-Assertion |
| merchant-integrations 响应全文 | 确认 `products`、`capabilities`、`oauth_integrations` 结构，决定 ready 判断 |
| 各支付方式的 `isEligible()` 结果 | 确认沙盒商户资格 |

结论记入 `docs/debug-log.md`，探针代码保留。

## 2026-12-30 付款组件实现补充

- 共用 SDK URL 包含 `components=buttons,card-fields,funding-eligibility,applepay,googlepay`、`enable-funding=paylater,credit,venmo`、`buyer-country=US`、当前币种和 `merchant-id`；商户切换串行加载并销毁旧 SDK。失败清空 Promise，显示 `Retry SDK loading`，可原地重试。radio 切换复用 SDK。
- Buttons（PayPal / Pay Later / Venmo / BCDC）逐一验证组件和明确的 funding source，再调用 `isEligible()` 并等待 `render()`。资格不足、检查异常和渲染失败分别提示；Pay Later 同时检查 `PAYLATER`、`CREDIT`，展示符合资格的按钮；BCDC 保留 `expandCardForm: true`。Venmo 沿用沙盒 `buyer-country=US` 模拟，资格由 SDK 决定。
- ACDC 验证 `CardFields` 组件及 `isEligible()`；等 Number / Expiry / CVV 三个字段渲染完成后启用 Pay Now，提交前调用 `getState()` 检查 `isFormValid`，失败、取消或提交结束后恢复按钮。现有 CP3/CP4 Client Token 探针保留，前端无需为本次初始化修复接入 Token。
- Apple Pay 两页在 head 加载 Apple 官方 SDK，检查 API/版本/支付能力及 PayPal `config().isEligible`；Google Pay 按需加载 SDK，失败可重试，检查 `allowedPaymentMethods`、`merchantInfo` 和 `isReadyToPay().result`，不要求已保存支付方式。

2026-12-30 已在部署于 `pp.cwen5.com` 的沙盒 CP3 和 CP4 页面选择 ready 商户并切至 ACDC，确认 `<script data-cp-sdk>` 无 `data-client-token`，卡号、有效期与 CVV 的 PayPal iframe 已渲染。结论仅覆盖 SDK 初始化及字段渲染。通用 v5 指南展示无 Token 的 CardFields 集成，Partner 指南示例含 Token；现阶段保留原有初始化路径和后端探针。实际 create/capture、不同商户及 CP4 Auth-Assertion 的 Token 行为仍待沙盒交易验证。参考 [v5 CardFields](https://developer.paypal.com/v5/expanded/integrate)、[Partner ACDC](https://developer.paypal.com/platforms/checkout/advanced/integrate/)。

## 付款方式列表

CP3/CP4 的 radio 纵向单列显示，当前支付控件在列表下方。所有支付方式 radio 初始隐藏；每个商户 PayPal SDK 加载后统一检查 PayPal/Pay Later+Credit/Venmo/BCDC Buttons、ACDC CardFields、Apple Pay 浏览器及 merchant config、Google Pay merchant config 与 isReadyToPay。仅 eligible 的 radio 显示，保留当前已选且 eligible 的方式，否则选中首个 eligible 方式；无 eligible 时显示提示。按钮仍在列表底部首次选中才渲染。Apple/Google 配置及 ACDC 实例复用资格检查所得结果。

## 2026-12-30 Apple Pay Partner 域名验证

- 两个固定测试域名：`demo-20251229-001` → `cpmerchant1.cwen5.com`；后续测试商户 → `cpmerchant2.cwen5.com`。通过商户 `tracking_id` 计算映射，现有 JSON 数据无需迁移；每个商户仍独立使用 `merchantId` 作为 Auth-Assertion。
- CP3 / CP4 商户下拉框切换时自动 `GET /paypal/connected-v5/api/applepay/domains?merchantId=...`；同时提供 Check Domain、Register Domain 按钮。注册走 `POST /paypal/connected-v5/api/applepay/domains`（body `merchantId`），成功后自动再次查询；展示 PayPal HTTP 状态、Debug-Id 和原始 JSON。服务端复用 `cpRequest`，对当前 ready 商户调用 Sandbox `/v1/customer/wallet-domains`，POST body 为 `provider_type: APPLE_PAY` + 该商户域名。CP3、CP4 均带商户 Auth-Assertion。 查询固定使用 `GET /v1/customer/wallet-domains?page_size=50`，页面显示 page_size、返回域名数量及完整 API 响应。 Unregister Domain 使用 `POST /paypal/connected-v5/api/applepay/domains/unregister`，以当前商户 Auth-Assertion 调用 PayPal `POST /v1/customer/unregister-wallet-domain`（`provider_type`、映射域名及 `reason`）；成功后重新 GET 检查注册状态。
- 在 `app.js` 域名重定向前直接响应 `/.well-known/apple-developer-merchantid-domain-association`，`pp.cwen5.com` 及两新域名共用已存在的 sandbox 文件，返回 HTTP 200 / `application/octet-stream`。该文件与 PayPal 官方下载内容 SHA-256 一致（9094 bytes）。原公网 pp 路径实际返回 302 到首页。
- 两个新 host 复用原 PayPal demo 服务。选择 ready 商户时，从 `pp.cwen5.com` 或另一测试域名直接导航到所选商户的映射 Host，保留 CP3/CP4、商户、币种、金额、支付方式；到达后自动选中并检查域名注册。同 Host 切换商户无需跨域跳转，Open checkout 链接仍可使用。取消选择（Select a merchant）时保留 CP3/CP4、币种与金额并返回 `pp.cwen5.com`，URL 不带 `merchantId`；商户域名仅保留已选商户的 CP3/CP4 Checkout、Connected-v5 API 和静态资源，访问其他 PayPal Demo 或无商户 Checkout 时重定向至 `pp.cwen5.com`，主页仍走 `demo.cwen5.com`。 Apple Pay 兼容原 pp 域名及选中商户的测试域名。新 host 的 Orders 回跳地址使用 HTTPS。

### 部署 / DNS

在 Cloudflare 添加 `cpmerchant1`、`cpmerchant2` 的 A 记录，指向现有 `pp.cwen5.com` 的 origin（截图为 `89.117.226.18`）。两域名反向代理应转发到 demo-hub 并保留 Host，TLS 生效后验证：

```bash
curl -sS -o /dev/null -D - https://cpmerchant1.cwen5.com/.well-known/apple-developer-merchantid-domain-association
curl -sS -o /dev/null -D - https://cpmerchant2.cwen5.com/.well-known/apple-developer-merchantid-domain-association
```

预期 HTTP 200、`Content-Type: application/octet-stream`、无 Location。打开任一 CP3/CP4 页面，选择相应商户，点击 Register Domain 后确认 HTTP 201 及后续 GET 200 / Registered。使用两商户分别测试，保留现有 pp 注册。参考 [PayPal Partner Apple Pay - Set up your testing environment](https://developer.paypal.com/platforms/checkout/apm/apple-pay#3-set-up-your-testing-environment)。
