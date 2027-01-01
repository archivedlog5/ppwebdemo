# 实现计划：Connected Path Demo v2

日期：2026-12-29 · 取代 `2026-12-25-plan-connected-path-demo-v1.md`

> **For agentic workers:** 按 Task 顺序执行，每步完成并验证后再进入下一步。步骤用 `- [ ]` 跟踪。按项目规则**不执行任何 git 操作**（v1 里的 commit 步骤全部去掉）。

**Goal:** 在 demo-hub 实现 PayPal Connected Path（PPCP）三个产品：onboarding、checkout-cp4、checkout-cp3；付款页顶部商户下拉框列出所有商户、未就绪置灰。

**Architecture:** Express 路由按 `/{provider}/{sdk_version}/{product_key}` 三层结构，每个产品独立路由文件；共享后端模块 `config/paypal-cp.js`（partner token、Auth-Assertion、通用请求头）与 `config/connected-merchants.js`（本地 JSON 读写）；CP4/CP3 共用前端 `public/js/paypal/connected-v5/checkout.js`，差异只在后端请求头/请求体；EJS 只注入 `window.DEMO`。

**Tech Stack:** Node.js + Express + EJS + Vanilla JS（IIFE）+ node-fetch；测试用 Node 内置 `node:test`（无新增依赖）。

**Spec:**
- 需求：`docs/ppintdocs/connected_path/2026-12-25-req-connected-path-demo.md`
- 设计：`docs/ppintdocs/connected_path/2026-12-25-design-connected-path-demo.md`
- 商户下拉框设计：`docs/ppintdocs/connected_path/2026-12-29-design-connected-path-merchant-dropdown.md`
- 资料：`docs/ppintdocs/connected_path/connected_path_partner_integration.md`
- SQL：`docs/ppintdocs/connected_path/2026-12-25-sql-connected-path-demo.md`

## Global Constraints

- 不执行任何 git 操作（CLAUDE.md「Git 规则」）。
- 凭证只从 `.env` 读：`PAYPAL_CP_CLIENT_ID`、`PAYPAL_CP_CLIENT_SECRET`、`PAYPAL_CP_BN_CODE`、`PAYPAL_CP_PARTNER_ID`；绝不 hardcode。
- 每个 PayPal 请求必带 `PayPal-Partner-Attribution-Id`（BN Code）和 `PayPal-Request-ID`（UUID）；保存响应头 `PayPal-Debug-Id` 并返回给前端展示。
- CP4 用请求头 `PayPal-Auth-Assertion` 标识商户；CP3 用请求体 `purchase_units[0].payee.merchant_id`。
- capture 成功只认 `purchase_units[0].payments.captures[0].status === 'COMPLETED'`。
- 每个产品独立路由文件 + 独立 EJS；EJS 只注入 `window.DEMO`；JS 用 IIFE，含 `inspect()` 与 `[CP-PROBE]` 探针。
- 金额/币种沿用 `config/constants.js` 的 `validateAmount`、`buildOrderBody`、30 币种白名单、零小数位取整。
- 商户下拉框（2026-12-29 设计）：原生 `<select>` + `<optgroup>`；「可收款」组 `ready` 可选；「未就绪」组 `pending` / `not_ready` 用 `<option disabled>` 置灰 + 状态标签；初始占位「请选择商户」不自动选中；未选时不加载 SDK；切换商户销毁并重载 SDK；无商户时提示并附 `/paypal/connected-v5/onboarding` 链接。
- 本地 JSON：`apps/demo-hub/data/connected-merchants.json`，临时文件 + rename 原子写。
- 当前环境没有 `PAYPAL_CP_*` 值，涉及 PayPal 网络调用的部分只能人工/沙盒验证；本地可验证的是页面渲染、纯函数单测、merchant 列表接口。

## Review Focus

