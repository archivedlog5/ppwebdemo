# demo-hub — Progress Log

## 2026-12-30 — Connected-v5 Apple Pay Partner 域名验证

- 两个固定测试域名：`demo-20251229-001` → `cpmerchant1.cwen5.com`；后续测试商户 → `cpmerchant2.cwen5.com`。通过商户 `tracking_id` 计算映射，现有 JSON 数据无需迁移；每个商户仍独立使用 `merchantId` 作为 Auth-Assertion。
- CP3 / CP4 商户下拉框切换时自动 `GET /paypal/connected-v5/api/applepay/domains?merchantId=...`；同时提供 Check Domain、Register Domain 按钮。注册走 `POST /paypal/connected-v5/api/applepay/domains`（body `merchantId`），成功后自动再次查询；展示 PayPal HTTP 状态、Debug-Id 和原始 JSON。服务端复用 `cpRequest`，对当前 ready 商户调用 Sandbox `/v1/customer/wallet-domains`，POST body 为 `provider_type: APPLE_PAY` + 该商户域名。CP3、CP4 均带商户 Auth-Assertion。
- 在 `app.js` 域名重定向前直接响应 `/.well-known/apple-developer-merchantid-domain-association`，`pp.cwen5.com` 及两新域名共用已存在的 sandbox 文件，返回 HTTP 200 / `application/octet-stream`。该文件与 PayPal 官方下载内容 SHA-256 一致（9094 bytes）。原公网 pp 路径实际返回 302 到首页。
- 两个新 host 复用原 PayPal demo 服务，Open checkout 链接保留商户参数、币种、金额；对应域名打开后自动选中该 ready 商户，Apple Pay 兼容原 pp 域名及选中商户的测试域名。新 host 的 Orders 回跳地址使用 HTTPS。

**验证**：`npm test` 47/47，新增 `test/connected-applepay-domains.test.js` 10 项覆盖三个 Host 的验证文件 HTTP 200 / 字节一致、CP3/CP4 页面、商户映射、GET/POST 请求、API 失败、未就绪商户、注册状态解析。HTTP 回归使用真实本地 Express 路由和模拟 PayPal API，未提交真实域名注册；待 DNS 与反向代理配置、部署后测试 PayPal Sandbox GET/POST 和 Apple Pay 付款。

---

## 2026-12-30 — Connected-v5 支付 SDK 和资格检查加固

- 共用 SDK URL 包含 `components=buttons,card-fields,funding-eligibility,applepay,googlepay`、`enable-funding=paylater,credit,venmo`、`buyer-country=US`、当前币种和 `merchant-id`；商户切换串行加载并销毁旧 SDK。失败清空 Promise，显示 `Retry SDK loading`，可原地重试。radio 切换复用 SDK。
- Buttons（PayPal / Pay Later / Venmo / BCDC）逐一验证组件和明确的 funding source，再调用 `isEligible()` 并等待 `render()`。资格不足、检查异常和渲染失败分别提示；Pay Later 同时检查 `PAYLATER`、`CREDIT`，展示符合资格的按钮；BCDC 保留 `expandCardForm: true`。Venmo 沿用沙盒 `buyer-country=US` 模拟，资格由 SDK 决定。
- ACDC 验证 `CardFields` 组件及 `isEligible()`；等 Number / Expiry / CVV 三个字段渲染完成后启用 Pay Now，提交前调用 `getState()` 检查 `isFormValid`，失败、取消或提交结束后恢复按钮。现有 CP3/CP4 Client Token 探针保留，前端无需为本次初始化修复接入 Token。
- Apple Pay 两页在 head 加载 Apple 官方 SDK，检查 API/版本/支付能力及 PayPal `config().isEligible`；Google Pay 按需加载 SDK，失败可重试，检查 `allowedPaymentMethods`、`merchantInfo` 和 `isReadyToPay().result`，不要求已保存支付方式。

**验证**：`npm test` 37/37（新增 `connected-checkout.test.js` 21 项）；Apple Pay 10 项和 Google Pay 13 项临时模拟回归全部通过；JS 语法检查通过。