- 商户下拉框遇到未知 `status` 值：应禁用并原样显示，不崩溃 → Task 3 前端逻辑按 3 种状态白名单渲染，其余归入「未就绪」组。
- `connected-merchants.json` 不存在 / 为空 / 损坏：`list()` 返回 `[]`，接口返回空数组，页面显示「暂无商户」→ Task 1 单测覆盖 ENOENT 与非法 JSON。
- `create-referral` 复用已存在的 `tracking_id`：不把已 `ready` 的记录降级为 `pending` → Task 2 逻辑 + 单测。
- `status` 查询返回的 merchant-integrations 结构形状不确定（`merchant_id` 可能在顶层或数组里）：用提取函数兼容常见形状 → Task 2。
- CP3 capture 不能带 `PayPal-Auth-Assertion`，CP4 必须带 → Task 4 的请求头断言测试。

---

### Task 1: 前置 + 共享模块

**Files:**
- Modify: `.gitignore`（根，加 `apps/demo-hub/data/connected-merchants.json`）
- Modify: `apps/demo-hub/.env.example`、`apps/demo-hub/.env`（加 4 个空 `PAYPAL_CP_*` 键）
- Create: `apps/demo-hub/src/config/paypal-cp.js`
- Create: `apps/demo-hub/src/config/connected-merchants.js`
- Create: `apps/demo-hub/test/connected-path.test.js`
- Modify: `apps/demo-hub/package.json`（加 `"test": "node --test test/"`）

**Interfaces:**
- `paypal-cp.js` exports:
  - `getPartnerToken(): Promise<string>` — partner client credentials，8h 缓存
  - `buildAuthAssertion(merchantId: string): string` — `base64url({"alg":"none"}) + "." + base64url({"iss": PAYPAL_CP_CLIENT_ID, "payer_id": merchantId}) + "."`
  - `buildPartnerHeaders(token: string, { merchantId?, requestId? } = {}): object` — 纯函数，返回 `Authorization`、`Content-Type`、`Prefer`、`PayPal-Partner-Attribution-Id`、`PayPal-Request-ID`，有 `merchantId` 时加 `PayPal-Auth-Assertion`
  - `partnerHeaders({ merchantId? } = {}): Promise<object>` — 取 token + `buildPartnerHeaders` + 随机 UUID
  - `cpRequest(path: string, { method?, body?, merchantId? } = {}): Promise<{ ok, status, data, debugId }>`
  - `buildConnectedOrderBody({ amount, currency, paymentMethod, merchantId, mode, returnUrl, cardholderName?, billingAddress?, scaMethod?, email? }): object` — 基于 `buildOrderBody`；`mode === 'cp3'` 时 `purchase_units[0].payee.merchant_id = merchantId`；`acdc` → `payment_source.card`；`applepay` → `payment_source.apple_pay.experience_context`；`googlepay` → `payment_source.google_pay`（含 `SANDBOX_PHONE`、可选 `email_address`、`experience_context`、`attributes.verification.method`）
- `connected-merchants.js` exports:
  - `list(): Promise<Array>`（文件不存在/非法 JSON → `[]`）
  - `findByTrackingId(trackingId): Promise<object|null>`
  - `findByMerchantId(merchantId): Promise<object|null>`
  - `upsertByTrackingId(record): Promise<object>`（新增 `created_at`/`updated_at`；合并保留 `created_at`）
  - `updateByTrackingId(trackingId, patch): Promise<object|null>`
  - 记录形状：`{ tracking_id, merchant_id, status: 'pending'|'ready'|'not_ready', payments_receivable, primary_email_confirmed, products, capabilities, created_at, updated_at }`
  - 文件路径可用 `CONNECTED_MERCHANTS_FILE` 覆盖（测试用）

- [x] **Step 1: 写失败测试** `test/connected-path.test.js`
  - `buildAuthAssertion('ABCDEFGHIJKLM')`：按 `.` 分三段、第三段为空串、第一段解出 `{"alg":"none"}`、第二段解出 `{ iss: PAYPAL_CP_CLIENT_ID, payer_id: 'ABCDEFGHIJKLM' }`、无 `+` `/` `=`
  - `buildPartnerHeaders('tok', { merchantId: 'M1', requestId: 'req-1' })`：含 `Authorization: Bearer tok`、`PayPal-Partner-Attribution-Id`、`PayPal-Request-ID: req-1`、`PayPal-Auth-Assertion`；不传 `merchantId` 时**没有** `PayPal-Auth-Assertion`
  - `buildConnectedOrderBody`：CP4 + paypal → `purchase_units[0].payee` 为 undefined 且无 `payment_source`；CP3 → `purchase_units[0].payee.merchant_id === 'M1'`；acdc → `payment_source.card.name`；applepay → `payment_source.apple_pay.experience_context.return_url`；googlepay → `payment_source.google_pay.phone_number`
  - `connected-merchants`：指向临时文件 → 空文件不存在时 `list()` 为 `[]`；`upsertByTrackingId` 新增后 `status === 'pending'`、`merchant_id === null`；再次 upsert 保留 `created_at`；`updateByTrackingId` 更新 `status: 'ready'`；非法 JSON 文件 `list()` 为 `[]`
- [x] **Step 2: 运行测试确认失败** — `cd apps/demo-hub && npm test` → 因模块不存在 FAIL
- [x] **Step 3: 实现 `paypal-cp.js`、`connected-merchants.js`、`.gitignore`、`.env*`、`package.json`**
- [x] **Step 4: 运行 `npm test` 确认通过**
- [x] **Step 5: 验证 `node -e "require('./src/config/paypal-cp')"` 无语法错误**

### Task 2: Onboarding 产品（含 webhook 处理）

**Files:**
- Create: `apps/demo-hub/src/routes/paypal/connected-v5/onboarding.js`
- Create: `apps/demo-hub/src/views/paypal/connected-v5/onboarding.ejs`
- Create: `apps/demo-hub/src/public/js/paypal/connected-v5/onboarding.js`
- Modify: `apps/demo-hub/src/routes/paypal/jssdk-v5/webhook-listener.js`（`MERCHANT.ONBOARDING.COMPLETED` 时调用 `handleOnboardingCompleted`）

**Interfaces:**
- 路由（挂载在 `/paypal/connected-v5`）：
  - `GET /onboarding`
  - `POST /api/onboarding/create-referral` body `{ tracking_id, email_address?, country?, business_name? }` → `{ tracking_id, action_url, debugId, response }`；失败 `{ error, details, debugId }`
  - `GET /api/onboarding/status?tracking_id=` → `{ merchant, debugIds, response }`
  - `GET /api/onboarding/merchants` → `{ merchants: [...] }`
- `module.exports = router` 且 `router.handleOnboardingCompleted = handleOnboardingCompleted(eventBody)`
- Referral 请求体：`tracking_id`、`partner_config_override.return_url`、`operations[0]`（`API_INTEGRATION` / `PAYPAL` / `THIRD_PARTY` / `features: [PAYMENT, REFUND, PARTNER_FEE]`）、`products: [PPCP]`、`legal_consents: [{ type: SHARE_DATA_CONSENT, granted: true }]`，可选预填 `email_address`、`business_entity.business_name`
- 状态刷新：`GET /v1/customer/partners/{PAYPAL_CP_PARTNER_ID}/merchant-integrations?tracking_id=` 取 `merchant_id`（兼容顶层或数组），再 `GET .../merchant-integrations/{merchant_id}` 取 `payments_receivable`、`primary_email_confirmed`、`products`、`capabilities`；`ready` 当且仅当两个布尔都为 true，否则 `not_ready`
- webhook：`event_type === 'MERCHANT.ONBOARDING.COMPLETED'` 时按 `resource.tracking_id` 或 `resource.merchant_id` 找本地记录并刷新；找不到则忽略并 log

- [x] **Step 1: 写失败测试**（追加到 `test/connected-path.test.js`）：`extractMerchantId` 兼容 `{ merchant_id }`、`{ merchant_integrations: [{ merchant_id }] }`、`[{ merchant_id }]`；`deriveStatus({ payments_receivable, primary_email_confirmed })` → `ready` / `not_ready`
- [x] **Step 2: 运行测试确认失败**
- [x] **Step 3: 实现路由 / EJS（四区块：①创建链接表单 ②链接结果可复制 ③商户列表含状态/merchant_id/刷新按钮 ④最近一次 API 的 PayPal-Debug-Id 与原始响应 `<details>`）/ 前端 JS**
- [x] **Step 4: 运行 `npm test` 通过；curl `GET /api/onboarding/merchants`（若可启动）返回 `{"merchants":[]}`**

### Task 3: 付款页 CP4（商户下拉框 + 7 个 radio）