2026-12-30 已在部署于 `pp.cwen5.com` 的沙盒 CP3 和 CP4 页面选择 ready 商户并切至 ACDC，确认 `<script data-cp-sdk>` 无 `data-client-token`，卡号、有效期与 CVV 的 PayPal iframe 已渲染。结论仅覆盖 SDK 初始化及字段渲染。通用 v5 指南展示无 Token 的 CardFields 集成，Partner 指南示例含 Token；现阶段保留原有初始化路径和后端探针。实际 create/capture、不同商户及 CP4 Auth-Assertion 的 Token 行为仍待沙盒交易验证。参考 [v5 CardFields](https://developer.paypal.com/v5/expanded/integrate)、[Partner ACDC](https://developer.paypal.com/platforms/checkout/advanced/integrate/)。

本次变更已完成本地测试，更新代码后的真实支付验证待完成。

---

---

## 2026-12-29 — connected-v5：buttons 类 create-order 预填 Billing address（payment_source.paypal）

- `src/config/paypal-cp.js` 的 `buildConnectedOrderBody`：`paypal` / `paylater` / `bcdc` 的 create-order body 增加
  `payment_source.paypal = { ...SANDBOX_BUYER, experience_context: EXPERIENCE_CONTEXT }`
  （name / address / email / phone 预填；PayPal 结账页与 BCDC 展开卡表单的 Billing address 自动带入）；`venmo` 不变（不带 payment_source）
- 测试：`test/connected-path.test.js` 更新/新增用例（共 16 条）
- **验证**：`npm test` 16/16；本地 harness + 真实沙盒凭据 POST create-order：`paypal` → id `14H46305ML181372M`、`bcdc` → id `7WN046702J6794931`（均 200 带 debugId，payment_source 被沙盒接受）
- 文档：design §4 通用规则、test-cases（CP-UT3）

**改动文件：**
- `apps/demo-hub/src/config/paypal-cp.js`
- `apps/demo-hub/test/connected-path.test.js`
- `apps/demo-hub/docs/progress.md`（本条目）、`docs/test-cases.md`
- `apps/demo-hub/docs/ppintdocs/connected_path/2026-12-25-design-connected-path-demo.md`

---

## 2026-12-29 — connected-v5 付款页：SDK 每商户只加载一次（全组件 + buyer-country=US）

- 按讨论的方案 A 重构 `public/js/paypal/connected-v5/checkout.js`：
  - SDK URL 固定为 `components=buttons,card-fields,funding-eligibility,applepay,googlepay&enable-funding=paylater,venmo&buyer-country=US&currency=...`，每个商户只加载一次
  - radio 切换不再重载 SDK：每个支付方式一个持久 `.cp-method-slot`，首次选中才渲染对应控件，之后只切 `hidden`；Google Pay 的 `pay.google.com` 脚本首次选中时懒加载；Apple Pay / Google Pay 异步回调用 `slot.isConnected` 防陈旧
  - 换商户才重载：`removeSdk()` 先 `window.paypal.__internal_destroy__()` 再移除脚本 / 置空 `window.paypal`，清空 slots 后按新商户重新加载
  - 移除旧的 `renderSeq` 机制
- `checkout-cp4.ejs` / `checkout-cp3.ejs`：占位 `<p>` 加 `id="payment-placeholder"`
- 文档同步：design §3 SDK 加载规则、plan v2 追加、`CLAUDE.md`、test-cases（CP12 改写 + CP13/CP14）、progress
- **验证**：headless Chrome + 真实 `PAYPAL_CP_*`：CP4 选商户只加载 1 次 SDK（`load PayPal SDK (all components)` 1 条），7 个 radio 依次切换 `window.paypal` 引用不变、slot 显隐正确、PayPal / Pay Later / BCDC / ACDC `isEligible=true`、Venmo `false` 显示不可用、Apple Pay localhost 提示、Google Pay config 正常；CP3 同样 1 次加载、0 异常；同商户重选（销毁+重载）后 Buttons / Applepay / CardFields / Googlepay 均在、无 Bootstrap Error；`npm test` 15/15

**改动文件：**
- `apps/demo-hub/src/public/js/paypal/connected-v5/checkout.js`
- `apps/demo-hub/src/views/paypal/connected-v5/checkout-cp4.ejs`
- `apps/demo-hub/src/views/paypal/connected-v5/checkout-cp3.ejs`
- `apps/demo-hub/CLAUDE.md`
- `apps/demo-hub/docs/progress.md`（本条目）、`docs/test-cases.md`
- `apps/demo-hub/docs/ppintdocs/connected_path/2026-12-25-design-connected-path-demo.md`
- `apps/demo-hub/docs/ppintdocs/connected_path/2026-12-29-plan-connected-path-demo-v2.md`

---

## 2026-12-29 — 修复 connected-v5 付款页切换 radio 报 `window.paypal.Buttons is not a function`

- **根因**：重载 PayPal SDK 时没调用 SDK 自身 teardown，旧实例的 `paypal-buttons` custom element / zoid 监听还在，新 SDK bootstrap 抛 `Can not register multiple components with the same tag: paypal-buttons` / `Request listener already exists ...`，`Buttons` 挂不上新 `window.paypal`
- **修复**：`public/js/paypal/connected-v5/checkout.js` 的 `removeSdk()` 在移除 script 前先调用 `window.paypal.__internal_destroy__()`（try/catch 包裹）
- CP4 / CP3 共用 `checkout.js`，两者一起修好
- **验证**：headless Chrome + 本地 harness + 真实凭据：CP4 merchant → Pay Later → PayPal、CP3 merchant → BCDC → PayPal 均 `typeof window.paypal.Buttons === 'function'`、`isEligible: true`、无 Bootstrap Error；`npm test` 15/15
- 详见 `docs/debug-log.md` 2026-12-29 条目

**改动文件：**
- `apps/demo-hub/src/public/js/paypal/connected-v5/checkout.js`
- `apps/demo-hub/docs/debug-log.md`、`docs/progress.md`（本条目）、`docs/test-cases.md`

---

## 2026-12-29 — Connected Path：onboarding 页新增 partner.js mini-browser 站内注册链接

对应 PayPal 文档「Onboard sellers before payment」第 3 节「Add signup link to your site」：

- `views/paypal/connected-v5/onboarding.ejs`：页面加载 `https://www.paypal.com/webapps/merchantboarding/js/lib/lightbox/partner.js`；action_url 区新增 `<a id="referral-partnerjs-link" data-paypal-button="true" target="PPFrame">Sign up for PayPal</a>`
- `public/js/paypal/connected-v5/onboarding.js`：拿到 action_url 后设置 href = `<action_url>&displayMode=minibrowser`（无 `?` 时用 `?`）；保留 Copy / Open ↗ 普通跳转
- 文档同步：design / plan v2 追加 / ppintdocs/connected_path todo（原「partner.js 站内注册」todo 勾掉）/ todos / test-cases / CLAUDE.md
- **验证**：EJS 编译通过；harness 渲染 onboarding 200，页面含 `data-paypal-button="true"`、`target="PPFrame"`、partner.js、`displayMode=minibrowser`

**改动文件：**
- `apps/demo-hub/src/views/paypal/connected-v5/onboarding.ejs`
- `apps/demo-hub/src/public/js/paypal/connected-v5/onboarding.js`
- `apps/demo-hub/CLAUDE.md`
- `apps/demo-hub/docs/todos.md`、`docs/progress.md`（本条目）、`docs/test-cases.md`
- `apps/demo-hub/docs/ppintdocs/connected_path/2026-12-25-design-connected-path-demo.md`
- `apps/demo-hub/docs/ppintdocs/connected_path/2026-12-29-plan-connected-path-demo-v2.md`
- `apps/demo-hub/docs/ppintdocs/connected_path/2026-12-25-todo-connected-path-demo.md`

---

## 2026-12-29 — Supabase keep-alive（防止免费项目长时间无访问被暂停）

- 新增 `src/config/supabase-keepalive.js`：`startKeepAlive()` 每天一次对 `demohub.products` 做一次 `select product_key limit 1`（`pingOnce()`，默认 24h）；间隔可用 `SUPABASE_KEEPALIVE_INTERVAL_MS` 覆盖（最小 60s）；`setInterval(...).unref()` 不阻塞进程退出；缺 `SUPABASE_URL` / `SUPABASE_SERVICE_KEY` 时跳过
- `src/app.js` 加载时调用 `startKeepAlive()`（standalone `node src/app.js` 与 gateway `node server.js` 都生效）
- `.env.example` 增加可选 `SUPABASE_KEEPALIVE_INTERVAL_MS`；`apps/demo-hub/CLAUDE.md` Supabase 产品配置节补充说明
- **验证**：本地实跑 `pingOnce()` → `ping ok (2621ms)` / `{ ok: true }`；`npm test` 15/15

**改动文件：**
- `apps/demo-hub/src/config/supabase-keepalive.js`（新建）
- `apps/demo-hub/src/app.js`
- `apps/demo-hub/.env.example`
- `apps/demo-hub/CLAUDE.md`
- `apps/demo-hub/docs/progress.md`（本条目）

---

## 2026-12-29 — Connected Path：Return 页自动记录 / 刷新商户

商户授权后跳回 Return 页即自动落本地记录并刷新状态，不再依赖回 onboarding 页手动 Check status。

- **create-referral**：`partner_config_override.return_url` 改为 `…/paypal/connected-v5/onboarding/return?tracking_id=<tracking_id>`
- **Return 页**（`GET /onboarding/return`，`onboarding.js` + `views/…/onboarding-return.ejs`）：
  - `reconcileReturnMerchant(query)`：`tracking_id` 命中本地记录 → 若带 `merchantIdInPayPal` 且不同则更新 `merchant_id`；`tracking_id` 本地无记录 → 新建 pending 记录（带 merchant_id）；只有 `merchantIdInPayPal` 时按 `merchant_id` 找已有记录；完全匹配不到不写，页面提示回 onboarding 页
  - 匹配到记录后自动 `refreshMerchant` 刷新（`ready` / `not_ready` / 仍 `pending`），页面展示状态表 + `PayPal-Debug-Id`；刷新失败保留本地记录并显示错误
  - 无参数访问仍显示空状态；query 参数表保留
- **测试**：`test/connected-path.test.js` 新增 `reconcileReturnMerchant` 用例（15/15 通过）；harness 验证 return 带参（命中/新建/仅 merchantId/未匹配/无参）5 种路径
- **文档同步**：design / req / plan v2 追加 / ppintdocs/connected_path todo / todos / test-cases / debug-log / `apps/demo-hub/CLAUDE.md` Connected Path 节

**改动文件：**
- `apps/demo-hub/src/routes/paypal/connected-v5/onboarding.js`
- `apps/demo-hub/src/views/paypal/connected-v5/onboarding-return.ejs`
- `apps/demo-hub/src/public/js/paypal/connected-v5/onboarding.js`
- `apps/demo-hub/test/connected-path.test.js`
- `apps/demo-hub/CLAUDE.md`
- `apps/demo-hub/docs/todos.md`、`docs/progress.md`（本条目）、`docs/test-cases.md`、`docs/debug-log.md`
- `apps/demo-hub/docs/ppintdocs/connected_path/2026-12-25-design-connected-path-demo.md`
- `apps/demo-hub/docs/ppintdocs/connected_path/2026-12-25-req-connected-path-demo.md`
- `apps/demo-hub/docs/ppintdocs/connected_path/2026-12-29-plan-connected-path-demo-v2.md`
- `apps/demo-hub/docs/ppintdocs/connected_path/2026-12-25-todo-connected-path-demo.md`

---

## 2026-12-29 — Connected Path 配置用 URL 页面（Logo / Return / Fee Table）

为 PayPal onboarding 配置表单（Onboarding Flow / Intent / Logo URL / Return URL / Fee Table base URI）补齐三个 URL 背后的页面/资源：

- **Logo URL**：`src/public/img/connected-v5-logo.png`（417×134，另有同名 `.svg` 源文件）→ `https://pp.cwen5.com/img/connected-v5-logo.png`；`.gitignore` 增加 `!apps/demo-hub/src/public/img/*.png` 例外（否则被 `*.png` 规则忽略）
- **Return URL**：`GET /paypal/connected-v5/onboarding/return`（onboarding.js 新增路由 + `views/paypal/connected-v5/onboarding-return.ejs`）→ 展示 PayPal 回传的 query 参数（突出 `merchantIdInPayPal` / `merchantId`），给「去 Onboarding 页」链接（带 `?tracking_id=` 时提示自动预填并 Check status）；onboarding 前端 JS 支持 `?tracking_id=` 预填表单
- **Fee Table base URI**：`GET /paypal/connected-v5/fee-table`（`views/paypal/connected-v5/fee-table.ejs`）→ HTML 说明页：demo 占位费率表（明确非官方费率）+ 三个 URL 清单（按当前 origin 显示）
- **验证**：harness 渲染 return（带参/不带参）200、fee-table 200、logo png/svg 200、onboarding 200；`npm test` 14/14

**改动文件：**
- `apps/demo-hub/src/routes/paypal/connected-v5/onboarding.js`
- `apps/demo-hub/src/views/paypal/connected-v5/onboarding-return.ejs`（新建）
- `apps/demo-hub/src/views/paypal/connected-v5/fee-table.ejs`（新建）
- `apps/demo-hub/src/public/img/connected-v5-logo.png`（新建）
- `apps/demo-hub/src/public/img/connected-v5-logo.svg`（新建）
- `apps/demo-hub/src/public/js/paypal/connected-v5/onboarding.js`
- `.gitignore`
- `apps/demo-hub/docs/progress.md`（本条目）
- `apps/demo-hub/docs/test-cases.md`

---

## 2026-12-29 — PayPal Connected Path（connected-v5）首次实现 — 待沙盒人工验证

按 `docs/ppintdocs/connected_path/` 设计与 2026-12-29 商户下拉框补充设计，首次落地 connected-v5（此前仓库只有文档，没有代码）。

- **共享模块**：`config/paypal-cp.js`（partner token 8h 缓存、`buildAuthAssertion`、`buildPartnerHeaders`、`cpRequest` 捕获 `PayPal-Debug-Id`、`getPartnerClientToken`、`buildConnectedOrderBody`）；`config/connected-merchants.js`（本地 JSON 原子写：`list / find* / upsertByTrackingId / updateByTrackingId`）
- **onboarding**：`routes/paypal/connected-v5/onboarding.js` + EJS + 前端 JS（①创建链接 ②action_url 复制/打开 ③商户列表含 Check status ④Debug-Id + raw response）；`webhook-listener.js` 收到 `MERCHANT.ONBOARDING.COMPLETED` 时调用 `handleOnboardingCompleted` 刷新本地状态
- **checkout-cp4 / checkout-cp3**：各自路由 + EJS，共用 `public/js/paypal/connected-v5/checkout.js`；商户下拉框按 2026-12-29 设计（`<optgroup>` 可收款 / 未就绪，未就绪 `<option disabled>` 置灰 + 状态标签，占位「请选择商户」，空列表提示链接）；7 个 radio 切换时销毁并重载 SDK（`merchant-id`、`components`、`data-partner-attribution-id`）；ACDC / Apple Pay（仅 `pp.cwen5.com`）/ Google Pay 复用现有 v5 demo 流程；每个 radio 渲染前 `isEligible()`，不可用显示「该商户不可用：…」
- **CP4 vs CP3**：CP4 每个请求带 `PayPal-Auth-Assertion`（create / capture / get order）；CP3 写入 `purchase_units[0].payee.merchant_id`、不带该头
- **其他**：`app.js` 挂载 3 个路由；`DESIGN.md` 登记 `paypal / connected-v5` 橙色 `#FB923C`；`.gitignore` 忽略 `data/connected-merchants.json`；`.env` / `.env.example` 增加 4 个 `PAYPAL_CP_*`（`.env` 值待用户填）
- **验证**：`npm test` 14/14 通过（`test/connected-path.test.js`）；临时 harness 渲染 3 个页面 200、`/api/onboarding/merchants` 返回空数组、create-order 缺参 / 非法 method 返回 400、无凭据返回 500 明确报错；**沙盒人工验证待用户执行**（`docs/test-cases.md` Connected Path 一节）

**改动文件：**
- `apps/demo-hub/src/config/paypal-cp.js`（新建）
- `apps/demo-hub/src/config/connected-merchants.js`（新建）
- `apps/demo-hub/src/routes/paypal/connected-v5/onboarding.js`（新建）
- `apps/demo-hub/src/routes/paypal/connected-v5/checkout-cp4.js`（新建）
- `apps/demo-hub/src/routes/paypal/connected-v5/checkout-cp3.js`（新建）
- `apps/demo-hub/src/views/paypal/connected-v5/onboarding.ejs`（新建）
- `apps/demo-hub/src/views/paypal/connected-v5/checkout-cp4.ejs`（新建）
- `apps/demo-hub/src/views/paypal/connected-v5/checkout-cp3.ejs`（新建）
- `apps/demo-hub/src/public/js/paypal/connected-v5/onboarding.js`（新建）
- `apps/demo-hub/src/public/js/paypal/connected-v5/checkout.js`（新建）
- `apps/demo-hub/src/routes/paypal/jssdk-v5/webhook-listener.js`（`MERCHANT.ONBOARDING.COMPLETED` 刷新 connected-v5 商户）
- `apps/demo-hub/src/app.js`（挂载 connected-v5 三个路由）
- `apps/demo-hub/DESIGN.md`（SDK 深浅色表登记 `paypal / connected-v5`）
- `apps/demo-hub/.env.example`、`apps/demo-hub/.env`（`PAYPAL_CP_*` 空键）
- `apps/demo-hub/package.json`（`test` 脚本）
- `apps/demo-hub/test/connected-path.test.js`（新建）
- `.gitignore`（忽略 `apps/demo-hub/data/connected-merchants.json`）
- `apps/demo-hub/docs/ppintdocs/connected_path/2026-12-29-plan-connected-path-demo-v2.md`（新建）
- `apps/demo-hub/docs/ppintdocs/connected_path/2026-12-25-todo-connected-path-demo.md`
- `apps/demo-hub/docs/todos.md`、`docs/progress.md`（本条目）、`docs/test-cases.md`、`docs/debug-log.md`

---

## 2026-12-21 — PayPal JSSDK v5 Standalone Buttons 增加 ACDC CardFields 区块 — 代码完成，待用户实测

在现有 `/paypal/jssdk-v5/buttons` 页 4 个独立按钮下方新增第 5 区块 ACDC（CardFields 托管表单 + 3DS），走 CN 账户，交互照搬 `/paypal/jssdk-v5/acdc` demo。

- **SDK**：`cnSdkUrl` 的 `components` 合并 `card-fields`（`buttons,card-fields,funding-eligibility`），直接复用 `paypalCN.CardFields(...)`，不另开 namespace；`usSdkUrl` 不变
- **后端**（`routes/paypal/jssdk-v5/buttons.js`）：GET 注入 `sandboxCardholderName` / `sandboxBilling`；新增 `POST /api/buttons/create-order-card`（照搬 acdc create-order：`scaMethod` 白名单、`billingAddress` camelCase→snake_case、`buildOrderBody` + `payment_source.card` + `ACDC_EXPERIENCE_CONTEXT` + `verification.method`，CN token）；新增 `GET /api/buttons/order/:orderID`；capture 复用 `/api/buttons/capture-order`（前端传 `account: 'cn'`）
- **视图**（`views/paypal/jssdk-v5/buttons.ejs`）：BCDC 槽位之后、`#result` 之前新增 ACDC 区块（3DS select `#demo-sca`、`#card-name`、`#card-number-container`、`#card-expiry-container`、`#card-cvv-container`、`#acdc-pay-btn`、测试卡提示）；`window.DEMO` 新增 `urls.createOrderCard` / `urls.getOrder` / `billing`
- **前端 JS**（`public/js/paypal/jssdk-v5/buttons.js`）：load 回调追加 `paypalCN.CardFields` 初始化（守卫 `CardFields` 缺失 → 不可用提示）；3DS `onApprove` 决策 / `onCancel` / `style` / `inputEvents` 照搬 `acdc.js`；`doCapture` 走 `/api/buttons/capture-order` + `account: 'cn'`，按规则 13 检查 `captures[0].status === 'COMPLETED'`；Pay Now → `submit({ billingAddress })`，catch 恢复按钮
- **未改动**：现有 4 按钮逻辑、Currency 下拉仍 `disabled`、`acdc` demo 三个文件、`app.js`、Supabase 产品行
- **验证**：`node --check`（路由 + 前端 JS）通过；路由列表 6 条（新增 `create-order-card`、`order/:orderID`）；EJS render 通过（含 `acdc-pay-btn` / `create-order-card` / `billing`）；**浏览器实测待用户执行**（`docs/test-cases.md` BA1–BA8）

**改动文件：**
- `apps/demo-hub/src/routes/paypal/jssdk-v5/buttons.js`
- `apps/demo-hub/src/views/paypal/jssdk-v5/buttons.ejs`
- `apps/demo-hub/src/public/js/paypal/jssdk-v5/buttons.js`
- `apps/demo-hub/docs/superpowers/specs/2026-12-21-paypal-jssdk-v5-buttons-acdc-design.md`（新建）
- `apps/demo-hub/docs/superpowers/plans/2026-12-21-paypal-jssdk-v5-buttons-acdc.md`（新建）
- `apps/demo-hub/docs/req/paypal/2026-05-15-req-jssdk-v5.md`
- `apps/demo-hub/docs/design/paypal/2026-05-18-design-be-jssdk-v5-file-map.md`
- `apps/demo-hub/docs/plans/paypal/2026-05-15-plan-jssdk-v5-v1.md`
- `apps/demo-hub/docs/todos.md`
- `apps/demo-hub/docs/progress.md`（本条目）
- `apps/demo-hub/docs/test-cases.md`
- `apps/demo-hub/CLAUDE.md`
- `apps/demo-hub/src/routes/paypal/jssdk-v5/CLAUDE.md`

---

## 2026-11-04 — PayPal JSSDK v5 Webhook Listener & Display — 代码完成 + 两处致命问题修复

新增 `webhook-listener`（POST，首页隐藏）与 `webhook-display`（GET）：PayPal webhook → listener 回传 `verify-webhook-signature` 校验 → 追加写入 JSON Lines；display 读取同一文件，服务端渲染列表 + 原生 `<details>` 查看完整 payload。

- **修复 1（进程崩溃）**：全局 `express.json()` 排在 `express.raw()` 之前，webhook 的 `req.body` 已被解析成对象 → `"[object Object]"` → `verifyWithPayPal()` 中 **try 块外**的 `JSON.parse` 抛错 → async 路由 handler 未捕获 → Node 22 将 unhandled rejection 视为致命 → 进程退出。删除 `app.js` 顶部重复的 `express.json()`（第 23 行已有），raw 中间件现位于所有 JSON 解析之前。
- **修复 2（路径 off-by-one）**：`PROJECT_ROOT` 默认值退了 **7 级** → `/opt/node`，数据写到 `/opt/node/apps/demo-hub/data/webhooks/`。listener + display 均改为 6 级 → `/opt/node/ppwebdemo`；display 不同步修改会读不到 listener 写的数据（页面恒为空）。
- **数据迁移**：旧位置 6 条记录（18438 字节）复制到 `apps/demo-hub/data/webhooks/webhooks.jsonl`，旧文件保留。
- **验证**：三文件 `node --check` 通过；`path.resolve` 实测 6 级解析正确；真实 PayPal webhook 端到端 + display 展示待用户实测（`docs/test-cases.md` WHL/WHD）。
- **遗留**：`webhook-listener.js` 的 `JSON.parse` / `getCNToken()` 仍在 try 外（用户选择暂不加固）；`apps/demo-hub/data/webhooks/` 未加入 `.gitignore`（demo-hub 无 `.gitignore` 文件）。

**改动文件：**
- `apps/demo-hub/src/app.js`（删除重复 `express.json()`）
- `apps/demo-hub/src/routes/paypal/jssdk-v5/webhook-listener.js`（PROJECT_ROOT 7 → 6 级）
- `apps/demo-hub/src/routes/paypal/jssdk-v5/webhook-display.js`（PROJECT_ROOT 7 → 6 级）
- `apps/demo-hub/data/webhooks/webhooks.jsonl`（新增，从旧位置复制）
- `apps/demo-hub/docs/debug-log.md`（2026-11-04 问题记录）
- `apps/demo-hub/docs/progress.md`（本条目）
- `apps/demo-hub/docs/todos.md`（WH 清单）
- `apps/demo-hub/docs/test-cases.md`（WHL/WHD 用例）
- `apps/demo-hub/docs/design/paypal/2026-11-04-design-be-webhook-listener.md`（补充中间件顺序 + 路径解析）
- `apps/demo-hub/docs/design/paypal/2026-11-04-design-fe-webhook-display.md`（补充数据来源）
- `apps/demo-hub/docs/superpowers/plans/2026-11-04-paypal-webhook-listener-display.md`（实施状态）
- `apps/demo-hub/src/routes/paypal/jssdk-v5/CLAUDE.md`（路由备注）

---

## 2026-10-20 — Braintree PayPal JS v5 Returning Customer Experience（回头买家）代码实现完成，待用户实测

新增 `websdk-jsv5-paypal-vault-return-buyer`：用 v3 `paypalCheckout` 组件 + PayPal JS SDK v5 实现**已 vault 买家的 Returning customer experience**。买家在 PayPal 弹窗内可通过 **Change payment method** 更换资金来源，确认后完成真实 `transaction.sale` 扣款。

- **前置条件已核验**：`demo-cust-00008` 存在，名下 1 个 active vaulted PayPal（email `cwenup2025@personal.com`、payerId `DFKK3Z9G7P8D4`、BA `B-8UH…`、`default=false`）；Supabase 产品行已存在（`PayPal Vault (Returning Buyer)`，sort_order 13）
- **核心差异（vs onetime）**：clientToken 带 `customerId`（仅 returningBuyer）+ `paypalCheckout.create({ autoSetDataUserIdToken: true })`；`loadPayPalSDK` 不手动设 `user-id-token`（会关闭 view/edit FI flow）；`fundingSource: PAYPAL`；UI 增加回头买家状态卡
- **服务端**：自定义 Router（GET 需要 async `customer.find` + 条件 customerId）；POST `transaction.sale` **不传** `customer` / `customerId` / `storeInVaultOnSuccess`，避免重复入库；`orderId` 前缀 `DEMO-BT-VAULTRET-`
- **降级**：customer 不存在 / 无 vaulted PayPal → 状态卡变警告 + 链接到 `websdk-jsv5-paypal-vault-without-purchase`（suffix 00008），按钮仍走普通 one-time，页面不 500
- **Code review 修复**：锁定 PayPal 弹窗批准的金额/币种（`pendingAmount`/`pendingCurrency`；支付期间 amount input disabled；submit 不读 live 变量）；服务端非法金额改 400（不静默回落）；降级文案按 `customerExists` / `returningBuyer` 分支；`render()` 增加 catch；所有错误路径 `clearResult()`；币种切换 URL encode；补 GET/POST 日志
- **测试**：用户明确不做自动测试；`node --check`（route + client JS + app.js）与 EJS compile/dry-render 通过；PVR1–PVR15 待用户人工实测，R1–R7 待回填 `docs/debug-log.md`
- **无 SQL**：Supabase 行已由用户写入并核验

**改动文件：**
- `apps/demo-hub/src/routes/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer.js`（新建）
- `apps/demo-hub/src/views/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer.ejs`（新建）
- `apps/demo-hub/src/public/js/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer.js`（新建）
- `apps/demo-hub/src/app.js`（server-sdk 块挂载 1 行）
- `apps/demo-hub/docs/req/braintree/2026-10-20-req-braintree-websdk-jsv5-paypal-vault-return-buyer.md`（新建）
- `apps/demo-hub/docs/design/braintree/2026-10-20-design-be-braintree-websdk-jsv5-paypal-vault-return-buyer.md`（新建）
- `apps/demo-hub/docs/design/braintree/2026-10-20-design-fe-braintree-websdk-jsv5-paypal-vault-return-buyer.md`（新建）
- `apps/demo-hub/docs/plans/braintree/2026-10-20-plan-braintree-websdk-jsv5-paypal-vault-return-buyer-v1.md`（新建）
- `apps/demo-hub/docs/test-cases.md`（新增 PVR1–PVR15，待用户实测）
- `apps/demo-hub/docs/todos.md`（新增 PVR-1 ~ PVR-9）
- `apps/demo-hub/docs/progress.md`（本条目）

---

## 2026-09-11 — Braintree PayPal JS v5 Checkout with Vault demo（购买 + 入库）代码实现完成，待用户实测

新增 `websdk-jsv5-paypal-vault-with-purchase`：**一次 PayPal 结账流程同时完成扣款 + 入库**。它与既有 `dropin-vault-with-purchase` 是**同一业务流程的两条 SDK 路径**（Drop-in vs v3 组件），与 `websdk-jsv5-paypal-vault-without-purchase` 的区别是**保留金额并扣款**（`flow: 'checkout'` 而非 `'vault'`）。

- **核心差异只有 3 处（前端）**：`createPayment` 保持 `flow: 'checkout'`，新增 `requestBillingAgreement: true` + `billingAgreementDetails: { description }`；`loadPayPalSDK` **不带 `vault: true`**（那只服务 `flow: 'vault'`）
- **服务端 5 处**：`buildTransaction` 改 `async`（需 `await customer.find`）+ `options.storeInVaultOnSuccess: true` + customer find-first 分流（新客户 `params.customer.id` / 老客户 `params.customerId`）+ `orderId` 前缀 `DEMO-BT-VAULTPUR-` + 读取 `extra.customerId`
- **后端结构**：复用 `_factory.js`（有金额、走 `transaction.sale`，与 onetime 同构），**不**自定义 Router
- **UI**：onetime 三件套 + vault-without-purchase 的 Customer ID 控件（前缀 `demo-cust-` + 后缀 `00003`）；CSS 三组齐全（`.integration-note` / `.customer-id-*` / `.result-msg.info`）
- **资金源收窄**：`loadPayPalSDK` 的 `disable-funding` 增加 `venmo,paylater,card`，并**删除 `enable-funding: 'paylater,venmo'`**（同一资金源不能同时出现在 enable/disable 两处，PayPal SDK 会报错）——本 demo 只验证 PayPal 钱包路径；只改本 demo，不动既有 onetime / onetime-direct-load（用户确认）
- **⚠️ repo 内第一次真正验证 Checkout with Vault**：`docs/test-cases.md` 中**从来没有 `dropin-vault-with-purchase` 章节**（已 grep 全部章节标题确认），其设计文档 §5a 的 Checkout-with-Vault 结论是从官方文档推导的，`implicitlyVaultedPaymentMethodToken` 探针虽已埋但 debug-log 无实测结论。因此 **R1–R5 全部留白**，文档中不预填假结论，待用户实测后回填 `docs/debug-log.md`
- **R1–R5 待确认**：① R1 `implicitlyVaultedPaymentMethodToken` 是否出现；② R2 `requestBillingAgreement` + `billingAgreementDetails` 同传是否被拒；③ R3 隐式 vault 与 `storeInVaultOnSuccess` 是否重复建条目；④ R4 老客户二次支付是追加还是复用；⑤ R5 `loadPayPalSDK` 是否需要 `vault: true`
- **测试**：用户明确**不做任何自动测试**，仅 `node --check` 语法校验（三文件通过）；功能验收由用户人手执行，测试用例 PVP1–PVP12 已写入 `docs/test-cases.md`（状态 ⏳ 待用户实测）
- **状态**：五份文档齐备；Supabase INSERT SQL 已交付用户执行（含 `SELECT MAX(sort_order)` 前置查询 + `<max+1>` 占位）

**改动文件：**
- `apps/demo-hub/src/routes/braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase.js`（新建）
- `apps/demo-hub/src/views/braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase.ejs`（新建）
- `apps/demo-hub/src/public/js/braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase.js`（新建）
- `apps/demo-hub/src/app.js`（server-sdk 块挂载 1 行）
- `apps/demo-hub/docs/req/braintree/2026-09-11-req-braintree-websdk-jsv5-paypal-vault-with-purchase.md`（新建）
- `apps/demo-hub/docs/design/braintree/2026-09-11-design-fe-braintree-websdk-jsv5-paypal-vault-with-purchase.md`（新建）
- `apps/demo-hub/docs/design/braintree/2026-09-11-design-be-braintree-websdk-jsv5-paypal-vault-with-purchase.md`（新建）
- `apps/demo-hub/docs/plans/braintree/2026-09-11-plan-braintree-websdk-jsv5-paypal-vault-with-purchase-v1.md`（新建）
- `apps/demo-hub/docs/handover/braintree/2026-09-11-handover-websdk-jsv5-paypal-vault-with-purchase.md`（新建）
- `apps/demo-hub/docs/test-cases.md`（新增 PVP1–PVP12，⏳ 待用户实测）
- `apps/demo-hub/docs/todos.md`（新增 PVP-1 ~ PVP-9 清单）
- `apps/demo-hub/docs/progress.md`（本条目）

---

## 2026-09-11 — Braintree PayPal JS v5 Vaulted Payments demo（纯 Vault）代码实现 + 用户实测通过

按 2026-09-04 handover 从 plan Step 1 开始实现 `websdk-jsv5-paypal-vault-without-purchase`：路由（自定义 Router，不用 `_factory`）→ EJS 视图 → 客户端 JS → `app.js` 挂载；`node --check` 语法通过后交用户人手测，**完整 vault / 取消 / 同客户追加 / 新客户 / 探针字段全部通过**。

- **后端**：GET 纯默认 clientToken（无 merchantAccountId）→ `POST /api/<key>/vault` find-first customer（BT-6 买家联系方式覆盖，仅新建分支）+ `paymentMethod.create({ customerId, paymentMethodNonce, options: { makeDefault: true } })`；**无 deviceData / verifyCard / billingAddress**（PayPalAccount 非卡类；纯存储不发交易，官方不要求 device data）
- **前端**：`loadPayPalSDK({ vault: true })`（无 currency/intent）→ 只渲染 PayPal 主按钮（`fundingSource: FUNDING.PAYPAL`）→ `createBillingAgreement` 回调 → `createPayment({ flow: 'vault', billingAgreementDetails: { description } })`；无金额/币种控件
- **参数名坑已解**：`billingAgreementDetails: { description }`（braintree-web 3.144 API 写法）被接受，无需回退官方指南的 `billingAgreementDescription` 别名写法 —— 结论记 `docs/debug-log.md`
- **实现细节**：取消提示需可见 → 本页局部补 `.result-msg.info` 样式（全局 `sandbox.css` 仅有 success/error 变体，base 为 `display:none`）
- **状态**：Supabase INSERT 用户已执行；测试用例 PVN1–PVN8 已回填 `docs/test-cases.md`

**改动文件：**
- `apps/demo-hub/src/routes/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase.js`（新建）
- `apps/demo-hub/src/views/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase.ejs`（新建）
- `apps/demo-hub/src/public/js/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase.js`（新建）
- `apps/demo-hub/src/app.js`（server-sdk 块挂载 1 行）
- `apps/demo-hub/docs/test-cases.md`（新增 PVN1–PVN8，实测通过）
- `apps/demo-hub/docs/debug-log.md`（探针结论回填）
- `apps/demo-hub/docs/progress.md`（本条目）
- `apps/demo-hub/docs/todos.md`（本 demo 清单勾选）

---

## 2026-09-04 — Braintree PayPal JS v5 Vaulted Payments demo（文档阶段完成,待用户执行 SQL 后进入代码实现）

新增纯 Vault flow demo:`websdk-jsv5-paypal-vault-without-purchase`。与 `websdk-jsv5-paypal-onetime` 的区别:回调用 `createBillingAgreement`(非 createOrder)、`flow: 'vault'`(无 amount/currency/intent)、`loadPayPalSDK({ vault: true })`、只渲染 PayPal 主按钮(`fundingSource: FUNDING.PAYPAL`,vault 不支持 Pay Later)、服务端 `paymentMethod.create` 存 Vault(find-first demo customer,与 dropin-vault-without-purchase 同模式)、**全程无扣款、金额币种彻底去掉**。

- **product_key**:`websdk-jsv5-paypal-vault-without-purchase`,sdk_version `server-sdk`,URL `/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase`
- **brainstorm 已确认**(2026-09-04):命名(用户定,与 braintree vault 家族一致)、纯 Vault 存储范围、loadPayPalSDK 动态加载、金额币种彻底去掉
- **参考文档**:官方 Vaulted Payments v3 指南(URL `/braintree/docs/guides/paypal/vault/javascript/v3/`)已抓取至 `docs/reference/braintree/braintree-paypal-vaulted-payments-v3.md`
- **已记录的坑**:官方指南示例 `billingAgreementDescription` vs braintree-web 3.144 API `billingAgreementDetails: { description }`;实现时以 API 为准 + 探针核对
- **状态**:req / design(fe+be)/ plan 文档齐备;Supabase INSERT SQL 已交付用户执行;handover 已写好(下一会话直接写代码,用户人手测,无自动化测试)

**改动文件：**
- `docs/reference/braintree/braintree-paypal-vaulted-payments-v3.md`(官方指南抓取,新建)
- `apps/demo-hub/docs/req/braintree/2026-09-04-req-braintree-websdk-jsv5-paypal-vault-without-purchase.md`(新建)
- `apps/demo-hub/docs/design/braintree/2026-09-04-design-fe-braintree-websdk-jsv5-paypal-vault-without-purchase.md`(新建)
- `apps/demo-hub/docs/design/braintree/2026-09-04-design-be-braintree-websdk-jsv5-paypal-vault-without-purchase.md`(新建)
- `apps/demo-hub/docs/plans/braintree/2026-09-04-plan-braintree-websdk-jsv5-paypal-vault-without-purchase-v1.md`(新建)
- `apps/demo-hub/docs/handover/braintree/2026-09-04-handover-websdk-jsv5-paypal-vault-without-purchase.md`(新建,交接下一会话写代码)

---

## 2026-09-03 — Braintree PayPal One-Time direct-load demo（代码完成，浏览器实测待跑）+ 兄弟 demo display_name 同步

新增 sibling 对照 demo：与 `websdk-jsv5-paypal-onetime` 除 SDK 加载方式外 **UI/flow/params 保持 1:1**——sibling 由 Braintree `loadPayPalSDK()` 动态注入 client-id；本 demo 由商户在 EJS 里手动直载 `<script src="https://www.paypal.com/sdk/js?client-id=…">`（client-id 取 env `BRAINTREE_US_PAYPAL_CLIENT_ID`，整条 URL 由服务端白名单拼接，仅 USD/EUR，切币种 reload 重建 URL + clientToken）。

- **product_key**：`websdk-jsv5-paypal-onetime-direct-load`，sdk_version `server-sdk`；Supabase INSERT SQL 已交用户执行（display_name `PayPal One-Time (Direct Script Tag Load)`）
- **兄弟 demo display_name 同步**：用户已跑 UPDATE 定名 `PayPal One-Time (BT SDK Load)`；sibling 2026-08-25 文档中涉及 display_name 的 2 份（design-fe、plan）已同步更新，页间区分只靠 Supabase display_name（EJS 不再追加 marker）
- **代码**：路由复用 `_factory`（`buildTransaction` 与 sibling verbatim，log/PROBE 前缀独立）；**`_factory.js` extraVars 升级支持 `function(req)` 形式**（按 currency 动态生成 paypalSdkUrl）；EJS 用 `<%- paypalSdkUrl %>` unescaped 输出（URL 含 `&`）；前端 JS 新增 `waitForPayPal` 轮询守卫（100ms × 150 超时，替代 `loadPayPalSDK` 的 loadSDKErr 回调）
- **环境**：`.env.example` 登记 `BRAINTREE_US_PAYPAL_CLIENT_ID`（取值：控制面板 PayPal Options）；用户已在 `.env` 配好
- **状态**：`node --check` 语法 + 本地 `ejs.compile` 编译检查通过（含修复 EJS 注释坑，见 `docs/debug-log.md` 2026-09-03 条目）；浏览器实测由用户进行，结果待回填 `docs/test-cases.md`

**改动文件：**
- `apps/demo-hub/docs/req/braintree/2026-09-03-req-braintree-websdk-jsv5-paypal-onetime-direct-load.md`
- `apps/demo-hub/docs/design/braintree/2026-09-03-design-be-braintree-websdk-jsv5-paypal-onetime-direct-load.md`
- `apps/demo-hub/docs/design/braintree/2026-09-03-design-fe-braintree-websdk-jsv5-paypal-onetime-direct-load.md`
- `apps/demo-hub/docs/plans/braintree/2026-09-03-plan-braintree-websdk-jsv5-paypal-onetime-direct-load-v1.md`
- `apps/demo-hub/src/routes/braintree/server-sdk/websdk-jsv5-paypal-onetime-direct-load.js`（新建）
- `apps/demo-hub/src/views/braintree/server-sdk/websdk-jsv5-paypal-onetime-direct-load.ejs`（新建，后修复注释坑）
- `apps/demo-hub/src/public/js/braintree/server-sdk/websdk-jsv5-paypal-onetime-direct-load.js`（新建）
- `apps/demo-hub/src/routes/braintree/server-sdk/_factory.js`（extraVars 支持 function 形式）
- `apps/demo-hub/src/app.js`（挂载新路由）
- `apps/demo-hub/.env.example`（登记 `BRAINTREE_US_PAYPAL_CLIENT_ID`）
- `apps/demo-hub/docs/design/braintree/2026-08-25-design-fe-braintree-websdk-jsv5-paypal-onetime.md`（display_name 同步为 `PayPal One-Time (BT SDK Load)`）
- `apps/demo-hub/docs/plans/braintree/2026-08-25-plan-braintree-websdk-jsv5-paypal-onetime-v1.md`（display_name 同步为 `PayPal One-Time (BT SDK Load)`）

---

## 2026-08-26 — Braintree Web SDK + PayPal JS v5 一次性支付 demo（代码完成，浏览器实测待跑）

brainstorm 确认需求 → req/design（fe+be）/plan 四份文档 → 代码实现。集成路径为 v3 组件（`paypal-checkout.min.js`）+ `loadPayPalSDK` 动态加载 PayPal JS SDK v5 + `paypal.Buttons()` 一次性支付（`createPayment({ flow: 'checkout' })` → `tokenizePayment` → 服务端 `transaction.sale`）。

- **product_key**：`websdk-jsv5-paypal-onetime`（用户指定），sdk_version `server-sdk`，sort_order 8；Supabase INSERT SQL 已给用户执行，执行后需重启 demo-hub
- **关键决策**（brainstorm 确认）：不传 `fundingSource`（PayPal 自动渲染可用按钮）；币种 USD/EUR 跟随 dropin-ui（切币种 reload）；金额变更无需重建组件（`createOrder` 每次点击读 DOM）
- **代码**：工厂路由（clientTokenOptions + buildTransaction 复用 dropin-ui 模式，含 BT-2/BT-6 规则）、EJS 视图（无 3DS toggle / deprecation banner / Pay Now 按钮）、客户端 JS（IIFE + 常量块 + `[websdk-jsv5-paypal-onetime-PROBE]` 探针）
- **顺带修复**：`dropin-ui.ejs` 废弃横幅 PayPal 死链（`braintree-paypal` → 新 URL）
- **参考文档存档**：`docs/reference/braintree/braintree-paypal-client-side-javascript-v3.md`、`braintree-paypal-one-time-payments-v3.md`（新增 2 份；`braintree-web-PayPalCheckout.md` 已存在）
- 页面文字统一英文（用户要求）；语法检查 `node --check` 通过；浏览器实测由用户进行，结果待回填 `docs/test-cases.md`

**改动文件：**
- `apps/demo-hub/docs/req/braintree/2026-08-25-req-braintree-websdk-jsv5-paypal-onetime.md`
- `apps/demo-hub/docs/design/braintree/2026-08-25-design-be-braintree-websdk-jsv5-paypal-onetime.md`
- `apps/demo-hub/docs/design/braintree/2026-08-25-design-fe-braintree-websdk-jsv5-paypal-onetime.md`
- `apps/demo-hub/docs/plans/braintree/2026-08-25-plan-braintree-websdk-jsv5-paypal-onetime-v1.md`
- `apps/demo-hub/src/routes/braintree/server-sdk/websdk-jsv5-paypal-onetime.js`
- `apps/demo-hub/src/views/braintree/server-sdk/websdk-jsv5-paypal-onetime.ejs`
- `apps/demo-hub/src/public/js/braintree/server-sdk/websdk-jsv5-paypal-onetime.js`
- `apps/demo-hub/src/app.js`（挂载新路由）
- `apps/demo-hub/src/views/braintree/server-sdk/dropin-ui.ejs`（banner 死链更新）
- `docs/reference/braintree/braintree-paypal-client-side-javascript-v3.md`
- `docs/reference/braintree/braintree-paypal-one-time-payments-v3.md`

---

## 2026-08-24 — PayPal Branded/Hosted Apple Pay (v6) demo 调试与修复（已确认，Sonnet）

延续下方同日「代码实现」条目。浏览器实测发现 3 项问题，全部确认根因并修复，payment sheet 已能正常拉起（用户实测反馈："这回可以正常拉起 paymentsheet 了"）。完整根因/修复见 `docs/debug-log.md`。

- **create-order body**：移除逐字复用自 `paypal-ecm` 的 `payment_source.paypal` 字段。托管会话（`createBasicApplePayOneTimePaymentSession`）会在弹窗内自动附加 `apple_pay` payment source，body 带任何 `payment_source` 都会触发托管弹窗 "Something went wrong"。修复后 body 只含 `intent` + `purchase_units`。
- **认证账号**：CN → **HK**。CN 沙盒商户账号国家解析出无效 ISO 码 `"C2"`，Apple `ApplePaySession` 构造函数拒绝（PayPal 托管的 `apple-pay.bundle.js` 内部抛错），是 CN 沙盒配置问题非代码 bug。`config/paypal.js` 新增 `getHKToken()`/`getHKClientToken()`（原 plan/design 文档里的 `getCNClientToken` 未采用），`applepay-branded-ecm.js` 全链路（client-token/create-order/capture-order）改用 HK；`.env` 新增 HK 沙盒凭证。
- **补充 `clientMetadataId`**（非 bug，增强）：按 PDF Step 3 推荐，`onPayPalWebSdkLoaded()` 每次加载生成 `crypto.randomUUID()` 传入 `createInstance`。
- 已回填文档：`docs/debug-log.md`（3 条根因记录）、`docs/req/.../2026-08-24-req-applepay-branded-ecm-v6.md`（§7）、两份 design 文档（be §10 / fe §8）、plan 文档（顶部更新提示）、handover 文档（§8）、`docs/todos.md`、`docs/test-cases.md`。

**改动文件：**
- `apps/demo-hub/docs/debug-log.md`
- `apps/demo-hub/docs/progress.md`
- `apps/demo-hub/docs/todos.md`
- `apps/demo-hub/docs/test-cases.md`
- `apps/demo-hub/docs/req/paypal/2026-08-24-req-applepay-branded-ecm-v6.md`
- `apps/demo-hub/docs/design/paypal/2026-08-24-design-be-applepay-branded-ecm-v6.md`
- `apps/demo-hub/docs/design/paypal/2026-08-24-design-fe-applepay-branded-ecm-v6.md`
- `apps/demo-hub/docs/plans/paypal/2026-08-24-plan-applepay-branded-ecm-v6-v1.md`
- `apps/demo-hub/docs/handover/paypal/2026-08-24-handover-applepay-branded-ecm-v6.md`
- `apps/demo-hub/src/routes/paypal/jssdk-v6/applepay-branded-ecm.js`（已实现，代码改动早于本次文档回写）
- `apps/demo-hub/src/config/paypal.js`（已实现，代码改动早于本次文档回写）
- `apps/demo-hub/src/public/js/paypal/jssdk-v6/applepay-branded-ecm.js`（已实现，代码改动早于本次文档回写）

---

## 2026-08-24 — PayPal Branded/Hosted Apple Pay (v6) demo 代码实现（Sonnet）

根据 Opus 交接文档（`docs/handover/paypal/2026-08-24-handover-applepay-branded-ecm-v6.md`），实现完全独立的新 demo `/paypal/jssdk-v6/applepay-branded-ecm`（PayPal 托管 Branded/Basic Apple Pay，hosted popup，不加载 Apple SDK、无域名注册）：

- `config/paypal.js` 新增 `getCNClientToken({ intent })`（CN 账号，Branded Apple Pay 托管在 PayPal 域名，无需 `domains[]`），仅新增，未动现有函数；`node -e` 验证 export 为 `function`。
- 新建自定义路由 `routes/paypal/jssdk-v6/applepay-branded-ecm.js`：4 个端点（GET 页面、GET client-token、POST create-order、POST capture-order）；create-order body 逐字复用 `paypal-ecm`（`payment_source.paypal` + `SANDBOX_BUYER`），账号统一 CN；`orderId` 全链路小写 d（V6-1）。`require()` 验证通过。
- `app.js` 挂载路由（紧跟 `applepay-ecs` 之后）；`curl` 验证 client-token 端点返回 200 + `{clientToken}`。
- 新建 `views/paypal/jssdk-v6/applepay-branded-ecm.ejs`：复刻 `applepay-ecm.ejs` 结构，badge/文案改为 Branded Apple Pay；`window.DEMO` 不含 `clientId`（改注入 `urls.clientToken`，与其它 v6 demo 刻意不同）；脚本改三段式 + `brand` bundle（无 Apple CDN）。`curl` 验证页面 200 且含预期文案。
- 新建 `public/js/paypal/jssdk-v6/applepay-branded-ecm.js`：`getClientToken()` → `paypal.createInstance({clientToken,...})` → `findEligibleMethods().isEligible('basic_apple_pay')` → `createBasicApplePayOneTimePaymentSession()` → `canMakePayments()` → 渲染 `<apple-pay-mark>` + checkout 按钮 + 客制按钮（同一 handler）；含探针 P0–P8（`inspect()` + console 分组日志）。`node --check` 语法验证通过。
- Supabase `demohub.products` 行已存在（`applepay-branded-ecm`，`sort_order=43`，`enabled=true`，创建于本次会话），直接查询确认，无需重复 INSERT；首页 `curl` 验证卡片链接已出现。
- 全程未触碰 `applepay-ecm.{js,ejs}` 及其 JS。
- **Task 7 实测结果**：Safari + Apple Pay 设备实测中发现 3 个问题（body 误带 `payment_source`、CN 账号国家码报错、`clientMetadataId` 待补），均已确认根因并修复，payment sheet 已能正常拉起——详见上方「调试与修复」条目 + `docs/debug-log.md`。

---

## 2026-08-22 — Braintree Hosted Fields Vault without Purchase demo 代码实现（Sonnet）

根据 Opus 交接文档（`docs/handover/braintree/2026-08-22-handover-hosted-fields-vault-without-purchase.md`），实现 `/braintree/server-sdk/hosted-fields-vault-without-purchase`：

- 新建 `src/routes/braintree/server-sdk/hosted-fields-vault-without-purchase.js`：自定义 Router（不用 `_factory.js`），`GET` 生成不带 customerId 的 clientToken；`POST /api/hosted-fields-vault-without-purchase/vault` 走 find-first（`customer.find` 不存在 → `customer.create`）后 `paymentMethod.create({ options:{ verifyCard:true, verificationMerchantAccountId, makeDefault:true } })`，不建 transaction、不下单。仅信用卡，无钱包分支。
- 新建 `src/views/braintree/server-sdk/hosted-fields-vault-without-purchase.ejs`：`hosted-fields.ejs` 基线，删除金额输入框，加 Customer ID 输入框（`.customer-id-*`，默认后缀 `00005`，始终启用无复选框联动），主按钮文案 `Save Card`/`Save Another`，无 Save card 复选框。
- 新建 `src/public/js/braintree/server-sdk/hosted-fields-vault-without-purchase.js`：`hosted-fields.js` 基线 + `getCustomerId()`；3DS `verifyOpts.amount` 改用内部常量 `VERIFICATION_AMOUNT="1.00"`（不下单不展示）；`sendVault` 替换 `sendSale`，成功/失败分支均 `showResponseData` 展示 `verification` 结构（核心卖点：验证失败卡不入库）。
- `app.js` 加 1 行挂载（紧跟 `dropin-auto-vs-manual` 之后）。
- 三文件均通过 `node -c` 语法检查；页面渲染验证通过（`curl` 确认无金额 UI、Customer ID 输入框存在、按钮文案为 `Save Card`）。
- **下一步**：用户手动执行 SQL（`sort_order=8`，见 handover）+ 重启 demo-hub；浏览器实测 Step 4 四项探针（`verification` 字段名、失败分支取值路径、验证失败卡是否 100% 不入库、3DS 与卡验证正交性），结论记入 `docs/debug-log.md`。

## 2026-08-22 — Braintree Hosted Fields Vault with Purchase demo 代码实现（Sonnet）

根据 Opus 交接文档（`docs/handover/braintree/2026-08-22-handover-hosted-fields-vault-with-purchase.md`），实现 `/braintree/server-sdk/hosted-fields-vault-with-purchase`：

- 新建 `src/routes/braintree/server-sdk/hosted-fields-vault-with-purchase.js`：`hosted-fields.js` 基线 + `dropin-vault-with-purchase.js` 的 vault 段（`pickMerchantAccountId` / `fallbackCustomerId` / 先查后分流）。`buildTransaction` 改 async，按 `extra.saveCard` 分流：`true` → `options.storeInVaultOnSuccess=true` + `customer.find` 先查后分流；`false` → 普通扣款，`customer` 不带 `id`。
- 新建 `src/views/braintree/server-sdk/hosted-fields-vault-with-purchase.ejs`：`hosted-fields.ejs` 基线 + Customer ID 输入框（`.customer-id-*`，搬自 `dropin-vault-with-purchase.ejs`）+ Save card 复选框（`#save-card` 默认勾选，搬自 `vault-acdc-with-purchase.ejs`）。
- 新建 `src/public/js/braintree/server-sdk/hosted-fields-vault-with-purchase.js`：`hosted-fields.js` 基线 + `getCustomerId()` + `syncCustomerIdEnabled()`（Save card 联动置灰 Customer ID 输入框，不阻止提交）。`sendSale` 增 `saveCard`/`customerId` 字段，成功文案勾选时附 `· customer: <id>`。
- `app.js` 加 1 行挂载（紧跟 `hosted-fields` 之后）。
- 三文件均通过 `node -c` 语法检查。
- **下一步**：用户手动执行 SQL（`sort_order=7`，见 handover）+ 重启 demo-hub；浏览器实测 Step 7 探针（勾选新 id / 勾选已存 id / 未勾选 / 3DS+vault 正交 / 空后缀 / 币种切换），结论记入 `docs/debug-log.md`，并补 `docs/test-cases.md` 用例。

---

## 2026-08-22 — Braintree Hosted Fields Vault with Purchase demo 文档（Opus，未写代码）

用户要求新增 `/braintree/server-sdk/hosted-fields-vault-with-purchase`：Hosted Fields 自定义卡片字段在扣款同时把新客户的卡存入 Vault。本会话 Opus 只写 markdown，代码交接 Sonnet。

- 走 `superpowers:brainstorming` 流程，探索现有 hosted-fields / dropin-vault-with-purchase / PayPal ACDC vault 三处基线代码 + `braintree-transaction-sale-node.md` 的「Storing in Vault」一节。
- brainstorm 确认两个关键决策：① Save card **未勾选** → 普通扣款，不建 customer / 不 vault，Customer ID 输入框置灰；② **保留** 3DS toggle（Hosted Fields 下 vault 纯服务端 `storeInVaultOnSuccess`，与 3DS 正交，BT-3 `vaultCard:false` 不适用）。
- 设计定型：前端 = `hosted-fields` 三件套逐字复制 + Save card 复选框（默认勾选）+ Customer ID 输入框（`demo-cust-` + 后缀 `00001`）；后端用工厂 `createBraintreeRoute`，`buildTransaction` 改 async，按 `saveCard` 分流，勾选走「先查后分流」（`customer.find` 防 "Customer ID has already been taken"）；仅信用卡，无 PayPal/钱包分支。
- 产出：req + design-fe + design-be + plan + handover 五份文档；SQL `sort_order=7`（待用户手动执行）。
- 同步更新 `docs/todos.md`（新增条目 + 最后更新行）。
- **下一步**：切 Sonnet，照 plan 从 Step 1 建 3 个新文件 + `app.js` 挂载 1 行，跑 Step 7 探针。

---

## 2026-08-22 — Braintree Drop-in「Drop-in Auto-submit vs Manual-submit」对比 demo 代码实现

根据 Opus 交接文档（`docs/handover/braintree/2026-08-22-handover-dropin-auto-vs-manual.md`），实现 `/braintree/server-sdk/dropin-auto-vs-manual`：

- 后端：`routes/braintree/server-sdk/dropin-auto-vs-manual.js`，用工厂 `createBraintreeRoute`，`buildTransaction` 从 `dropin-ui.js` 逐字复制（无新增逻辑）；`app.js` 追加一行挂载。
- 前端：EJS 从 `dropin-ui.ejs` 改造为风险横幅 + 共享控件行 + 两栏 `.compare-grid`（`-manual`/`-auto` 后缀 DOM）；JS 从单实例改为 `instances.manual/auto` 双实例，`buildDropInOptions(containerSelector)` 参数化 container，`showResult/showResponseData/onPayClick` 全部加 `mode` 参数。
- 左栏 `wireManual`：仅监听 `paymentMethodRequestable`/`noPaymentMethodRequestable` 控按钮 enable，不接自动提交。
- 右栏 `wireAuto`：`paymentOptionSelected` 控按钮显隐（`isCardOption()` 占位判断 `e.paymentOption === 'card'`，**未实测，探针1待定型**）；`paymentMethodRequestable` 的 `event.paymentMethodIsSelected` 决定自动提交或亮按钮。
- `submitting[mode]` 防抖标志防止 `paymentMethodRequestable` 多次 fire 导致重复扣款（探针4）。
- `syncAmount(instance)` 抽出金额同步逻辑，金额变更时对两实例各调一次；3DS toggle 重建两实例；两个 reset 按钮各自只重建本栏。
- **未做**：浏览器实测（探针1/2/3/4/5/6 均未验证）、Supabase INSERT（sort_order=6）。下一步按 `docs/test-cases.md` AVM1–AVM13 用例逐一在 sandbox 浏览器验证，结论记入 `debug-log.md`。

---

## 2026-08-21 — 4 个 Drop-in demo 补充 `paymentOptionSelected` 探针

根据 `braintree-web-drop-in-customization-v3.md` 的 Events 章节，`paymentOptionSelected` 事件此前在所有 Drop-in demo 里都没有使用过（只用了 `paymentMethodRequestable`/`noPaymentMethodRequestable` 控制 Pay 按钮禁用/启用）。用户要求给所有 Drop-in demo 都接上这个事件，仅用于控制台探针输出，不改 UI/文案：

```js
instance.on("paymentOptionSelected", function (event) {
  inspect("paymentOptionSelected", event);
});
```

紧跟在已有的 `noPaymentMethodRequestable` 监听后面，复用各文件已有的 `inspect()` 函数和探针前缀。该事件仅在买家切换**支付方式类型**（如卡→PayPal）时触发，同类型已存方式之间切换（如已存卡 A→已存卡 B）不触发。

**待确认（探针，未实测）：** `event` 对象的实际字段名/形态（如 `event.paymentOption`）需要浏览器实测确认，结论记入 `debug-log.md`。

**改动文件：**
- `src/public/js/braintree/server-sdk/dropin-ui.js`
- `src/public/js/braintree/server-sdk/dropin-vault-with-purchase.js`
- `src/public/js/braintree/server-sdk/dropin-vault-without-purchase.js`
- `src/public/js/braintree/server-sdk/dropin-vault-return-buyer.js`

---

## 2026-08-21 — dropin-vault-return-buyer — 补齐 PayPal 收货地址传递

用户核对时发现 return-buyer 前端 JS 缺了 `dropin-vault-with-purchase.js` 里的 `shippingAddressOverride`（PayPal Drop-in 配置项），导致 PayPal checkout 收不到收货地址。补齐：
- 新增 `SHIPPING_*` 地址常量（street/extended/locality/region/postalCode/countryCode + firstName/lastName），与 with-purchase 一致
- `paypalConfig` 加 `shippingAddressOverride`（复用 `SHIPPING_*` + `BILLING_PHONE`）

后端 `transaction.sale` 的 `billing`/`shipping` 字段本来就无条件传给 Braintree（对所有 payment type 都生效，PayPal 也不例外），不需要改；差异只在前端 Drop-in 的 PayPal 配置上。未加未使用的 `BILLING_EMAIL`/`BILLING_STREET_ADDRESS` 等常量（return-buyer v1 无 3DS，这些字段在 with-purchase 里只用于 3DS `billingAddress`，本 demo 用不上）。

**改动文件：** `src/public/js/braintree/server-sdk/dropin-vault-return-buyer.js`

---

## 2026-08-21 — Braintree Drop-in Vault（Return Buyer）demo 新增

新增 `braintree/server-sdk/dropin-vault-return-buyer`：演示回头买家用已存支付方式再次购买。`clientToken.generate` 带 `customerId` → Drop-in 显示该客户已 vault 的支付方式，选中或新增后走真实 `transaction.sale`（`storeInVaultOnSuccess:true`）。基线是 `dropin-vault-with-purchase`（transaction 参数构造几乎照搬），路由结构参考 `dropin-vault-without-purchase`（自定义 Router，不用 `_factory.js`）。

需求/设计/计划/handover 文档见 `docs/req/braintree/2026-08-21-req-dropin-vault-return-buyer.md`、`docs/design/braintree/2026-08-21-design-{be,fe}-dropin-vault-return-buyer.md`、`docs/plans/braintree/2026-08-21-plan-dropin-vault-return-buyer-v1.md`、`docs/handover/braintree/2026-08-21-handover-dropin-vault-return-buyer.md`（Opus 写文档、Sonnet 实现代码的交接记录）。

### 关键决策

- 不用 `_factory.js`：`clientTokenOptions` 是同步回调，无法做 async `customer.find()` + 降级；改用自定义 `Router()`（GET + `POST /api/.../transaction`）
- GET 是唯一新逻辑：find-first（`customer.find(customerId)`）→ 存在则 token 带 `customerId`（`savedMethodsAvailable=true`），不存在则 token 不带 + 页面显示空状态提示条（`savedMethodsAvailable=false`），避免 `clientToken.generate({customerId})` 对不存在的 customerId 抛错导致整页 500
- **Customer ID / 币种变更必须 reload 页面**（不是只在 POST 用）——这是与 `dropin-vault-with-purchase` 的最大差异，token 需要带新 customerId/merchantAccountId 重新生成
- POST transaction 逻辑几乎照搬 `dropin-vault-with-purchase` 的 `buildTransaction`（customerExists 分支、billing/shipping/lineItems/descriptor、`storeInVaultOnSuccess:true`、PayPal BT-6 / Apple Pay BT-5 / Venmo BT-7 分支），`orderId` 前缀改 `DEMO-BT-RETURN-`
- 自举闭环：customerId 不存在时新增方式下单 → `customer:{id}` 创建客户 + vault → 下次同一 customerId reload 即进入 saved 分支
- v1 无 3DS（用户明确延后）→ Drop-in `card.vaultCard` 恢复默认（不再 `false`），依赖服务端 `storeInVaultOnSuccess` 兜底；探针待确认是否与客户端自动 vault 重复入库
- Vault Manager 延后（用户明确延后）
- 结果文案区分 saved/new：读取 `payload.vaulted`（**待探针确认此字段是否真实存在**）

### 新增文件

- `src/routes/braintree/server-sdk/dropin-vault-return-buyer.js`（自定义路由：GET find-first + POST transaction）
- `src/views/braintree/server-sdk/dropin-vault-return-buyer.ejs`
- `src/public/js/braintree/server-sdk/dropin-vault-return-buyer.js`（`[dropin-vault-return-PROBE]` 探针前缀）

### 改动文件

- `src/app.js`（挂载新路由，`dropin-vault-without-purchase` 之后）
- `docs/test-cases.md`（新增 RB1–N 段）
- `docs/debug-log.md`（记录待实测探针清单）
- `docs/todos.md`

### 待办（未完成，需要浏览器/sandbox 环境）

- 执行 Supabase SQL 插入 `demohub.products` 新行（sort_order=5），重启 demo-hub 后首页才会出现该产品卡片：
  ```sql
  INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
  VALUES ('braintree', 'server-sdk', 'dropin-vault-return-buyer', 'Drop-in Vault (Return Buyer)', 'Returning customer pays again using a saved payment method (client token with customerId)', true, 5);
  ```
- 按 `docs/test-cases.md` RB 段跑真实 sandbox 测试（已存卡回显、空状态降级、自举闭环、`payload.vaulted` 字段、重复 vault 风险、PayPal/Venmo/Apple Pay/Google Pay 各支付方式），结论回填 `docs/debug-log.md`

---

## 2026-08-21 — Braintree Drop-in Vault（No Purchase）demo 新增

新增 `braintree/server-sdk/dropin-vault-without-purchase`：Drop-in UI 收集支付方式，点击后**不下单**，服务端直接把支付方式存入 Vault；卡类（信用卡/Apple Pay/Google Pay）走 `verifyCard` 卡验证。基线是 `dropin-vault-with-purchase`，去金额、去 `transaction.sale`、改 `paymentMethod.create`。

### 关键决策

- 不用 `_factory.js`（只支持 `transaction.sale`），写自定义 `Router()` 路由（GET + `POST /api/.../vault`）
- find-first 客户处理：`customer.find` 命中直接挂支付方式；未命中先 `customer.create`（不带 nonce）。`verifyCard` 统一放 `paymentMethod.create` 顶层 `options`，两条分支逻辑一致
- `verifyCard` 仅对 `['CreditCard','ApplePayCard','AndroidPayCard']` 传 `true`
- 无金额 UI，内部常量 `VERIFICATION_AMOUNT='1.00'` 只喂给钱包 sheet 渲染和 3DS，不展示给用户
- PayPal 用 `flow:'vault'`，去掉 `paypalCredit`（Credit 仅限 checkout 流程）
- clientToken 生成时不带 `customerId`（F5）：Drop-in 每次都全新录入，不回显已存支付方式——这是 demo 目的，非 bug
- 3DS 对 card + Google Pay 生效，Apple Pay 钱包内部跳过，无需代码特判

### 新增文件

- `src/routes/braintree/server-sdk/dropin-vault-without-purchase.js`（自定义路由：GET 渲染 + POST vault）
- `src/views/braintree/server-sdk/dropin-vault-without-purchase.ejs`
- `src/public/js/braintree/server-sdk/dropin-vault-without-purchase.js`（`[dropin-vault-noP-PROBE]` 探针前缀）

### 改动文件

- `src/app.js`（挂载新路由）
- `docs/test-cases.md`（新增 VNP1–20 段）
- `docs/debug-log.md`（记录待实测探针清单，见下条）

### 待办（未完成，需要浏览器/sandbox 环境）

- 执行 Supabase SQL 插入 `demohub.products` 新行（sort_order=4），重启 demo-hub 后首页才会出现该产品卡片：
  ```sql
  INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
  VALUES ('braintree', 'server-sdk', 'dropin-vault-without-purchase', 'Drop-in Vault (No Purchase)', 'Vault a new customer''s payment method with card verification — no purchase', true, 4);
  ```
- 按 `docs/test-cases.md` VNP1–20 跑真实 sandbox 测试（Apple Pay / Google Pay / 3DS 均需实机或已配置的浏览器环境），结论回填 `docs/debug-log.md` 对应条目并勾选 test-cases

---

## 2026-06-23 — Shipping Module 功能增强（JSSDK v5）

### 根因修复

- **`.env` `PUBLIC_BASE_URL`**：`demo.cwen5.com` → `pp.cwen5.com`。hostname 中间件会把 `/paypal/*` POST 302 重定向到 `pp.cwen5.com` 并丢失 body，导致所有 callback 静默失败（整个 demo 不工作的根因）。

### 新增功能

- **PICKUP_IN_STORE 选项**：OPTIONS 新增 `{ id:"4", label:"DR US Store", type:"PICKUP_IN_STORE", cost:0 }`
- **`PATCH /api/shipping-module/patch-pickup-shipping`** 端点（第 5 个）：`onApprove` 时调用；GET order 确认 `purchase_units[0].shipping.options.find(o => o.selected).type === "PICKUP_IN_STORE"`，用 `op:"replace"` 覆写 `shipping/name`（S2S DR US Store）和 `shipping/address`（350 Fifth Avenue, New York NY 10118）
- **DC 守卫**：`SHIPPING_ADDRESS` 事件且 area1/area2 为 DC → 422 STATE_ERROR（Rule 20：ADDRESS_ERROR 只匹配地址事件）
- **NY $10 Summer Big Sale Discount**（US merchant only）：breakdown 加 `discount.breakdown[{discount_code:"SUMMER_SALE",description:"$10 off for summer sale"}]`；`valueR = fmt(itemR+taxR+shipR-10)`
- **默认 merchant 改为 US**（GET 路由 query 默认值）
- **UI 测试提示框**：黄色 notice，说明测试账号 `cwenup2@personal.com / 2wsxCDE3` + DC/NY 两个场景

### 关键调试发现（见 debug-log.md）

- GET order APPROVED 状态：shipping options 在 `purchase_units[0].shipping.options`，不是顶层 `shipping_options`
- PATCH 时 `shipping/name` + `shipping/address` 在 APPROVED 状态已存在 → 必须 `op:"replace"`，用 `"add"` 报 INVALID_PATCH_OPERATION

### 改动文件

- `apps/demo-hub/.env`
- `src/routes/paypal/jssdk-v5/shipping-module.js`
- `src/views/paypal/jssdk-v5/shipping-module.ejs`
- `src/public/js/paypal/jssdk-v5/shipping-module.js`

---

## 2026-06-18 — Braintree Hosted Fields demo 新增

### 新增文件

- `src/routes/braintree/server-sdk/hosted-fields.js`（工厂路由：clientTokenOptions + buildTransaction，无 paymentType 分支）
- `src/views/braintree/server-sdk/hosted-fields.ejs`（3 字段表单 + window.DEMO 注入 + 4 个 SDK 脚本 + 本页 style）
- `src/public/js/braintree/server-sdk/hosted-fields.js`（完整前端逻辑：client/hostedFields/dataCollector + 8 事件 + inspect + 卡种图标 + 3DS verifyCard + tokenize + sale）

### 修改文件

- `src/app.js`：在 dropin-ui 下新增 `app.use(btSdk, require('./routes/braintree/server-sdk/hosted-fields'))`

### 关键实现

- 8 个事件全部 `console.log('[hf-EVENT]')` 打印；`cardTypeChange`/`binAvailable` 额外 `inspect()`
- 卡种 SVG 图标（visa/mastercard/amex/discover/jcb/diners-club/unionpay + neutral）随 `cardTypeChange` 切换
- CVV label + placeholder 随 amex（4 位 CID）自适应（`setAttribute`）
- 3DS 可选开关（`threeds-toggle`）；开启时 `verifyCard` + `liabilityShift` 决策；关闭时直接 `sendSale`
- 币种切换走 reload（BT-2：GET clientTokenOptions 与 POST buildTransaction 使用同一 merchantAccountId）
- `getState()` 全字段 isValid 控制 pay-btn disabled；tokenize 错误按错误码给中文文案
- New Payment（reset）清空字段 + 恢复表单

### 验证状态

- GET 路由 + EJS 渲染：✅（curl 200，含 hf-number + clientToken）
- 浏览器端测试：待人工验证（见 test-cases.md）

---

## 2026-06-15 — Braintree Drop-in Apple Pay 参数补全 + billingContact 回传

### Apple Pay Drop-in 配置增强

**前端（`public/js/braintree/server-sdk/dropin-ui.js`）：**

- 新增常量 `AP_BUTTON_STYLE = 'black'`、`AP_SESSION_VERSION = 4`（v4 支持 `requiredBillingContactFields`）
- `applePay` 配置补全：`buttonStyle`、`applePaySessionVersion`、`total.type: 'final'`、`requiredBillingContactFields: ['name','phone','email','postalAddress']`、`lineItems`
- `updateConfiguration('applePay', ...)` 金额变更时同步上述新字段
- `onPayClick` 提取 `payload.details.rawPaymentData.billingContact` → 作为 `apBillingContact` 传给后端

**后端（`routes/braintree/server-sdk/dropin-ui.js`）：**

- 新增 `ApplePayCard` 分支：用 `apBillingContact` 覆盖 `billing`（firstName/lastName/streetAddress/extendedAddress/locality/region/postalCode/countryCodeAlpha2）和 `customer`（firstName/lastName/email/internationalPhone）的默认常量
- billingContact 字段守卫：`if (bc.xxx)` 只覆盖存在的字段，sandbox 无 email/phone 时保持常量不变

**Apple Pay billingContact → transaction.sale 字段映射：**

| billingContact 字段 | transaction.sale 字段 |
|---|---|
| `givenName` / `familyName` | `customer.firstName/lastName` + `billing.firstName/lastName` |
| `addressLines[0]` | `billing.streetAddress` |
| `addressLines[1]` | `billing.extendedAddress` |
| `locality` | `billing.locality` |
| `administrativeArea` | `billing.region` |
| `postalCode` | `billing.postalCode` |
| `countryCode` | `billing.countryCodeAlpha2` |
| `emailAddress` | `customer.email` |
| `phoneNumber` | `customer.internationalPhone`（剥非数字，COUNTRY_DIAL_MAP 取区号） |

**设计文档同步更新：**
- `docs/design/braintree/2026-06-11-design-fe-braintree-dropin-ui.md`
- `docs/design/braintree/2026-06-11-design-be-braintree-dropin-ui.md`

---

## 2026-06-13 — 子域名路由隔离 + Braintree 多轮优化

### 子域名路由（`src/app.js`）

在 `express.static` 之后、路由之前加 hostname 中间件，实现三个子域名隔离：

| 域名 | 职责 |
|------|------|
| `demo.cwen5.com` | 首页；访问 `/paypal/…` → 302 `pp.cwen5.com`；`/braintree/…` → 302 `bt.cwen5.com` |
| `pp.cwen5.com` | PayPal demos；其他路径 → 302 `demo.cwen5.com/` |
| `bt.cwen5.com` | Braintree demos；其他路径 → 302 `demo.cwen5.com/`；Apple Pay 注册域名 |

**动机：** Apple Pay merchant certificate 必须与访问域名一致；PayPal 和 Braintree 用不同商户账户，各自注册独立子域名避免证书冲突。Apple Pay Braintree sandbox 通过注册 `bt.cwen5.com` + sandbox tester 账号验证成功。

### Braintree Drop-in UI 持续优化（Rounds 9–11）

- **PayPal config 全量化**：`paypalConfig` 共享对象（paypal + paypalCredit）；完整 13 个参数（flow/intent/offerCredit/displayName/enableShippingAddress/shippingAddressEditable/landingPageType/userAction/shippingAddressOverride/lineItems/amountBreakdown）
- **买家联系方式回传**：PayPal `payload.details.email/phone/countryCode` → `customer.email` + `customer/shipping.internationalPhone`（`COUNTRY_DIAL_MAP`）
- **`internationalPhone` 全量**：所有支付方式（信用卡/Apple Pay/Google Pay/Venmo）base params 加 `internationalPhone`，PayPal 分支后覆盖
- **POST 响应精简**：`{ transactionId, status, paymentInstrumentType, transaction: tx }` 直接透传完整 tx
- **Google Pay 参数扩充**：`transactionInfo` 加 `countryCode/totalPriceLabel/checkoutOption`；新增 `button`（`buttonColor/buttonType/buttonSizeMode`）
- **UI 改进**：`#response-data` 加 `max-height:280px; overflow-y:auto` 滚动条
- **`_factory.js` console**：`inspect('transaction', data.transaction)` 浏览器控制台展示完整 tx

---

## 2026-06-12 — Braintree Drop-in UI 实现完成

**路由：** `/braintree/server-sdk/dropin-ui`  
**改动文件：** 4 个

| 文件 | 动作 |
|------|------|
| `src/routes/braintree/server-sdk/_factory.js` | 新增 `clientTokenOptions(req)` 可选回调；GET handler 传 `currency` 给 EJS |
| `src/routes/braintree/server-sdk/dropin-ui.js` | 替换占位符：`createBraintreeRoute` + `clientTokenOptions`（merchantAccountId 按 currency）+ 完整 `buildTransaction`（含 billing/shipping/customer/descriptor；PayPal/Venmo 专属参数；console.log）|
| `src/views/braintree/server-sdk/dropin-ui.ejs` | 新建：amount-row（USD/EUR select + amount + Update）+ 3DS toggle + Drop-in 容器 + Pay Now + New Payment + result 状态行 + response-data JSON 块 + test-hint |
| `src/public/js/braintree/server-sdk/dropin-ui.js` | 新建：IIFE；buildDropInOptions（含 3DS toggle 检测）；recreateDropIn / teardownAndRecreate；wireControls（Update→reload if currency changed；3DS toggle→teardown+recreate；reset-btn→清空+teardown+recreate）；wireDropIn（payBtn.onclick 赋值）；onPayClick（3DS requestOpts + fetch + clearSelectedPaymentMethod）；showResult / showResponseData / clearResponseData |

**实现后修正（Round 3）：**

1. **cardholderName 移除**：`card: { cardholderName: { required: true } }` → `card: {}`（用户不需要姓名字段）
2. **CVV 字段**：Drop-in CVV 显示由 merchant account AVS/CVV 设置决定，非前端参数；需在 Braintree 控制台 Settings → Processing → CVV 开启
3. **descriptor.url 超长**：`demo.paypal.com`（15 字符）超出 13 字符限制 → 改为 `cwen5.com`
4. **showResult CSS 类名 bug**：`result-msg--success` 无法匹配 `.result-msg.success` → 改为 `result-msg success`
5. **成功后 Pay Now 仍可点击**：nonce 重用报错 → 成功后隐藏 Pay Now + 显示 "New Payment"（Braintree 紫色）；点击 teardown+recreate 回到支付方式选择界面

**结果展示：** 状态行（#result）+ JSON 响应块（#response-data `<pre>`，成功后展示 transactionId/status）

---

## 2026-06-10 — 全量文档审计：代码 ↔ CLAUDE.md/DESIGN.md 回写（Opus 仅文档）

派 3 个只读 agent 并行审计 v5 层 / v6 层 / 顶层文档，对照全部已建 demo（v5 22 个 + v6 20 个）找文档漂移。symlink 确认：`views/`、`public/js/` 下的 v5/v6 CLAUDE.md 均软链到 `routes/` 同名文件，改一处覆盖三处。

**已回写（现修）：**
- `apps/demo-hub/CLAUDE.md`：v5「14 个」→「22 个」；目录结构与路由清单补全 jssdk-v6（20 个 demo）
- `src/routes/paypal/jssdk-v6/CLAUDE.md`（覆盖 symlink）：`plm-js` TBD→✅ 已实现；Vault ACDC Setup-Only「📝 待实现」→✅ 已实现
- `apps/demo-hub/DESIGN.md`：SDK 深浅色表加「状态」列，标注 PayPal v5/v6 已建、braintree/stripe/adyen 预留未建
- 根 `CLAUDE.md` + `CLAUDE.en.md`（双语同步）：「新增产品」第五步、「新增 Provider」流程加入 DESIGN.md 颜色登记步骤

**两个标记项后续已完成（同日，派 agent + 复核）：**
- `CLAUDE.en.md` 全量同步：经逐节比对，64 行差距大半是中文版「`###` 后空行」格式约定，真实内容缺口仅 3 处（运行架构 build:admin + 构建步骤注释、新 App 检查清单 eng-review 描述、新增电商站验证注释），已补；中英 22 个 `##` 标题 1:1 对齐
- `docs/design/paypal/2026-05-18-design-be-jssdk-v5-file-map.md`：补齐 6 个 demo（APM 2 + Fastlane 2 + Shipping + Contact）完整文件映射 + SDK 参数速查表 6 行

---

## 2026-06-10 — 首页视觉层级重构设计（B 色块分区，Opus 仅文档）

**问题：** 首页三层分组（provider → sdk → 卡片）层级倒挂——大类 provider 10px 灰、小类 sdk 9px 更暗灰，反而比卡片标题 12px 亮白还小还灰，导致「看不清分类、颜色不明显、折叠不明显」。

**讨论：** 调用 `superpowers:brainstorming` + `ui-ux-pro-max` 与用户讨论，确认决策：
- 方向 = **B 色块分区**（保留终端风 + provider 品牌色左边框/淡背景带 + 字体层级翻正）
- 卡片配色维度 = **按 sdk 小类**
- sdk 与 provider 品牌色关系 = **同色系深浅变化**（不彩虹化）

**方案要点：**
- provider 大类：10px→22px、`--fg` 亮白、4px 品牌色左边框 + 极淡背景带、12px 品牌色标记、箭头 ~16px 染色
- sdk 小类：9px→13px、改 chip（同色系淡底 + 深浅色圆点）、缩进嵌套
- demo 卡片：顶部渐变条 + 极淡背景调改用 sdk 深浅色、`h3` 12px→13px
- sdk 深浅色表 + 兜底派生规则；双主题 + 对比度 ≥4.5:1（低对比品牌色只作装饰块不作文字色）

**本次产出（markdown only）：**
- `docs/design/2026-06-10-design-fe-home-visual-hierarchy.md`：完整前端设计文档
- `docs/todos.md`：新增「首页视觉层级重构」任务块（HV-0 ~ HV-5）
- `docs/progress.md`：本条

**状态：** 设计完成，待切换非 Opus 模型实现 `index.ejs` + `layout.css`。

---

## 2026-06-10 — APM iDEAL 实现完成（JSSDK v5）

**新增 demo：** `paypal/jssdk-v5/apm-jssdk` — iDEAL 荷兰银行重定向 APM（JSSDK Marks + Buttons + Orders v2，EUR，中国商户）

**本次代码产出（Sonnet 实现）：**
- `src/config/constants.js`：新增 `NL_SHIPPING`（荷兰地址：Keizersgracht 123, Amsterdam, NL）并加入 `module.exports`
- `src/routes/paypal/jssdk-v5/apm-jssdk.js`：自定义路由 3 端点（GET 渲染 / create-order / capture-order）；CN token；EUR 锁定；`payment_source.ideal`（country_code:NL / name / experience_context 含 brand_name + locale + return/cancel_url）；`NL_SHIPPING`；inspect/probe console.log；规则 13 服务端返回完整体
- `src/views/paypal/jssdk-v5/apm-jssdk.ejs`：iDEAL 说明条（英文）+ EUR Amount 输入 + `#ideal-mark` + `#ideal-btn`（sdk-loading 初始态）+ 结果区；`window.DEMO.urls` 注入；引入 `apm-ideal.js`
- `src/public/js/paypal/jssdk-v5/apm-ideal.js`：IIFE；`paypalSDK.Marks({ fundingSource: IDEAL })` 渲染 Mark；`paypalSDK.Buttons({ fundingSource: IDEAL })` 渲染 Button；createOrder（amount 校验 + fetch）；onApprove（capture + 规则 13）；onCancel/onError
- `src/app.js`：v5 区块 contact-module 之后追加挂载一行

**关键约束遵守：** 中国商户 getCNToken + PAYPAL_CN_CLIENT_ID；货币锁 EUR；不设 processing_instruction；intent CAPTURE；双重 fundingSource: IDEAL；SDK URL 含 components=buttons,marks&enable-funding=ideal&currency=EUR&buyer-country=NL；规则 13 严格（PENDING→error）

**待办：** ⏳ Supabase INSERT 用户手动执行；Task 7 浏览器端到端 QA + 7 项 inspect/probe 定稿（回填计划 Task 7 §6 + test-cases.md）。

---

## 2026-06-10 — Contact Module 实现完成（JSSDK v5）

**新增 demo：** `paypal/jssdk-v5/contact-module` — 买家在 PayPal 结账查看/编辑 email 与电话（contact_preference，US only）

**本次代码产出（Sonnet 实现）：**
- `src/routes/paypal/jssdk-v5/contact-module.js`：自定义路由 3 端点（GET 渲染 / create-order / capture-order）；US-only `getUSToken`；内置 `CONTACT_PREFS` 白名单（非法 fallback `UPDATE_CONTACT_INFO`）+ `DEMO_CONTACT`（固定 sandbox 联系方式）；ECS 建单体含 `contact_preference` + `SET_PROVIDED_ADDRESS` + `shipping.email_address/phone_number`；Approach A：capture 端点内先 GET Order 读联系方式再 capture，返回 `{id, status, captureId, contact, raw}`；全程 inspect/probe console.log
- `src/views/paypal/jssdk-v5/contact-module.ejs`：US-only 提示条（accent 左边框复用现有 token）；contact preference 下拉（三选项，默认 UPDATE）；`#pref-hint` 动态英文提示行；USD 纯文本锁定；只读联系方式展示区；info notice；无 sdk-loading spinner
- `src/public/js/paypal/jssdk-v5/contact-module.js`：IIFE；`updatePrefHint()` 随下拉 change + page load 初始化；amount blur 格式化 + `validateAmount`；`paypalSDK.Buttons` createOrder（发 amount + contactPreference）/ onApprove（capture + 规则 13 复判 raw + 展示最终 email/phone）/ onCancel / onError；showResult 正确 CSS 类（`result-msg success/error`）
- `src/app.js`：v5 区块 shipping-module 之后追加挂载一行
- `src/routes/paypal/jssdk-v5/CLAUDE.md`：SDK params 表加 contact-module 行；自定义路由备注加 contact-module 段；新增规则 21

**关键决策：** 下拉三种 preference（默认 UPDATE）；固定 sandbox 联系方式（email + phone）；结果仅展示最终联系方式（不做 before/after）；US 商户 + USD 锁定；Approach A 单端点折叠 GET Order + capture。

**待办：** ⏳ Supabase INSERT 用户手动执行；Task CM-6 浏览器端到端 QA（UPDATE/RETAIN/NO 三种 preference 行为 + inspect/probe 定稿）。

---

## 2026-06-10 — Contact Module 设计 + 计划（JSSDK v5，仅文档）

**本次产出（Opus 只写 markdown）：**
- `docs/req/paypal/2026-06-10-req-jssdk-v5-contact-module.md`、`docs/design/paypal/2026-06-10-design-be-...`、`docs/design/paypal/2026-06-10-design-fe-...`、`docs/plans/paypal/2026-06-10-plan-jssdk-v5-contact-module-v1.md`

---

## 2026-06-09 — Shipping Module 实现完成（JSSDK v5）

**新增 demo：** `paypal/jssdk-v5/shipping-module` — server-side shipping callbacks（PayPal Buttons + GET_FROM_FILE + order_update_callback_config）

**实现内容：**
- `src/routes/paypal/jssdk-v5/shipping-module.js`：4 handler（GET 渲染 / create-order / callback / capture-order）
  - CN/US 切换（merchant query/body）；CN SDK URL 加 `buyer-country=US`
  - `buildCallbackUrl`：cart 信息（item_total/currency/decline）内嵌 callback_url query（无状态，文档推荐）
  - callback 端点：NaN/负数守卫 → decline 分支（422 + ADDRESS/OPTION_ERRORS 按事件区分）→ 成功路径（D2 取整顺序保证金额一致性）
  - 三运送选项 Free $0（默认）/ USPS Priority $7 / 1-Day $10；税率固定 5%
  - 响应顶层 id 用回调请求体的 order id（服务器实测核实）
- `src/views/paypal/jssdk-v5/shipping-module.ejs`：Merchant/Currency/Amount 控件行 + Subscribe 复选框 + Simulate decline 下拉 + info notice + scoped style
- `src/public/js/paypal/jssdk-v5/shipping-module.js`：readControls 发全部控件；merchant/currency change → reload 保留彼此；capture 展示最终金额（含运费）；规则 13 COMPLETED 判定
- `src/app.js`：v5 区块 fastlane-fp 之后挂载
- `.env.example`：新增 `PUBLIC_BASE_URL`
- `src/routes/paypal/jssdk-v5/CLAUDE.md`：SDK params 表 + 自定义路由备注 + 规则 20

**已知决策：**
- D1：假定 `.env` 一定配了 `PUBLIC_BASE_URL`，不做漏配兜底
- D2：先取整再求和（itemR/taxR/shipR → valueR），奇数分税额下 value 与 breakdown 之和严格一致

**待完成（服务器）：**
- Supabase INSERT（用户手动执行）→ 重启 → 本地 curl QA → 部署后 inspect/probe 定稿

---

## 2026-06-09 — fastlane-fp API 3DS orderId 问题修复（sessionKey 方案）

**问题**：API 3DS 回调 URL 为 `...?state=undefined&code=undefined&liability_shift=POSSIBLE`，PayPal card 3DS 不回传 orderId（与标准 Buttons `?token=<orderId>` 行为不同），导致 return handler 无法发起 capture。

**方案**：pre-generate sessionKey → embed in return_url → store Map after create-order → lookup on return

具体实现（`fastlane-fp.js` 路由文件）：
- 模块顶部加 `const crypto = require('crypto')` 和 `const threeDSSessionStore = new Map()`
- `create-order` POST handler：API flow 时 `sessionKey = crypto.randomBytes(16).hex()`，传入 `buildFastlaneOrderBody` 嵌入 `return_url?session=<key>`；调 PayPal 成功后 `threeDSSessionStore.set(sessionKey, order.id)`，`setTimeout` 10分钟自动 delete
- `buildFastlaneOrderBody`：接受 `sessionKey` 参数，`return_url` 改为 `...?session=${sessionKey}`
- `return` GET handler：读 `req.query.session` → `threeDSSessionStore.get(key)` 得 orderId → delete（单次）→ 发 capture

同步更新文档（5 个 markdown）：req §7 / be 设计 §2.2/§2.3/§3/§8 / plan Task 1 / CLAUDE.md / todos Task 7

---

## 2026-06-09 — fastlane-fp 两处修订（bug fix + 新功能）

**Bug fix：member-有卡 Payment 步 Edit 按钮不可见**

原因：`setActive(stepPayment)` 只加 `fl-active`，CSS `.fl-visited:not(.fl-active)` 规则导致 Edit 按钮始终隐藏。
修复：
- `fastlane-fp.js` — member-有卡分支 `setActive(stepPayment)` 后紧接 `markVisited(stepPayment)`
- `fastlane-fp.ejs` — 追加 CSS 规则 `.fl-step.fl-active.fl-visited .fl-step__edit { opacity: 1; pointer-events: auto; }`

**新功能：3DS Flow 下拉加 "None / When Required" 选项（默认）**

原因：强制 JSSDK/API 3DS 不方便日常测试普通卡。
修复：
- `fastlane-fp.ejs` — `<select>` 加 `<option value="none">` 作为第一项/默认
- `fastlane-fp.js` — checkout 加 `if (threeDSFlow === 'none')` 分支直接 `createAndJudge`，原 jssdk 改为 `else if`

**同步更新文档**（6 个 markdown）：req / fe 设计 / be 设计 / plan / todos / CLAUDE.md

---

## 2026-06-09 — Fastlane Flexible（fastlane-fp）代码实现完成（Tasks 1–5, 8）

**代码实现（Sonnet 模型执行）：**

- **`src/routes/paypal/jssdk-v5/fastlane-fp.js`** — 自定义路由（3 端点）
  - GET 渲染：`components=fastlane,three-domain-secure&buyer-country=US&currency=USD`；`sdkClientToken = getUSClientToken({ intent:'sdk_init' })`；USD 锁定
  - POST create-order：读 `{ paymentToken, shippingAddress, billingAddress, amount, threeDSFlow }`；`buildFastlaneOrderBody`（API flow 注入 `card.attributes.verification.method=SCA_ALWAYS` + `card.experience_context.return_url/cancel_url`；return_url 由 `req.protocol+host` 动态拼）；`mapShipping` 从 pui 复制（规则 1，不跨产品共用）；inspect/probe 打印 request body + order body + PayPal 响应
  - GET return：inspect `req.query` 确认 orderId 参数名（推断 `?token=`）；`fp_cancel` → 渲染取消态；服务端 `POST /v2/checkout/orders/:id/capture`；规则 13 判定 `captures[0].status === 'COMPLETED'`；完整 order JSON 渲染到结果页
  - D1 决策（用户已拍板）：简单 POST capture，已知刷新 return 页显示 ORDER_ALREADY_CAPTURED 为预期行为
  - D2 决策：`mapShipping` 复制到本文件（不动 pui.js）
- **`src/views/paypal/jssdk-v5/fastlane-fp-return.ejs`** — API 3DS return 结果页（不加载 Fastlane SDK）；三态（success `✓ COMPLETED` / cancelled / error）；`<pre>` 展示完整 order JSON；返回 Demo 链接
- **`src/views/paypal/jssdk-v5/fastlane-fp.ejs`** — 四段式表单（Customer / Shipping / **Billing** / Payment）；复用 pui 三态 CSS（`fl-active` / `fl-visited` / locked）；序号扩到 1/2/3/4；`#step-billing[hidden]{display:none}` 供 member-有卡隐藏；Payment 步内 3DS Flow `<select>`（JSSDK / API）+ `#selected-card` + `#card-component` + `#payment-watermark`；`data-sdk-client-token` 加载 Fastlane SDK；`window.DEMO` 注入 createOrder URL + amount + currency
- **`src/public/js/paypal/jssdk-v5/fastlane-fp.js`** — IIFE + `'use strict'`，全程 inspect/probe console.log：
  - 初始化：`FastlaneCardComponent`（非 pui 的 `FastlanePaymentComponent`）+ `FastlaneWatermarkComponent`
  - Email → `lookupCustomerByEmail` → `triggerAuthenticationFlow`；member-有卡（隐藏 Billing + renderSelectedCard + watermark → Payment）/ member-无卡（Shipping → Billing）/ guest（Shipping → Billing）
  - 收货提交 → Billing（与 pui 区别：不跳 Payment，先到 Billing）
  - 账单提交：组装 flat `billingAddress`；`FastlaneCardComponent({ fields: { phoneNumber/postalCode/cardholderName } })` 渲染卡组件
  - JSSDK 3DS：`window.paypal.ThreeDomainSecureClient.isEligible(params)` → `show()` → inspect nonce / authenticationState / liabilityShift → 替换 `paymentToken.id = results.nonce` → create-order → `judgeInline`（规则 13）
  - API 3DS：create-order → `PAYER_ACTION_REQUIRED` → `window.location.href = payer-action href` 跳转；非 PAYER_ACTION_REQUIRED → `judgeInline` 内联判定
  - member-有卡：`showCardSelector` 换卡；`showShippingAddressSelector` 换地址
  - D3 决策：所有辅助函数（formatPhone/getAddressSummary/validateFields/setActive/markVisited/showResult/setBillingSummary/renderSelectedCard）复制到本文件（产品自包含，不动 pui.js）
  - 成功后全部 Edit + Checkout 按钮 disabled，刷新重试
- **`src/app.js`** — 追加 `app.use(v5, require('./routes/paypal/jssdk-v5/fastlane-fp'))` 于 fastlane-pui 之后
- **`src/routes/paypal/jssdk-v5/CLAUDE.md`** — SDK params 表新增 fastlane-fp 行；自定义路由备注新增 fastlane-fp 详细说明

**待用户操作（按顺序）：**
1. Supabase SQL Editor 执行（见 be 设计 §6.1 的 INSERT — 自动取 sort_order max+1）
2. 重启 demo-hub（`npm run dev:demo-hub`）
3. 手动 QA（Task 7 清单，12 个场景）：
   - guest + JSSDK 3DS（卡 4000 0000 0000 2503 → 挑战 → `✓ COMPLETED`）
   - guest + API 3DS（卡 5329 8797 3531 6929 → 跳转 → return 页 `✓ COMPLETED`）
   - guest + 普通卡（JSSDK flow, not eligible → 直接下单成功）
   - member-有卡（OTP 111111 → Billing 隐藏 → Payment 显存卡 → Checkout）
   - member 换卡/换地址（showCardSelector / showShippingAddressSelector 生效）
   - member-无卡（走 Billing + 卡组件）
   - API 3DS 取消（return 页取消提示）
   - OTP 失败回退（错误 OTP → 访客流程）
   - JSSDK 3DS 认证失败（显示错误，按钮恢复）
   - API 3DS 未触发挑战（judgeInline 内联判定）
   - 虚拟商品（不勾选 shipping-required）
   - member-有卡 × API 3DS
4. inspect/probe 定稿后回填 fe/be 设计文档（去掉推断标记），记 debug-log

---

## 2026-06-08 — Fastlane Quick Start（fastlane-pui）实现完成

**代码实现（Sonnet 模型执行）：**

- **`src/config/paypal.js`** — `getUSClientToken` 加可选 `{ intent } = {}` 参数（非破坏性；v6 现有调用不受影响）
- **`src/routes/paypal/jssdk-v5/fastlane-pui.js`** — 自定义路由；GET 渲染（intent=sdk_init client token）；POST create-order（single_use_token + shipping camelCase→snake_case 映射，USD 锁定）；`buildFastlaneOrderBody` + `mapShipping`；成功判定 captures[0].status=COMPLETED
- **`src/views/paypal/jssdk-v5/fastlane-pui.ejs`** — 三段式表单（Customer / Shipping / Payment）；`window.DEMO` 注入；`data-sdk-client-token` 加载 Fastlane SDK；无 `sdkUrl` 传 header（header 仅条件性加载）
- **`src/public/js/paypal/jssdk-v5/fastlane-pui.js`** — IIFE；Fastlane 初始化/email/OTP 认证/收货/FastlanePaymentComponent/下单全流程；inspect/probe 规则：逐个 console.log 每个返回对象
- **`src/app.js`** — 追加 `app.use(v5, require('./routes/paypal/jssdk-v5/fastlane-pui'))` 于 plm-js 之后
- **`src/routes/paypal/jssdk-v5/CLAUDE.md`** — SDK params 表新增 fastlane-pui 行；自定义路由备注新增 fastlane-pui.js 说明

**待用户操作：**
1. 在 Supabase SQL Editor 执行 INSERT（见 Task 6 SQL）
2. 重启 demo-hub（`npm run dev:demo-hub`）
3. 手动 QA：访客路径（测试卡 4005 5192 0000 0004）+ 会员路径（OTP 111111）+ 确认 captures[0].status=COMPLETED（自动扣款）

---

## 2026-06-05 — JSSDK v6 ACDC Vault with Purchase 实现完成（Task 20）

**代码实现（Sonnet 模型执行）：**

- **`src/routes/paypal/jssdk-v6/vault-acdc-with-purchase.js`** — 3 端点（create-order / GET order / capture-order）；`saveVault` 条件加 `vault.store_in_vault:ON_SUCCESS` + random `CUST_` merchant_customer_id；capture 提取 `payment_source.card.attributes.vault.{id, customer.id}` → 顶层 `vaultId`/`customerId`；`orderId` 全链路小写 d（V6-1）
- **`src/views/paypal/jssdk-v6/vault-acdc-with-purchase.ejs`** — 三段式脚本加载；SCA 下拉 disabled；save-card checkbox 默认勾选；Vault Result 面板；链接指向 v6 acdc demo
- **`src/public/js/paypal/jssdk-v6/vault-acdc-with-purchase.js`** — IIFE；`createCardFieldsOneTimePaymentSession()`（无参）；`getVaultChecked`/`showVaultResult`；`doCapture` 后调 `showVaultResult`；P1–P4 probe 日志（首跑后删）；`decide3DSAndCapture` GET 兜底保留
- **`src/app.js`** — 追加 `app.use(v6, require('./routes/paypal/jssdk-v6/vault-acdc-with-purchase'))` 于 vault-acdc-setup-only 之后
- **`src/routes/paypal/jssdk-v6/CLAUDE.md`** — 追加 V6-ACDC-VAULT-1..6 规则 + 组件表新增 vault-acdc-with-purchase 行

**待用户操作：**
1. 在 Supabase SQL Editor 执行 INSERT（Task 5 SQL，sort_order = vault-acdc-setup-only 的 sort_order + 1）
2. 重启 demo-hub（`npm run dev:demo-hub`）
3. 手动 DoD 验收（勾选 save-card 测试卡 4012 0000 3333 0026 → 确认 Vault Token 非空；不勾选 → 确认 not returned）
4. 首跑后删探针（P1–P4 `inspect()` 调用 + `inspect` 函数），并将结论记入 `docs/debug-log.md`

---

## 2026-06-05 — JSSDK v6 ACDC Vault with Purchase 设计 + 计划 + Eng Review（Task 20）

**背景：** 为 `/paypal/jssdk-v6/vault-acdc-with-purchase` 完成需求、前后端设计、实现计划，并过 `/plan-eng-review`，待切非 Opus 模型执行代码。

**模型：** v6 `acdc`（card-fields 一次性 `createCardFieldsOneTimePaymentSession` + submit 状态机 + 3DS decide+capture）**＋** v5 `vault-acdc-with-purchase`（vault 层：save-card 复选框 → `store_in_vault: ON_SUCCESS` + `merchant_customer_id`；capture 提取 `vaultId`/`customerId`；Vault Result 框）。

**关键决策（用户拍板）：**
- create-order body 与 v5 **逐字一致**，唯一差异 `orderId` 小写 d（V6-1）。
- 3DS **忠实镜像 v5**：SCA 下拉禁用、固定 `SCA_WHEN_REQUIRED`、保留「3DS 测试见 ACDC demo」提示（链接改 v6 acdc）。
- 3DS 兜底（GET order + decide3DSAndCapture GET 分支）**保留**（对齐 v6 acdc/v5，近 dead 但作安全网）。

**新建文件（4 个 markdown）：**
- `docs/req/paypal/2026-06-05-req-jssdk-v6-vault-acdc-with-purchase.md`
- `docs/design/paypal/2026-06-05-design-be-jssdk-v6-vault-acdc-with-purchase.md`
- `docs/design/paypal/2026-06-05-design-fe-jssdk-v6-vault-acdc-with-purchase.md`
- `docs/plans/paypal/2026-06-05-plan-jssdk-v6-vault-acdc-with-purchase-v1.md`（含 Eng Review Report + GSTACK REVIEW REPORT）

**Eng Review 结论：** CLEARED — 按计划实现。5 代码文件、0 新服务（footprint 同 vault-acdc-setup-only）。1 个 watch-item：探针 **P1** —— 确认 `createCardFieldsOneTimePaymentSession()` 无参是否真存卡（PayPal 按钮 vault 当年用 `savePayment: true`）；集成文档示例为无参 + server `store_in_vault`，故无参为正确默认，万一不存卡再加选项并记 debug-log。

**待用户操作：**
- 切非 Opus 模型实现 Task 1/3/4（route/ejs/js）+ Task 6（CLAUDE.md 规则段 V6-ACDC-VAULT-1..6 + components 表）。
- Supabase INSERT 一行（`product_key='vault-acdc-with-purchase'`，sort_order 取 v6 组 max+1）。

**状态：** Task 20 设计 + 计划 + eng review ✅，待实现代码。

---

## 2026-06-04 — JSSDK v6 PLM HTML 实现（Task 23）

**背景：** 基于 2026-06-04 的设计文档 + 实现计划，实现 PayPal JSSDK v6 PLM HTML demo，路由 `/paypal/jssdk-v6/plm-html`。

**新建文件（3 个）：**
- `src/routes/paypal/jssdk-v6/plm-html.js`（GET-only 自定义路由；COUNTRY_TO_CUR 映射；注入 clientId/currency/country/defaultAmount）
- `src/views/paypal/jssdk-v6/plm-html.ejs`（3 placements + 8 行 Style Gallery；11× `<paypal-message auto-bootstrap>`；country select + amount input）
- `src/public/js/paypal/jssdk-v6/plm-html.js`（IIFE；`syncAmount()` → `setAttribute('amount', val)`；country change → URL reload；`getPPInstance()` → `createPayPalMessages()` on window.load）

**修改文件（2 个）：**
- `src/app.js`（+1 行 v6 plm-html 路由挂载，位于 googlepay-ecs 之后 buttons 之前）
- `docs/todos.md`（Task 23 → ✅）

**技术说明：**
- `auto-bootstrap` 模式：SDK 自动 observe `amount` / `currency-code` 等属性变化，无需调用 `fetchContent()`，与 v5 plm-div 的 `data-pp-amount` + MutationObserver 效果相同
- 脚本加载：`init.js` → `plm-html.js` → `core` defer（三段式，无需单独 `paypal-messages` script；components `['paypal-messages']` 让 core 按需加载）
- 11 个 `<paypal-message>` 元素已验证：全部有 `auto-bootstrap`、`amount="100.00"`、`currency-code="USD"`，logo-type/logo-position/text-color 均符合设计
- **`createPayPalMessages({ currencyCode, buyerCountry })` 必须传参**：调用时传 `{ currencyCode: 'USD', buyerCountry: 'US' }`（从 `window.DEMO.currency` / `window.DEMO.country` 读取），否则 messages API 返回 422。不同国家传对应值（GB → `{ currencyCode: 'GBP', buyerCountry: 'GB' }`）。已验证 US 正常渲染 "Pay in 4 interest-free payments of $25.00"。

**待用户操作：**
- Supabase SQL Editor 执行：
  ```sql
  SELECT MAX(sort_order) FROM demohub.products WHERE provider = 'paypal' AND sdk_version = 'jssdk-v6';
  -- 用返回值 + 1 作为 sort_order
  INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
  VALUES ('paypal', 'jssdk-v6', 'plm-html', 'PLM — HTML', 'Pay Later messaging via <paypal-message> auto-bootstrap HTML attributes', true, <max+1>);
  ```
- 重启 demo-hub，验证首页 jssdk-v6 组出现 "PLM — HTML" 卡片

**状态：** Task 23 ✅ 代码完成，待 Supabase INSERT。

---

## 2026-06-04 — JSSDK v6 PLM HTML 设计 + 计划（Task 23）

**背景：** 为 `/paypal/jssdk-v6/plm-html` 完成需求分析、设计文档、实现计划，待切 Sonnet 执行代码。

**关键设计决策：**

- **纯 HTML 配置模式（`auto-bootstrap`）**：所有 `<paypal-message>` 元素带 `auto-bootstrap` 属性，SDK 的 PayPalMessages 数据层自动 observe 属性变化重新拉取内容，无需调用 `fetchContent()`。
- **无工厂函数**：plm-html 无订单 API，不能用 `_factory.js`（`buildBody` 强制要求），使用 GET-only 自定义路由。
- **Hybrid SDK 加载**：`window.DEMO.components = ['paypal-messages']`，由 `init.js` 的 `createInstance` 动态加载 messages 组件，不单独加载 `paypal-messages` script，与项目现有 v6 模式一致。
- **页面两区**：Placement 区（Product/Cart/Checkout，每个对应 WORDMARK+LEFT / WORDMARK+RIGHT / TEXT+INLINE）+ Style Gallery（8 行，覆盖 MONOGRAM/WORDMARK/TEXT × BLACK/MONOCHROME/WHITE，WHITE 行用深色背景 `#1a1a2e`）。
- **v6 无 flex/banner**：v5 plm-div 的 Home 8x1 / Category 20x1 在 v6 不存在，已去掉，Placement 区只有 3 个。
- **国家选择器**：保留 8 国（US/AU/DE/ES/FR/IT/GB/CA），映射到 `currency-code` 属性；切换时刷页传 `?country=XX&currency=YYY`，无 `buyercountry` override（v6 不支持）。

**新建文档（2 个）：**
- `docs/design/paypal/2026-06-04-design-fe-plm-html-v6.md`（设计文档）
- `docs/superpowers/plans/2026-06-04-plm-html-v6.md`（实现计划，4 Tasks）

**修改文档（2 个）：**
- `docs/todos.md`（Task 23 标注设计+计划已完成）
- `docs/progress.md`（本条）

---

## 2026-06-03 — JSSDK v6 Google Pay ECM（Task 16）

**背景：** 基于 2026-06-02 的 req/design-fe/design-be/plan 四份文档，重写 PayPal JSSDK v6 Google Pay ECM demo，路由 `/paypal/jssdk-v6/googlepay-ecm`。UI 与 v5 googlepay-ecm 一致（货币/金额/3DS 选择器 + 商户预填 Shipping+Phone 展示 + 官方 Google Pay 按钮 + 客制按钮）；后端 create-order body 与 v5 逐字一致，前端改为 v6 Google Pay API 流程。

**关键技术决策（付款流程模式）：**

- **最终采用 Promise 模式（v5-style），实测确认可用。** 实现时先按当时 CLAUDE.md 规则 V6-GOOGLEPAY-4（"ECM 必须 Callback 模式，否则 OR_BIBED_06"）写了 Callback 模式，验证可用、无 OR_BIBED_06；随后按用户要求改回 Promise 模式（不传 `paymentDataCallbacks`、`loadPaymentData` 请求不含 `callbackIntents`），**同样验证可用、无 OR_BIBED_06**。
- **结论：Callback 与 Promise 两种模式在 v6 ECM 下均可用。** 先前规则里"Promise 模式必触发 OR_BIBED_06"系上一版（已废弃）实现里另一 bug 的误判，已在 CLAUDE.md V6-GOOGLEPAY-4 更正。Promise 模式与设计文档一致、对齐 v5，且 3DS 弹窗在 sheet 关闭后才弹不被遮挡，故作为最终方案。
- **v6 配置链（同步）：** `findEligibleMethods({currencyCode}).isEligible('googlepay')` → `eligibility.getDetails('googlepay')` → `instance.createGooglePayOneTimePaymentSession()` → `session.formatConfigForPaymentRequest(details.config)`。
- **三层资格检查：** Google Pay SDK 浏览器可用性（`window.google.payments.api.PaymentsClient`）+ 账号资格（`isEligible('googlepay')`）+ 设备/账号（`isReadyToPay`）。
- **3DS（SCA_ALWAYS）= 已知限制，不支持（实测结论）：** v6 `googlePaySession.initiatePayerAction()` 实测为**无参 + void no-op**（非 v5 的 Promise）、session **无 `resume()`**。Promise 模式下 confirmOrder 拿到 `PAYER_ACTION_REQUIRED` 后 `initiatePayerAction()` 不弹挑战、GET order 无 auth 结果 → 显示 3DS 错误。改 callback 模式后 confirmOrder 的 `ApproveGooglePayPayment` 又遇 `ERR_CONNECTION_RESET`（CN→sandbox.paypal.com 网络重置）。**用户拍板：callback 模式也解决不了，ship Promise 模式**，3DS 列为已知限制。免挑战（SCA_WHEN_REQUIRED）正常 capture。`handlePayerAction` 保留为防御兜底。详见 CLAUDE.md V6-GOOGLEPAY-7。
- **全程 inspect()** 探查 instance/eligibility/details/googlePaySession/googlePayConfig/paymentData/confirmOrder result/order details/capture（ACDC 风格）。

**新建文件（3 个）：**
- `src/routes/paypal/jssdk-v6/googlepay-ecm.js`（自定义路由；CN 账号；GET 注入 clientId/supportedCurrencies/sandboxShipping/sandboxPhone，无 sdkUrl/extraScripts；create-order body 与 v5 逐字一致，返回 `{ orderId }`；GET order/:orderId；capture 读 `req.body.orderId`）
- `src/views/paypal/jssdk-v6/googlepay-ecm.ejs`（badge "PayPal · JSSDK v6 · Google Pay"；`supportedCurrencies.forEach`；保留 3DS/SCA 选择器 + Shipping&Phone 预填块；window.DEMO 含 clientId/components/urls/shipping；四段式脚本 init→产品 JS→pay.js→v6 core defer）
- `src/public/js/paypal/jssdk-v6/googlepay-ecm.js`（v6 Google Pay 完整流程，Promise 模式；inspect 探查；货币/金额 helpers）

**修改文件（4 个 md，含 symlink 计 1 处源文件）：**
- `src/routes/paypal/jssdk-v6/CLAUDE.md`（V6-GOOGLEPAY-4 Callback→Promise 更正；V6-GOOGLEPAY-9 handler 签名更新；V6-GOOGLEPAY-7 probe 现状备注）
- `docs/todos.md`（Task 16 → ✅）
- `docs/test-cases.md`（新增 Google Pay ECM v6 测试矩阵）
- `docs/progress.md`（本条）

> `src/app.js` 已含 googlepay-ecm 挂载行（无需改动）。

**待用户操作：**
- Supabase SQL Editor 执行 INSERT：
  ```sql
  INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
  VALUES ('paypal', 'jssdk-v6', 'googlepay-ecm', 'Google Pay ECM', 'Google Pay via PayPal v6 — Express Checkout Mark', true, <v6 组内最大 sort_order + 1>);
  ```
- 重启 demo-hub，Chrome + 沙盒 Google Pay 钱包卡验证
- 测试 3DS（SCA_ALWAYS）后把 probe 结论（Branch A/B）回填到 CLAUDE.md V6-GOOGLEPAY-7

**状态：** Task 16 ✅ 代码完成（Promise 模式），免挑战付款已实测通过；3DS（SCA_ALWAYS）实测确认为已知限制（不支持）。待 Supabase INSERT。

---

## 2026-06-02 — JSSDK v6 Apple Pay ECS（Task 15）

**背景：** 基于需求/设计/计划文档（2026-06-02-*-jssdk-v6-applepay-ecs.md），实现 PayPal JSSDK v6 Apple Pay ECS demo，路由 `/paypal/jssdk-v6/applepay-ecs`。UI 与 v5 applepay-ecs 一致（"Buyer selects in sheet" 提示块 + 官方 `<apple-pay-button>` + 客制化按钮）；实现策略 = v6 applepay-ecm 骨架 + v5 applepay-ecs ECS 流程移植。

**新增文件：**
- `src/routes/paypal/jssdk-v6/applepay-ecs.js`
- `src/views/paypal/jssdk-v6/applepay-ecs.ejs`
- `src/public/js/paypal/jssdk-v6/applepay-ecs.js`

**修改文件：**
- `src/app.js`（一行挂载）
- `src/routes/paypal/jssdk-v6/CLAUDE.md`（applepay-ecs ✅，ECS 规则）

**ECS 对比 ECM 的增量：**
- paymentRequest 追加 `requiredShippingContactFields`（4 项）+ `shippingType: 'shipping'` + `shippingMethods` 数组（Standard $5 / Express $10）+ `lineItems` + `calcTotal()`
- 新增事件：`onshippingcontactselected`（仅重确认 total，不按地址重算）+ `onshippingmethodselected`（按 identifier 更新 chosenShipping，不匹配 fallback Standard）
- `onpaymentauthorized` createOrder 额外携带 `shippingContact + billingContact + shippingAmount`
- `normalizeContact()` 剥离 phoneNumber E.164 前导 `+`
- 后端 create-order body：breakdown 含 item_total + shipping；payment_source.apple_pay 含 name/email_address/phone_number（national_number only）；return/cancel_url 指 v6 路径
- 返回 `{ orderId: order.id }`（v6 小写 d）；capture 读 `{ orderId }`

---

## 2026-06-02 — JSSDK v6 Apple Pay ECM（Task 14）

**背景：** 基于需求/设计/计划四份文档（2026-06-02-*-jssdk-v6-applepay-ecm.md），实现 PayPal JSSDK v6 Apple Pay ECM demo，路由 `/paypal/jssdk-v6/applepay-ecm`。UI 与 v5 applepay-ecm 一致（官方 `<apple-pay-button>` + 客制化按钮），后端 create-order body 与 v5 逐字一致，前端改为 v6 Apple Pay API 流程。

**关键技术决策（含运行时发现）：**

- **`getDetails('applepay')` 在 eligibility 上调用，非 instance**：初始实现错误地调用 `instance.getDetails()`，运行时报 `TypeError: instance.getDetails is not a function`。实际 API 为 `eligibility.getDetails('applepay')`（`findEligibleMethods()` 的返回值），且是同步调用（无需 `.then()`）。
- **`createApplePayOneTimePaymentSession()` 同步返回**：与 `createPayPalOneTimePaymentSession()` 一致，同步返回 session 对象，持有 `validateMerchant()`、`confirmOrder()`、`formatConfigForPaymentRequest()` 三个方法。
- **`formatConfigForPaymentRequest` 用 `Object.assign` 展开**：该方法返回含 `merchantCapabilities`/`supportedNetworks` 的对象，需用 `Object.assign({}, formattedConfig, { countryCode, currencyCode, ... })` 展开后追加自定义字段（参考 GitHub 官方示例代码）。
- **confirmOrder 防御式校验**：`confirmResult.approveApplePayPayment.status` 存在时校验 APPROVED，不存在时直接靠 capture COMPLETED 判定（v6 文档未定义返回值，防御式处理）。
- **四段式脚本加载**：`init.js` → `applepay-ecm.js` → Apple CDN（`applepay.cdn-apple.com`）→ v6 core（defer）。Apple CDN 需在 v6 core 之前确保 `window.ApplePaySession` 可用。
- **双层资格检查**：浏览器检查（`ApplePaySession` 存在 / `supportsVersion(4)` / `canMakePayments()`）+ SDK 账号检查（`eligibility.isEligible('applepay')`），两种失败文案区分。

**新建文件（3 个）：**
- `src/routes/paypal/jssdk-v6/applepay-ecm.js`（自定义路由；GET 传 clientId/supportedCurrencies/sandboxShipping；create-order body 与 v5 逐字一致，返回 `{ orderId }` 小写 d；capture 读 `req.body.orderId`）
- `src/views/paypal/jssdk-v6/applepay-ecm.ejs`（badge "PayPal · JSSDK v6 · Apple Pay"；`supportedCurrencies.forEach`；window.DEMO 含 clientId/components/urls；四段式脚本）
- `src/public/js/paypal/jssdk-v6/applepay-ecm.js`（v6 Apple Pay 完整流程；`inspect()` 探查所有关键对象；货币/金额 helpers 独立 IIFE）

**修改文件（2 个）：**
- `src/app.js`（+1 行 v6 applepay-ecm 路由挂载，位于 acdc 之后）
- `src/routes/paypal/jssdk-v6/CLAUDE.md`（components 表 applepay-ecm → `['applepay-payments']` ✅；新增 V6-APPLEPAY-1 至 V6-APPLEPAY-8 八条专属规则，含 API 发现结论）

**待用户操作：**
- Supabase SQL Editor 执行 INSERT：
  ```sql
  INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
  VALUES ('paypal', 'jssdk-v6', 'applepay-ecm', 'Apple Pay ECM', 'Apple Pay one-time payment — merchant pre-fills shipping', true, 11);
  ```
- 重启 demo-hub，Safari 访问 `/paypal/jssdk-v6/applepay-ecm` 验证页面加载与按钮渲染
- 按 `docs/test-cases.md` Apple Pay v6 测试矩阵逐项验收

**状态：** Task 14 ✅ 代码完成，待 Supabase INSERT + Safari E2E 验证。

---

## 2026-06-02 — JSSDK v6 ACDC（Task 13）

**背景：** 基于需求/设计/计划四份文档（2026-06-02-*-jssdk-v6-acdc.md），实现 PayPal JSSDK v6 Advanced Credit/Debit Card demo，路由 `/paypal/jssdk-v6/acdc`。UI 与 v5 ACDC 一致，3DS 决策逻辑与 v5 一致，API 层不变（仍 `/v2/checkout/orders`），前端改为 v6 CardFields 命令式流程。

**关键技术决策：**

- **`createCardFieldsOneTimePaymentSession()` 同步返回**：与 `createPayPalGuestOneTimePaymentSession`（BCDC，异步）不同，ACDC 同步返回；不能 `.then()` 调用。
- **submit 是命令式**：click 时先 `await createOrder()` 拿 orderId（字符串），再 `await session.submit(orderId, { billingAddress })`，不套用 V6-2（那是 button session.start 专属的 Promise 传递规则）。
- **字段挂载用 `appendChild`**：`createCardFieldsComponent({ type })` 返回 `HTMLElement`，直接 `appendChild` 到宿主容器（非 v5 的 `.render()`）。
- **防御式资格判定**：`advanced_cards` key 可能不在 eligibility 响应里，缺失时仍渲染（官方指引 "integrate defensively"）。
- **STYLE 用 camelCase**：v6 style 对象要求 `fontFamily`/`fontSize` 而非 kebab-case；`height`/`padding`/`color` 等也用 camelCase。
- **billingAddress 字段名**：`session.submit()` 的 `billingAddress` 字段按文档为 `streetAddress`/`city`/`state`/`postalCode`/`countryCode`（非 v5 的 `addressLine1`/`adminArea2`/`adminArea1`）。
- **容器高度控制**：v6 SDK STYLE 的 `height` 只影响 iframe 内部 input，外层 iframe 高度需在宿主容器上加 `height:42px; overflow:hidden;` 才能截断。

**调试探查（design-fe §8）：**
- 加入 `inspect()` 工具函数（own keys + proto methods + DOM check），对 `paypal` / `instance` / `eligibility` / `session` / 三个 field 组件 / `submit result` 逐一打印。
- session 和 field 对象同时保留 `console.log(obj)` 直接引用 + `inspect()` 深度探查，双通道覆盖。
- `decide3DSAndCapture` 进入 GET order 分支时，用 `console.group` 打印 `authentication_result` 完整对象及所有子字段（`liability_shift`、`enrollment_status`、`authentication_status`、`cavv`、`cavv_algorithm`、`eci_indicator`、`xid`）。

**新建文件（4 个）：**
- `src/routes/paypal/jssdk-v6/acdc.js`（自定义路由：GET render + POST create-order + GET order/:orderId + POST capture-order；CN 账号；返回 `{ orderId }` 小写 d）
- `src/views/paypal/jssdk-v6/acdc.ejs`（移植 v5 结构；`supportedCurrencies.forEach`；`window.DEMO` 含 clientId/components/billing；三段式脚本；宿主容器 `height:42px`）
- `src/public/js/paypal/jssdk-v6/acdc.js`（v6 CardFields 命令式；3DS 决策同 v5；inspect() 探查；mapBilling 字段名修正）

**修改文件（3 个）：**
- `src/app.js`（+1 行 v6 acdc 路由挂载）
- `src/routes/paypal/jssdk-v6/CLAUDE.md`（components 表 acdc → `['card-fields']` ✅；新增 V6-ACDC-1 到 V6-ACDC-6 六条专属规则）
- `apps/demo-hub/docs/todos.md`（Task 13 → ✅）

**待用户操作：**
- Supabase SQL Editor 执行 INSERT（`demohub.products` 插入 acdc 行，`sort_order` 取 v6 组内最大 +1）
- 重启 demo-hub，访问 `/paypal/jssdk-v6/acdc` 验证页面加载与卡字段渲染
- 按 `docs/test-cases.md` ACDC v6 测试矩阵逐项验收

**状态：** Task 13 ✅ 代码完成，待 Supabase INSERT + E2E 验证。

---

## 2026-06-01 — JSSDK v6 Standalone Buttons（Task 12）

**背景：** 在同一页面渲染四个按钮（PayPal / PayLater / BCDC / Venmo），CN 账号用于前三者，US 账号用于 Venmo。v6 SDK `createInstance` 多次调用同一 `paypal` 全局且加载同一 SDK 脚本，无法通过 `data-namespace` 方案隔离（v6 Web Component 注册是全局单例，两次加载触发 `NotSupportedError: already been used with this registry`）。最终方案：单 SDK 加载，CN 用 `clientId`（via `getPPInstance()`），US 用 `clientToken`（从后端 `GET /api/buttons/us-client-token` 获取，调用 `/v1/oauth2/token` 带 `response_type=client_token&domains[]=...`）。

**关键技术决策：**
- **双实例不能并发** `createInstance`：必须 CN await 后再建 US（否则 Venmo `isEligible` 返回 false，原因可能是 SDK 内部 auth 上下文竞态）
- **`clientToken` vs `clientId`**：第二次 `createInstance` 用 `clientToken` 才能携带独立的 US 账号凭证，`clientId` 在第二次调用时 Venmo 不 eligible
- **货币固定 USD**：Venmo 只支持 USD，页面 currency selector disabled

**新增函数：`getUSClientToken()`**（`config/paypal.js`）
- 调 `/v1/oauth2/token`，body: `grant_type=client_credentials&response_type=client_token&domains[]=PAYPAL_US_MERCHANT_DOMAINS`
- 返回 `data.access_token`（PayPal 把 client_token 放在 access_token 字段）

**改动文件（共 5 个）：**
- `src/routes/paypal/jssdk-v6/buttons.js`（新建：4 个 API 端点 + GET us-client-token）
- `src/views/paypal/jssdk-v6/buttons.ejs`（新建：4 btn-slot，USD only，usClientToken URL）
- `src/public/js/paypal/jssdk-v6/buttons.js`（新建：sequential createInstance，clientToken for US）
- `src/config/paypal.js`（修改：新增 `getUSClientToken()`）
- `src/app.js`（修改：挂载 buttons 路由）

**状态：** Task 12 ✅ 完成。

---

## 2026-06-01 — Collapsible Sections（UI 改进）

**背景：** List 页面 provider / SDK 分组内容太长，需要可折叠。Demo 详情页侧边栏同样需要两级折叠。

**实现方案：** 共享 `collapse.js`（vanilla JS IIFE），读 `data-collapse-provider` / `data-collapse-sdk` 属性定位触发元素，`aria-controls` 关联 `.collapsible-body` 容器，CSS `max-height` + `opacity` 过渡实现动画，localStorage 持久化展开/折叠状态。

**无障碍（ui-ux-pro-max 审查）：** `role="button"` + `tabindex="0"` + `aria-expanded` + `aria-controls` + `keydown Enter/Space` + `:focus-visible` 焦点环 + `@media (prefers-reduced-motion: reduce)`。

**Coming-soon provider 处理：** CSS 触发样式改为属性选择器 `[data-collapse-provider]`，无此属性的 Stripe/Adyen header 保持 `cursor: auto`，不进入折叠逻辑。

**改动文件（共 5 个）：**
- `src/public/js/collapse.js`（新建：toggle + localStorage + ARIA + keyboard）
- `src/public/css/layout.css`（修改：`.collapsible-body` transition + focus-visible + reduced-motion）
- `src/views/index.ejs`（修改：provider/SDK wrapper + icons + ARIA attrs + script include）
- `src/views/partials/header.ejs`（修改：sidebar provider/SDK wrapper）
- `src/views/partials/footer.ejs`（修改：collapse.js script include）

**状态：** ✅ 完成。经浏览器验证：折叠/展开、localStorage 持久化、键盘导航、焦点环、mobile tabs 不受影响均正常。

---

## 2026-06-01 — JSSDK v6 BCDC ECM / ECS（Task 10）

**背景：** 基于 PayPal JSSDK v6 BCDC 文档，新增 bcdc-ecm 和 bcdc-ecs 两个 demo。BCDC（Basic Card & Debit Card）使用 `createPayPalGuestOneTimePaymentSession`（异步）和 `paypal-basic-card-button` web component，与 PayPal ECM/ECS 的 `createPayPalOneTimePaymentSession`（同步）存在关键差异。

**完成内容：**

### 路由文件（工厂路由，CN 账号）

- **`src/routes/paypal/jssdk-v6/bcdc-ecm.js`**：`createStandardRoute`，buildBody 与 paypal-ecm 完全相同（含 `SANDBOX_BUYER`、`EXPERIENCE_CONTEXT`、`SANDBOX_SHIPPING`）
- **`src/routes/paypal/jssdk-v6/bcdc-ecs.js`**：`createStandardRoute`，buildBody 与 paypal-ecs 完全相同（`shipping_preference: 'GET_FROM_FILE'`，无 shipping 字段）

### EJS 视图

- **`src/views/paypal/jssdk-v6/bcdc-ecm.ejs`** / **`bcdc-ecs.ejs`**：
  - `window.DEMO.components: ['paypal-guest-payments']`
  - 有货币选择器
  - 无 presentation mode 下拉（BCDC 固定 `auto`）
  - 无 custom trigger button（BCDC 仅官方按钮）

### 前端 JS

- **`src/public/js/paypal/jssdk-v6/bcdc-ecm.js`** / **`bcdc-ecs.js`**：各自独立文件
  - `createPayPalGuestOneTimePaymentSession`（**async**，需 await；与 PayPal session 的同步调用不同）
  - `findEligibleMethods({ currencyCode: getCurrency() })`（显式传 currencyCode）
  - `isEligible('basic_cards')`（下划线 + 复数）
  - `paypal-basic-card-container` + `paypal-basic-card-button` 动态创建
  - `session.start({ presentationMode: 'auto' }, orderPromise)`（固定 auto，无 fallback 循环）
  - 无 `session.hasReturned()` / `session.resume()`（guest session 不支持）
  - 额外回调：`onComplete`（完成通知）、`onWarn`（表单错误，可恢复）

### Bug 修复（运行时）

- 移除 `session.hasReturned()` 调用：guest session 无此方法，调用即 `TypeError`

### 样式更新

- `src/public/css/sandbox.css`：将 `paypal-basic-card-button` 和 `paypal-basic-card-container` 加入 web component block（`display: block; width: 100%`）

### 规则文档

- `src/routes/paypal/jssdk-v6/CLAUDE.md`：新增 V6-BCDC-1 至 V6-BCDC-6 六条 BCDC 专属规则

### 更新 app.js

- 挂载 `bcdc-ecm` + `bcdc-ecs` 路由

**改动文件（共 9 个）：**
- `src/routes/paypal/jssdk-v6/bcdc-ecm.js`（新建）
- `src/routes/paypal/jssdk-v6/bcdc-ecs.js`（新建）
- `src/views/paypal/jssdk-v6/bcdc-ecm.ejs`（新建）
- `src/views/paypal/jssdk-v6/bcdc-ecs.ejs`（新建）
- `src/public/js/paypal/jssdk-v6/bcdc-ecm.js`（新建）
- `src/public/js/paypal/jssdk-v6/bcdc-ecs.js`（新建）
- `src/app.js`（修改 — 挂载两个新路由）
- `src/public/css/sandbox.css`（修改 — bcdc web component 样式）
- `src/routes/paypal/jssdk-v6/CLAUDE.md`（修改 — 新增 BCDC 专属规则）

**状态：** Task 10 ✅ 完成。Supabase 需插入两条产品记录后重启 demo-hub 生效。

---

## 2026-06-01 — JSSDK v6 Venmo ECM / ECS（Task 9）

**背景：** 基于 PayPal JSSDK v6 文档，新增 Venmo ECM 和 ECS 两个 demo。Venmo 仅支持 US 买家 + USD，使用 US 沙盒账号凭证，前端 SDK 方法与 PayPal ECM/ECS 存在显著差异。

**完成内容：**

### 路由文件（各自独立，均使用 US 账号）

- **`src/routes/paypal/jssdk-v6/venmo-ecm.js`**：自定义路由（非工厂）
  - GET 注入 `clientId: process.env.PAYPAL_US_CLIENT_ID`
  - create-order：`getUSToken()`；`payment_source.venmo.experience_context.shipping_preference: 'SET_PROVIDED_ADDRESS'`；`shipping: VENMO_SHIPPING`；货币硬编码 USD
  - capture-order：`getUSToken()`

- **`src/routes/paypal/jssdk-v6/venmo-ecs.js`**：自定义路由
  - 与 ECM 相同，差异：`shipping_preference: 'GET_FROM_FILE'`；无 `shipping` 字段

### EJS 视图

- **`src/views/paypal/jssdk-v6/venmo-ecm.ejs`** / **`venmo-ecs.ejs`**：
  - `window.DEMO.components: ['venmo-payments']`
  - 无货币选择器（disabled select 显示 USD only）
  - 无 presentation mode 选择器（Venmo 仅支持 `auto`）
  - 保留 custom trigger wrap（与 paypal-ecm/ecs 一致）

### 前端 JS

- **`src/public/js/paypal/jssdk-v6/venmo-ecm.js`** / **`venmo-ecs.js`**：各自独立
  - `createVenmoOneTimePaymentSession`（非 `createPayPalOneTimePaymentSession`）
  - `findEligibleMethods({ currencyCode: 'USD' })`（显式传 currencyCode）
  - `isEligible('venmo')`
  - `document.createElement('venmo-button')` + `type="pay"`
  - `session.start({ presentationMode: 'auto' }, orderPromise)`（仅 auto，无 fallback 循环）
  - 无 `session.hasReturned()` / `session.resume()`（Venmo session 不支持）

### Bug 修复（运行时）

- 移除 `session.hasReturned()` 调用：Venmo session 无此方法，调用即 `TypeError`

### 更新 app.js

- 挂载 `venmo-ecm` + `venmo-ecs` 路由

**改动文件（共 7 个）：**
- `src/routes/paypal/jssdk-v6/venmo-ecm.js`（新建）
- `src/routes/paypal/jssdk-v6/venmo-ecs.js`（新建）
- `src/views/paypal/jssdk-v6/venmo-ecm.ejs`（新建）
- `src/views/paypal/jssdk-v6/venmo-ecs.ejs`（新建）
- `src/public/js/paypal/jssdk-v6/venmo-ecm.js`（新建）
- `src/public/js/paypal/jssdk-v6/venmo-ecs.js`（新建）
- `src/app.js`（修改 — 挂载两个新路由）

**状态：** Task 9 ✅ 完成。Supabase 需插入两条产品记录后重启 demo-hub 生效。

---

## 2026-05-30 — PayPal JSSDK v6 基础实施（Tasks 1–10 + Task 22）

**背景：** 在已完成的 jssdk-v5 基础上，新增 `/paypal/jssdk-v6/` 路由前缀，首先实现 PayPal ECM / ECS 两个核心 demo，验证 v6 SDK 架构可行性。

**完成内容：**

### 设计与规划
- 完成 JSSDK v6 设计文档：`docs/superpowers/specs/2026-05-30-jssdk-v6-design.md`
- 完成 JSSDK v6 实现计划：`docs/superpowers/plans/2026-05-30-jssdk-v6.md`（20 个产品，Tasks 1–24）
- Supabase SQL 执行：插入 20 条 v6 产品记录（`demohub.products` 表），app 启动确认加载 36 个产品（16 v5 + 20 v6）

### 基础设施
- **`src/routes/paypal/jssdk-v6/_factory.js`**：v6 路由工厂
  - `createStandardRoute({ productKey, view, buildBody })`
  - `buildBody` 为必填参数（运行时 guard），签名：`function(amount, currency) → body`
  - 与 v5 工厂关键差异：注入 `clientId`（非 `sdkUrl`）；create-order 返回 `{ orderId: order.id }`；capture-order 读 `req.body.orderId`
  - JSDoc 提醒：零小数位货币（JPY 等）在 `buildBody` 内需 `Math.round()`
- **`src/public/js/paypal/jssdk-v6/init.js`**：browser-side 单例
  - `window.getPPInstance()` → `paypal.createInstance({ clientId, components })` 的 Promise 缓存
  - sessionStorage 记录 `pp_v6_clientId`（跨页面 SDK 缓存加速）

### PayPal ECM / ECS 路由 + 视图 + JS
- **`src/routes/paypal/jssdk-v6/paypal-ecm.js`**：buildBody 含 `shipping: SANDBOX_SHIPPING`、`shipping_preference: 'SET_PROVIDED_ADDRESS'`
- **`src/routes/paypal/jssdk-v6/paypal-ecs.js`**：无 shipping 字段、`shipping_preference: 'GET_FROM_FILE'`
- **`src/views/paypal/jssdk-v6/paypal-ecm.ejs`** / **`paypal-ecs.ejs`**：
  - `window.DEMO = { clientId, components: ['paypal-payments'], urls: { createOrder, captureOrder } }`
  - Script 加载顺序：`init.js` → `paypal.js` → `<script defer src="...web-sdk/v6/core">`（defer 保证 window.load 触发时 SDK 已就绪）
  - 无 `sdkUrl` 传给 header（header.ejs 条件跳过 SDK 注入）
- **`src/public/js/paypal/jssdk-v6/paypal.js`**（paypal-ecm + paypal-ecs 共用）：
  - 关键 V6-3 规则：`findEligibleMethods()` 嵌套在接收 `instance` 的 `.then()` 内部，保证 `instance` 在后续回调中可用
  - `session.start({ presentationMode: 'auto' }, orderPromise)` 传 Promise 引用（非 await 结果），防止弹窗被浏览器拦截
  - `onApprove` 读 `data.orderId`（小写 d）；capture 成功判断：`captures[0].status === 'COMPLETED'`
  - `validateAmount()` 含正则校验 `^\d+(\.\d{1,2})?$` + `isNaN` 检查
  - `onCancel` 使用 `'info'` type（非 error）

### 规则文档
- **`src/routes/paypal/jssdk-v6/CLAUDE.md`**：v6 专属 7 条规则（V6-1 到 V6-7）
- Symlinks：`src/views/paypal/jssdk-v6/CLAUDE.md` → 同文件；`src/public/js/paypal/jssdk-v6/CLAUDE.md` → 同文件

**修复的关键 Bug（Code Review 发现）：**
1. `instance` 作用域错误：Promise chain 从 flat `.then()` 改为嵌套 `.then()`（V6-3 规则来源）
2. 死代码：移除 EJS 中的 `#amount-error` div（`paypal.js` 从不写入该元素）
3. 弱校验：`validateAmount()` 补充 `isNaN` 和正则校验
4. 缺少服务端错误 guard：`onApprove` 内补充 `if (order.error)` 检查
5. `window.DEMO.urls` 不安全访问：改为 `(window.DEMO || {}).urls`
6. `_factory.js` 缺少 `buildBody` runtime guard：补充 `typeof` 检查

**状态：**
- Tasks 1–10、22：✅ 完成（subagent 实施 + spec + 代码质量双重审查）
- Task 4（Supabase）：✅ 用户已执行 SQL，36 产品加载确认
- Task 11（E2E 测试）：⏳ 用户人手测试中
- Tasks 12–21、23–24：⏸ 等待各产品 v6 markdown 文档

**下一步：**
- 等 Task 11 测试结果（pass → 继续后续产品；fail → 针对性修复）
- 用户提供 paylater/venmo/bcdc/acdc/applepay/googlepay/vault/plm 的 v6 markdown 后，继续 Tasks 8–21

---

## 2026-05-31 — JSSDK v6 四个 demo 新增 Custom Trigger Button

**背景：** JSSDK v6 使用真实 HTML 元素（Web Component）而非 iframe，因此任何普通 DOM 元素都可通过 `.addEventListener('click', sameHandler)` 触发相同支付流程。在 paypal-ecm / paypal-ecs / paylater-ecm / paylater-ecs 四个 demo 中，在官方按钮下方加入一个视觉美观的自定义按钮，用于演示这一能力。

**完成内容：**

- **`src/public/css/sandbox.css`**：新增 custom trigger button 样式（`.custom-trigger-wrap`、`.custom-trigger-sep`、`.custom-trigger-sep-label`、`.custom-trigger-btn`）
  - 虚线边框（dashed）+ monospace 字体，与沙盒 dev 风格一致
  - 完整交互状态：hover / active（scale 0.99）/ focus-visible（accent outline）
  - 初始 `display:none`，JS 在 SDK 就绪后显示

- **4 个 EJS 视图**：在 `#paypal-button-container` 和 `#result` 之间插入 `#custom-trigger-wrap`
  - paypal-ecm / paypal-ecs：按钮文字 "Trigger Payment Flow"
  - paylater-ecm / paylater-ecs：按钮文字 "Trigger Pay Later Flow"
  - 内联 SVG 播放三角图标（无 emoji）

- **4 个前端 JS 文件**：将原匿名 click handler 抽取为命名 `handleClick` async function
  - 保持 V6-2 规则不变：`orderPromise` 在 handler 内同步创建（不 await），然后传给 `session.start()`，确保弹窗在 transient activation 窗口内触发
  - SDK 官方按钮和 custom button 共享同一 `handleClick` 引用
  - SDK 就绪后 `wrap.style.display = 'block'` 显示 custom button 区域

**改动文件：**
- `src/public/css/sandbox.css`
- `src/views/paypal/jssdk-v6/paypal-ecm.ejs`
- `src/views/paypal/jssdk-v6/paypal-ecs.ejs`
- `src/views/paypal/jssdk-v6/paylater-ecm.ejs`
- `src/views/paypal/jssdk-v6/paylater-ecs.ejs`
- `src/public/js/paypal/jssdk-v6/paypal-ecm.js`
- `src/public/js/paypal/jssdk-v6/paypal-ecs.js`
- `src/public/js/paypal/jssdk-v6/paylater-ecm.js`
- `src/public/js/paypal/jssdk-v6/paylater-ecs.js`

---

## 2026-05-31 — JSSDK v6 PayLater ECM/ECS 国家→币种联动

**背景：** paylater-ecm 和 paylater-ecs demo 中，切换国家选择器时，SDK 的 `findEligibleMethods()` 和 create-order 请求的 currency 参数需要随之变化（而非硬编码 USD）。工厂路由的 GET handler 已支持透传 `?currency=` 参数，只需在前端 JS 完成映射并在 URL reload 时带上 currency。

**完成内容：**

- **`paylater-ecm.js`**（3 处修改）：
  1. `findEligibleMethods({ currencyCode: 'USD' })` → `findEligibleMethods({ currencyCode: getCurrency() })`
  2. `createOrder` body `currency: 'USD'` → `currency: getCurrency()`
  3. 国家切换 reload URL 新增 `url.searchParams.set('currency', COUNTRY_TO_CURRENCY[this.value] || 'USD')`

- **`paylater-ecs.js`**（4 处修改）：
  1. 新增 `COUNTRY_TO_CURRENCY` 映射表 + `getCurrency()` helper（与 ECM 相同）
  2. 同上 1–3 三处修改

**映射规则：** `US→USD | AU→AUD | IT/ES/FR→EUR | GB→GBP | CA→CAD`（其余 fallback USD）

**改动文件：**
- `src/public/js/paypal/jssdk-v6/paylater-ecm.js`
- `src/public/js/paypal/jssdk-v6/paylater-ecs.js`

---

## 2026-05-31 — JSSDK v6 paypal-ecm/ecs Bug 修复 + 代码重构

**修复内容：**

1. **`createPayPalOneTimePaymentSession()` 同步返回（V6-8 新规则）**
   - 原错误：`.then(function(session) {...})` → `TypeError: ...().then is not a function`
   - 修复：改为 `var session = instance.createPayPalOneTimePaymentSession({...})`，直接同步使用
   - 更新 `CLAUDE.md` 新增规则 V6-8；更新 design spec section 7 代码示例

2. **`paypal.js` 拆分为 `paypal-ecm.js` + `paypal-ecs.js`**
   - 原因：每产品独立文件，便于后续差异化实现
   - `paypal-ecm.ejs` → 引用 `/js/paypal/jssdk-v6/paypal-ecm.js`
   - `paypal-ecs.ejs` → 引用 `/js/paypal/jssdk-v6/paypal-ecs.js`
   - `paypal.js` 已删除

3. **buildBody 完全对齐 v5 spb-ecm / spb-ecs**
   - **paypal-ecm**：补充 `SANDBOX_BUYER`、`reference_id`、`description`、`invoice_id`、`custom_id`、`soft_descriptor`、完整 `DEMO_ITEM`（含 sku/description/url 等字段）；`EXPERIENCE_CONTEXT` 直接使用（不手动加 `shipping_preference`，由常量控制）
   - **paypal-ecs**：同上字段，`experience_context` 额外加 `shipping_preference: 'GET_FROM_FILE'` + `user_action: 'CONTINUE'`；无 shipping 字段

4. **`paypal-ecm.js` 三层函数重构（参考 PayPal 参考代码，V6-9 新规则）**
   - `paymentSessionOptions` 对象提取到 IIFE 顶层（回调集中管理，不再内联）
   - `configurePayPalButton(sdkInstance)` 函数：创建 session + button + click 监听
   - `onPayPalWebSdkLoaded()` 函数：SDK 入口，getPPInstance + findEligibleMethods + 路由到 configurePayPalButton
   - `window.addEventListener('load', ...)` 只调用 `onPayPalWebSdkLoaded()`，不含任何业务逻辑
   - 保留 `[ECM]` console.log 调试日志（用于 Task 11 验证）

5. **showResult CSS class 修复（V6-10 新规则）**
   - 原错误：`el.className = 'result-msg result-success'`（无对应 CSS selector，样式不生效）
   - 修复：`el.className = 'result-msg ' + type`（type = 'success' | 'error'）
   - 移除 `el.style.display = 'block'`（CSS 通过 `.result-msg.success/.error` 控制 display）
   - `onCancel` 改为 `showResult('Payment cancelled.', 'error')`（红色，与失败一致；`'info'` 无对应 CSS）
   - 同时修复 `paypal-ecs.js` 的相同问题

**更新的 markdown 文件：**
- `src/routes/paypal/jssdk-v6/CLAUDE.md`：新增规则 V6-9（函数结构）、V6-10（showResult CSS）
- `docs/superpowers/specs/2026-05-30-jssdk-v6-design.md`：Section 7 完整重写为三层函数结构

**状态：** Task 11 E2E 测试进行中（用户人手测试）

---

## 2026-05-28 — Google Pay ECS Full Callback 模式

- 修复 `googlepay-ecs.js`：改为 Full Callback 模式（`paymentDataCallbacks: { onPaymentAuthorized, onPaymentDataChanged }`）
- 修复 `callbackIntents` 必须含 `PAYMENT_AUTHORIZATION`（否则 Google Pay OR_BIBED_06 错误）
- 修复 `shippingOptions` 格式：只含 `{id, label, description}`，不能含 `price` / `selected`
- 修复 `onPaymentDataChanged` 返回规则：SHIPPING_OPTION 时只返回 `newTransactionInfo`
- 新增 `shippingAmount` 注入 create-order，total = item + shipping

---

## 2026-05-20 ~ 2026-05-27 — JSSDK v5 完整实施

- PLM div / PLM JS（`plm-div.js`、`plm-js.js`）
- Google Pay ECM / ECS（Promise 模式 / Full Callback 模式）
- Apple Pay ECM / ECS
- Vault Return（`commit=true&buyer-country=US` 规则确认）
- ACDC Vault w/ Purchase / ACDC Vault Setup-only
- Apple Pay Vault w/ Purchase
- PayPal Vault w/ Purchase / PayPal Vault Setup-only
- 动态金额 + 币种选择器（30 种货币，零小数位格式化）
- `constants.js` 统一常量管理
- EJS/JS 分离重构（`window.DEMO` 模式）

## 2026-12-30 — Connected-v5 商户域名自动切换

选择 ready 商户时，从 `pp.cwen5.com` 或另一测试域名直接导航到所选商户的映射 Host，保留 CP3/CP4、商户、币种、金额、支付方式；到达后自动选中并检查域名注册。同 Host 切换商户无需跨域跳转，Open checkout 链接仍可使用。 新增 5 项前端模拟回归，项目测试 52/52。

## 2026-12-30 — Connected-v5 商户域名退出与 Demo 导航

取消选择（Select a merchant）时保留 CP3/CP4、币种与金额并返回 `pp.cwen5.com`，URL 不带 `merchantId`；商户域名仅保留已选商户的 CP3/CP4 Checkout、Connected-v5 API 和静态资源，访问其他 PayPal Demo 或无商户 Checkout 时重定向至 `pp.cwen5.com`，主页仍走 `demo.cwen5.com`。 新增 8 项回归测试，项目测试 60/60。

## 2026-12-30 — Apple Pay 域名查询 page_size

GET `/v1/customer/wallet-domains?page_size=50`；CP3/CP4 共享查询响应及 UI 显示，POST 注册路径保持不变。

## 2026-12-30 — Connected-v5 Create Order 对账字段

所有 CP3/CP4 支付方式的 `purchase_units[0]` 新增 UUID v4 `invoice_id` 及 `custom_id=connected-v5:<mode>:<merchantId>:<paymentMethod>`。

## 2026-12-30 — Connected-v5 支付方式纵向列表与 Venmo eligibility

CP3/CP4 使用纵向 radio 列表，当前支付控件保持在列表底部；Venmo 在商户 SDK 完成加载并确认 eligibility 后才显示，false/异常时隐藏，已选 Venmo 不可用时回退 PayPal。

## 2026-12-30 — Connected-v5 所有支付方式预先检查资格

所有支付方式 radio 初始隐藏；每个商户 PayPal SDK 加载后统一检查 PayPal/Pay Later+Credit/Venmo/BCDC Buttons、ACDC CardFields、Apple Pay 浏览器及 merchant config、Google Pay merchant config 与 isReadyToPay。仅 eligible 的 radio 显示，保留当前已选且 eligible 的方式，否则选中首个 eligible 方式；无 eligible 时显示提示。按钮仍在列表底部首次选中才渲染。Apple/Google 配置及 ACDC 实例复用资格检查所得结果。

## 2026-12-30 — Connected-v5 Apple Pay Unregister Domain

CP3/CP4 共享 Apple Pay 域名区域新增 Unregister Domain，服务端使用当前商户和映射域名调用 Sandbox `/v1/customer/unregister-wallet-domain`，提交原因并在成功后重新查询 `page_size=50`。

## 2026-12-30 — Connected-v5 Referral 标识存储

Create Referral 成功时提取并保存 `referral_token`（action URL）及 `partner_referral_id`（self link），通过 `tracking_id` upsert JSON 并保留已有商户状态。Supabase SQL 建表与增量迁移均增加 nullable text 字段；实际数据库迁移待执行。

## 2026-12-30 — Connected-v5 Get Referral Data

Onboarding 商户列表增加 Get Referral Data 按钮，按 tracking_id 查本地已保存的 partner_referral_id 并调用 PayPal v2 GET；显示 HTTP 状态、原始响应和 Debug-Id。已将用户提供的 token 与查询 ID 补录到本地 `demo-20251229-001` 记录，真实 Sandbox GET 返回 HTTP 200，返回 tracking_id 与查询 ID 均匹配。PayPal-Debug-Id `f910225e5c6ba`。本地 JSON 被 Git 忽略，服务器独立 JSON 需要单独同步，token 未进入 Git。