**Files:**
- Create: `apps/demo-hub/src/routes/paypal/connected-v5/checkout-cp4.js`
- Create: `apps/demo-hub/src/views/paypal/connected-v5/checkout-cp4.ejs`
- Create: `apps/demo-hub/src/public/js/paypal/connected-v5/checkout.js`（CP4/CP3 共用）
- Modify: `test/connected-path.test.js`（CP4 路由的 body/header 断言）

**Interfaces:**
- 路由（挂载在 `/paypal/connected-v5`）：
  - `GET /checkout-cp4` — 渲染，传 `partnerClientId`、`bnCode`、`defaultAmount`、`currency`、`mode: 'cp4'`、`sandboxBilling`、`sandboxShipping`、`sandboxPhone`
  - `POST /api/checkout-cp4/create-order` body `{ merchantId, amount, currency, paymentMethod, cardholderName?, billingAddress?, scaMethod?, email? }` → `{ id, debugId }`；请求带 `PayPal-Auth-Assertion(merchantId)`
  - `POST /api/checkout-cp4/capture-order` body `{ merchantId, orderId }` → `{ ...data, debugId }`；请求带 `PayPal-Auth-Assertion(merchantId)`
  - `GET /api/checkout-cp4/order/:orderID?merchantId=` → `{ ...data, debugId }`（ACDC 3DS / Google Pay 3DS 用）
  - `POST /api/checkout-cp4/card-client-token` body `{ merchantId }` → `{ clientToken, debugId }`（探针项，前端暂不使用）
- `checkout.js`：`window.DEMO = { mode, partnerClientId, bnCode, defaultAmount, currency, urls: { createOrder, captureOrder, getOrder, merchants }, billing, shipping, phone }`
  - 下拉框行为严格按 2026-12-29 设计（分组、置灰、标签、占位、空列表提示）
  - radio 7 项：`paypal / paylater / venmo / bcdc / acdc / applepay / googlepay`
  - SDK 动态加载：`https://www.paypal.com/sdk/js?client-id=<partnerClientId>&merchant-id=<merchantId>&components=<...>&currency=<...>`，脚本加 `data-partner-attribution-id`；切商户/切 radio 先移除旧脚本再加载；`card-fields`、`buttons`（`enable-funding=paylater,venmo`）、`applepay`、`googlepay`（额外加载 `https://pay.google.com/gp/p/js/pay.js`）
  - 每个 radio 渲染前 `isEligible()`；不可用显示 `该商户不可用：<原因>`
  - Apple Pay 支持原 `pp.cwen5.com` 和映射后的两个测试域名，其他 host 显示提示
  - 每次响应更新 `PayPal-Debug-Id` 显示

- [x] **Step 1: 写失败测试**：CP4 create-order 的 header 断言（带 `PayPal-Auth-Assertion`）、capture 的 header 断言、`buildConnectedOrderBody` 的 CP4 断言已覆盖
- [x] **Step 2: 运行测试确认失败**
- [x] **Step 3: 实现路由 / EJS / `checkout.js`**
- [x] **Step 4: 运行 `npm test` 通过**

### Task 4: 付款页 CP3

**Files:**
- Create: `apps/demo-hub/src/routes/paypal/connected-v5/checkout-cp3.js`
- Create: `apps/demo-hub/src/views/paypal/connected-v5/checkout-cp3.ejs`
- Modify: `test/connected-path.test.js`

**Interfaces:** 同 Task 3，差异：
- CP3 create-order：`purchase_units[0].payee.merchant_id = merchantId`，**不带** `PayPal-Auth-Assertion`
- CP3 capture / order / card-client-token：不带 `PayPal-Auth-Assertion`
- 复用 `public/js/paypal/connected-v5/checkout.js`，EJS 仅 `mode: 'cp3'` 与 URL 不同

- [x] **Step 1: 写失败测试**：CP3 create-order body 含 `payee.merchant_id`、header 无 `PayPal-Auth-Assertion`
- [x] **Step 2: 运行测试确认失败**
- [x] **Step 3: 实现路由 / EJS**
- [x] **Step 4: 运行 `npm test` 通过**

### Task 5: 挂载 + 首页登记

**Files:**
- Modify: `apps/demo-hub/src/app.js`（`const cp = '/paypal/connected-v5'` 挂 3 个路由）
- Modify: `apps/demo-hub/DESIGN.md`（SDK 深浅色表加 `paypal / connected-v5 | #FB923C | 橙家族（有意区分，深档 #EA580C 预留）| ✅ 已建（3 demo）`）

- [x] **Step 1: 挂载路由；DESIGN.md 登记橙色**
- [x] **Step 2: 验证** — 启动 `npm run dev`（需 Supabase 可达）后 curl 三个页面 200；不可达时至少 `node -e "require('./src/app')"` 不抛语法错误

### Task 6: 文档收尾

**Files:**
- Modify: `apps/demo-hub/docs/todos.md`、`docs/progress.md`、`docs/test-cases.md`、`docs/debug-log.md`
- Modify: `apps/demo-hub/docs/ppintdocs/connected_path/2026-12-25-todo-connected-path-demo.md`（按实际状态勾选）

- [x] **Step 1: 更新 todos / progress / test-cases（新增 CP 用例，含下拉框分组置灰）/ debug-log（探针待确认项）/ ppintdocs/connected_path todo**

---

## 追加（2026-12-29）：Return 页自动记录/刷新 + 配置用 URL 页面

- `GET /onboarding/return`：展示 PayPal 回传 query；按 `tracking_id`（优先）或 `merchantIdInPayPal` 匹配本地记录——命中且 merchantId 不同则更新 `merchant_id`；`tracking_id` 无记录则新建 pending 记录；随后自动 `refreshMerchant` 刷新为 `ready` / `not_ready` 并展示 `PayPal-Debug-Id`；刷新失败保留本地记录并提示；完全匹配不到不写，提示回 onboarding 页。
- `POST api/onboarding/create-referral` 的 `return_url` 改为 `/paypal/connected-v5/onboarding/return?tracking_id=<tracking_id>`。
- 支持页面：`GET /fee-table`（Fee Table base URI，HTML 说明页，占位费率 + 三个 URL 清单）、`public/img/connected-v5-logo.png|.svg`（Logo URL）。
- 测试：`test/connected-path.test.js` 新增 `reconcileReturnMerchant` 用例（共 15 条）。
- Onboarding 页 action_url 区新增 `partner.js` mini-browser 弹窗链接（`data-paypal-button="true"`、`target="PPFrame"`、`href=<action_url>&displayMode=minibrowser`，页面加载 partner.js）。
- 付款页 SDK 改为「每商户加载一次全组件」：`components=buttons,card-fields,funding-eligibility,applepay,googlepay` + `enable-funding=paylater,venmo` + `buyer-country=US`；radio 切换只切 slot 显示 / 首次选中懒初始化，不重载 SDK；换商户才重载（先 `__internal_destroy__`）。

## 追加（2026-12-30）：全支付方式资格与错误处理

- 共用 SDK URL 包含 `components=buttons,card-fields,funding-eligibility,applepay,googlepay`、`enable-funding=paylater,credit,venmo`、`buyer-country=US`、当前币种和 `merchant-id`；商户切换串行加载并销毁旧 SDK。失败清空 Promise，显示 `Retry SDK loading`，可原地重试。radio 切换复用 SDK。
- Buttons（PayPal / Pay Later / Venmo / BCDC）逐一验证组件和明确的 funding source，再调用 `isEligible()` 并等待 `render()`。资格不足、检查异常和渲染失败分别提示；Pay Later 同时检查 `PAYLATER`、`CREDIT`，展示符合资格的按钮；BCDC 保留 `expandCardForm: true`。Venmo 沿用沙盒 `buyer-country=US` 模拟，资格由 SDK 决定。
- ACDC 验证 `CardFields` 组件及 `isEligible()`；等 Number / Expiry / CVV 三个字段渲染完成后启用 Pay Now，提交前调用 `getState()` 检查 `isFormValid`，失败、取消或提交结束后恢复按钮。现有 CP3/CP4 Client Token 探针保留，前端无需为本次初始化修复接入 Token。
- Apple Pay 两页在 head 加载 Apple 官方 SDK，检查 API/版本/支付能力及 PayPal `config().isEligible`；Google Pay 按需加载 SDK，失败可重试，检查 `allowedPaymentMethods`、`merchantInfo` 和 `isReadyToPay().result`，不要求已保存支付方式。

2026-12-30 已在部署于 `pp.cwen5.com` 的沙盒 CP3 和 CP4 页面选择 ready 商户并切至 ACDC，确认 `<script data-cp-sdk>` 无 `data-client-token`，卡号、有效期与 CVV 的 PayPal iframe 已渲染。结论仅覆盖 SDK 初始化及字段渲染。通用 v5 指南展示无 Token 的 CardFields 集成，Partner 指南示例含 Token；现阶段保留原有初始化路径和后端探针。实际 create/capture、不同商户及 CP4 Auth-Assertion 的 Token 行为仍待沙盒交易验证。参考 [v5 CardFields](https://developer.paypal.com/v5/expanded/integrate)、[Partner ACDC](https://developer.paypal.com/platforms/checkout/advanced/integrate/)。

- [x] 共享 `checkout.js` 实现及两页 Apple SDK 配置。
- [x] `test/connected-checkout.test.js` 新增 21 项回归，`npm test` 37/37；Apple Pay / Google Pay 临时模拟回归 23/23。
- [x] 同步需求、设计、计划、待办、进度、调试和测试记录。
- [ ] 最新部署后 CP3/CP4 真实沙盒交易和全 radio 浏览器复测。

## 追加（2026-12-30）：Apple Pay Partner 域名 API

- 两个固定测试域名：`demo-20251229-001` → `cpmerchant1.cwen5.com`；后续测试商户 → `cpmerchant2.cwen5.com`。通过商户 `tracking_id` 计算映射，现有 JSON 数据无需迁移；每个商户仍独立使用 `merchantId` 作为 Auth-Assertion。
- CP3 / CP4 商户下拉框切换时自动 `GET /paypal/connected-v5/api/applepay/domains?merchantId=...`；同时提供 Check Domain、Register Domain 按钮。注册走 `POST /paypal/connected-v5/api/applepay/domains`（body `merchantId`），成功后自动再次查询；展示 PayPal HTTP 状态、Debug-Id 和原始 JSON。服务端复用 `cpRequest`，对当前 ready 商户调用 Sandbox `/v1/customer/wallet-domains`，POST body 为 `provider_type: APPLE_PAY` + 该商户域名。CP3、CP4 均带商户 Auth-Assertion。
- 在 `app.js` 域名重定向前直接响应 `/.well-known/apple-developer-merchantid-domain-association`，`pp.cwen5.com` 及两新域名共用已存在的 sandbox 文件，返回 HTTP 200 / `application/octet-stream`。该文件与 PayPal 官方下载内容 SHA-256 一致（9094 bytes）。原公网 pp 路径实际返回 302 到首页。
- 两个新 host 复用原 PayPal demo 服务。选择 ready 商户时，从 `pp.cwen5.com` 或另一测试域名直接导航到所选商户的映射 Host，保留 CP3/CP4、商户、币种、金额、支付方式；到达后自动选中并检查域名注册。同 Host 切换商户无需跨域跳转，Open checkout 链接仍可使用。取消选择（Select a merchant）时保留 CP3/CP4、币种与金额并返回 `pp.cwen5.com`，URL 不带 `merchantId`；商户域名仅保留已选商户的 CP3/CP4 Checkout、Connected-v5 API 和静态资源，访问其他 PayPal Demo 或无商户 Checkout 时重定向至 `pp.cwen5.com`，主页仍走 `demo.cwen5.com`。 Apple Pay 兼容原 pp 域名及选中商户的测试域名。新 host 的 Orders 回跳地址使用 HTTPS。

**验证**：`npm test` 47/47，新增 `test/connected-applepay-domains.test.js` 10 项覆盖三个 Host 的验证文件 HTTP 200 / 字节一致、CP3/CP4 页面、商户映射、GET/POST 请求、API 失败、未就绪商户、注册状态解析。HTTP 回归使用真实本地 Express 路由和模拟 PayPal API，未提交真实域名注册；待 DNS 与反向代理配置、部署后测试 PayPal Sandbox GET/POST 和 Apple Pay 付款。
