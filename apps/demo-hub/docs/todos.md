# demo-hub — Todos

最后更新：2026-12-30（Connected-v5 付款资格、SDK 重试及 CardFields 校验）

---

## PayPal Connected Path（connected-v5）（2026-12-29）

> 文档：`docs/ppintdocs/connected_path/`（需求 / 设计 / 计划 v2 / SQL / todo）· 测试：`apps/demo-hub/test/connected-path.test.js`、`apps/demo-hub/test/connected-checkout.test.js`（`npm test`）

- [x] **CP-1** — 共享模块 `config/paypal-cp.js`、`config/connected-merchants.js` + 单测；`.env.example` / `.env` 加 `PAYPAL_CP_*`；`.gitignore` 忽略 `data/connected-merchants.json`
- [x] **CP-2** — Onboarding 产品（路由 + EJS + 前端 JS + webhook `MERCHANT.ONBOARDING.COMPLETED` 刷新）
- [x] **CP-3** — checkout-cp4（商户下拉框分组置灰 + 7 个 radio + ACDC / Apple Pay / Google Pay）
- [x] **CP-4** — checkout-cp3（复用 `checkout.js`，后端 `payee.merchant_id`、无 Auth-Assertion）
- [x] **CP-5** — `app.js` 挂载 3 个路由；`DESIGN.md` SDK 深浅色表登记橙色 `#FB923C`
- [x] **CP-9** — Return 页自动记录/刷新商户（create-referral 的 return_url 带 `?tracking_id=`；Return 页按 tracking_id / merchantIdInPayPal 匹配或新建本地记录并自动刷新状态）；配置用 URL 页面（Logo / Return / Fee Table base URI）
- [x] **CP-10** — Onboarding 页 `partner.js` mini-browser 站内注册链接（`data-paypal-button="true"` + `displayMode=minibrowser`）
- [ ] **CP-6** — 用户在 `.env` 填 `PAYPAL_CP_CLIENT_ID` / `PAYPAL_CP_CLIENT_SECRET` / `PAYPAL_CP_BN_CODE` / `PAYPAL_CP_PARTNER_ID`
- [ ] **CP-7** — 在 Supabase 执行 `docs/ppintdocs/connected_path/2026-12-25-sql-connected-path-demo.md` 第 2 节并重启（首页出现 3 张橙色卡片）
- [x] **CP-11** — SDK 加载重试、Buttons eligibility / Credit 支持、ACDC 渲染和表单校验、Apple/Google Pay 初始化优化；模拟回归和文档同步通过。
- [x] **CP-12** — CP3 / CP4 部署沙盒无 Client Token 渲染验证。
- [x] **CP-14** — Apple Pay 双域名关联、共享验证文件、域名 GET/POST、界面与 10 项本地测试。
- [ ] **CP-15** — 配置 `cpmerchant1.cwen5.com` / `cpmerchant2.cwen5.com` DNS/TLS/反代并实际注册、查询验证。
- [ ] **CP-13** — 最新部署后付款页全 radio 实测和 ACDC Token 交易阶段验证。
- [ ] **CP-8** — 沙盒人工验证（`docs/test-cases.md` Connected Path 一节：CP4–CP7、CP-OB*、CP4-*、CP3-*、CP-PROBE）

---

## PayPal JSSDK v5 Standalone Buttons — ACDC CardFields（2026-12-21）

> 路由：`/paypal/jssdk-v5/buttons`（现有 4 按钮 + 第 5 区块 ACDC）· 设计：`docs/superpowers/specs/2026-12-21-paypal-jssdk-v5-buttons-acdc-design.md` · 计划：`docs/superpowers/plans/2026-12-21-paypal-jssdk-v5-buttons-acdc.md`

- [x] **BA-1** — 路由：`cnSdkUrl` 合并 `card-fields`；`create-order-card` + `order/:orderID`；capture 复用（`account: 'cn'`）
- [x] **BA-2** — EJS：BCDC 下方新增 ACDC 区块（3DS/Name/Number/Expiry/CVV/Pay Now）；`window.DEMO` 扩展
- [x] **BA-3** — 前端 JS：`paypalCN.CardFields` 初始化 + 3DS onApprove 决策（照搬 acdc.js）
- [x] **BA-4** — 文档同步：req / design(file-map) / plan / todos / progress / test-cases / CLAUDE.md
- [ ] **BA-5** — 浏览器实测（test-cases 用例）— ⏳ 待用户实测

---

## PayPal JSSDK v5 Webhook Listener & Display（2026-11-04）

> 路由：`/paypal/jssdk-v5/webhook-listener`（POST，首页隐藏）· `/paypal/jssdk-v5/webhook-display`（GET，首页可见）
> 文档：`docs/design/paypal/2026-11-04-design-{be,fe}-webhook-*.md` · `docs/superpowers/plans/2026-11-04-paypal-webhook-listener-display.md`

- [x] **WH-1** — 设计文档 be/fe + plan/spec（2026-11-04）
- [x] **WH-2** — `webhook-listener.js`（raw body + postback 验证 + JSONL 追加写）
- [x] **WH-3** — `webhook-display.js` + `webhook-display.ejs`（服务端渲染列表 + `<details>` 查看完整 payload）
- [x] **WH-4** — `app.js` 挂载：`express.raw` 必须排在全局 `express.json()` 之前
- [x] **WH-5** — 修复崩溃：删除顶部重复的 `express.json()`（详见 `docs/debug-log.md` 2026-11-04）
- [x] **WH-6** — 修复路径：`PROJECT_ROOT` 7 → 6 级（listener + display），数据迁移到仓库路径
- [ ] **WH-7** — Supabase `demohub.products` 两行（listener `enabled=false` / display `enabled=true`）— plan Task 7，本会话未核实
- [ ] **WH-8** — `.env.example` 补 `WEBHOOK_ID`（plan Task 8）；`.env` 本身已配置
- [ ] **WH-9** — 端到端实测：PayPal 真实 webhook 触发 → 日志出现真实 Webhook ID/Event → jsonl 落盘 → display 展示；结果回填 `docs/test-cases.md`（WHL/WHD）
- [ ] **WH-10** — （可选）demo-hub 目前没有 `.gitignore`，`data/webhooks/` 处于 untracked 状态

---

## Braintree Web SDK + PayPal JS v5 Returning Customer Experience（回头买家）（2026-10-20）

> 路由：`/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer`
> 文档：`docs/req/braintree/2026-10-20-req-...md` · `docs/design/braintree/2026-10-20-design-{fe,be}-...md` · `docs/plans/braintree/2026-10-20-plan-...-v1.md`
> ⚠️ repo 内第一次验证 PayPal Returning customer experience；R1–R7 留白，待实测回填 `docs/debug-log.md`

- [x] **PVR-1** — brainstorm 需求确认（v3 组件路径、真实扣款、固定 `demo-cust-00008`、状态卡、USD/EUR + 金额）
- [x] **PVR-2** — req / design（fe+be）/ plan 四份文档（2026-10-20）
- [x] **PVR-3** — 自定义路由 `websdk-jsv5-paypal-vault-return-buyer.js`（GET find-first + 条件 customerId；POST `transaction.sale` 不传 customer/customerId/storeInVaultOnSuccess）
- [x] **PVR-4** — EJS 视图（onetime 布局 + 回头买家状态卡/降级警告；`window.DEMO` 注入 clientToken + returningBuyer + customerEmail）
- [x] **PVR-5** — 客户端 JS（`autoSetDataUserIdToken: true` + `fundingSource: PAYPAL` + `loadPayPalSDK` + 探针）
- [x] **PVR-6** — `app.js` 挂载（加 1 行）
- [x] **PVR-7** — `node --check` 语法校验 + EJS compile 通过（**非自动测试**）
- [ ] **PVR-8** — 浏览器实测（完整 returning-buyer 支付 / Change payment method / 取消 / 金额锁定 / 币种 / 降级 / 探针），PVR1–PVR15 回填 `docs/test-cases.md`；R1–R7 结论回填 `docs/debug-log.md`
- [ ] **PVR-9** — 实测后更新 `docs/progress.md` / `docs/todos.md`

---

## Braintree Web SDK + PayPal JS v5 Checkout with Vault（购买 + 入库）（2026-09-11）

> 路由：`/braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase`
> 文档：`docs/req/braintree/2026-09-11-req-...md` · `docs/design/braintree/2026-09-11-design-{fe,be}-...md` · `docs/plans/braintree/2026-09-11-plan-...-v1.md` · `docs/handover/braintree/2026-09-11-handover-...md`
> ⚠️ **repo 内第一次真正验证 Checkout with Vault**（`dropin-vault-with-purchase` 从来没有测试章节）；R1–R5 留白，待实测回填 `docs/debug-log.md`

- [x] **PVP-1** — brainstorm 需求确认（v3 组件路径、`flow: 'checkout'` + `requestBillingAgreement`、product_key、USD/EUR + Customer ID 控件、find-first customer）
- [x] **PVP-2** — req / design（fe+be）/ plan / handover 五份文档（2026-09-11）
- [x] **PVP-3** — 工厂路由 `websdk-jsv5-paypal-vault-with-purchase.js`（async buildTransaction + find-first customer + `storeInVaultOnSuccess`）
- [x] **PVP-4** — EJS 视图（金额/币种控件 + Customer ID 输入；双语义集成说明；`window.DEMO` 注入 clientToken + amount + currency + urls.transaction）
- [x] **PVP-5** — 客户端 JS（`loadPayPalSDK` 不带 `vault: true` + `requestBillingAgreement: true` + `billingAgreementDetails` + `getCustomerId()` + R1/R2/R5 探针）
- [x] **PVP-6** — `app.js` 挂载（加 1 行）
- [x] **PVP-7** — `node --check` 语法校验通过（**非测试**；用户明确不做任何自动测试）
- [ ] **PVP-8** — Supabase INSERT（SQL 已给用户，执行后重启 demo-hub）
- [ ] **PVP-9** — 浏览器实测（完整 Checkout with Vault / 取消 / 金额 / 币种 / 老客户 / 新客户 / 探针），PVP1–PVP12 回填 `docs/test-cases.md`；R1–R5 结论回填 `docs/debug-log.md`

---

## Braintree Web SDK + PayPal JS v5 Vaulted Payments（纯 Vault，无扣款）（2026-09-04 ~ 09-11）

> 路由：`/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase`
> 文档：`docs/req/braintree/2026-09-04-req-...md` · `docs/design/braintree/2026-09-04-design-{fe,be}-...md` · `docs/plans/braintree/2026-09-04-plan-...-v1.md` · `docs/handover/braintree/2026-09-04-handover-...md`

- [x] **PV-1** — req / design（fe+be）/ plan / handover 文档（2026-09-04）
- [x] **PV-2** — 自定义路由 `websdk-jsv5-paypal-vault-without-purchase.js`（find-first customer + `paymentMethod.create`，无交易端点）
- [x] **PV-3** — EJS 视图（无金额/币种控件；Customer ID 输入；`window.DEMO` 只注入 clientToken + urls.vault）
- [x] **PV-4** — 客户端 JS（`loadPayPalSDK({ vault: true })` + `createBillingAgreement` + `fundingSource: FUNDING.PAYPAL` + 探针）
- [x] **PV-5** — `app.js` 挂载
- [x] **PV-6** — Supabase INSERT（用户已执行）
- [x] **PV-7** — 浏览器实测（完整 vault / 取消 / 同客户追加 / 新客户 / 探针），PVN1–PVN8 回填 `docs/test-cases.md`；探针结论回填 `docs/debug-log.md`（2026-09-11）

---

## Braintree Web SDK + PayPal JS v5 一次性支付（2026-08-25/26）

> 路由：`/braintree/server-sdk/websdk-jsv5-paypal-onetime`
> 文档：`docs/req/braintree/2026-08-25-req-...md` · `docs/design/braintree/2026-08-25-design-fe/be-...md` · `docs/plans/braintree/2026-08-25-plan-...-v1.md`

- [x] **PO-1** — brainstorm 需求确认（v3 组件路径、product_key、不传 fundingSource、USD/EUR）
- [x] **PO-2** — req / design（fe+be）/ plan 四份文档
- [x] **PO-3** — 参考文档抓取存档（`docs/reference/braintree/` 新增 2 份）
- [x] **PO-4** — 工厂路由 `websdk-jsv5-paypal-onetime.js`（clientTokenOptions + buildTransaction）
- [x] **PO-5** — EJS 视图（页面文字英文；无 3DS toggle / Pay Now 按钮）
- [x] **PO-6** — 客户端 JS（IIFE + 探针；createOrder 动态读金额）
- [x] **PO-7** — `app.js` 挂载 + `dropin-ui.ejs` 死链更新
- [ ] **PO-8** — Supabase INSERT（SQL 已给用户，执行后重启 demo-hub）
- [ ] **PO-9** — 浏览器实测（完整支付/取消/金额/币种/死链），结果回填 `docs/test-cases.md`

---

## UI 改进

- [x] **Collapsible Sections** — List 页面 provider/SDK 分组可折叠；Demo 详情页侧边栏 provider/SDK 可折叠；localStorage 持久化；键盘 Enter/Space 支持；`:focus-visible` 焦点环；`prefers-reduced-motion`；**2026-06-01 完成**

### 首页视觉层级重构（B 色块分区）— 2026-06-10

> 设计：`docs/design/2026-06-10-design-fe-home-visual-hierarchy.md`
> 决策：B 色块分区 + 卡片按 sdk 配色 + sdk 同品牌色系深浅变化
> ⚠️ 代码实现需切换到非 Opus 模型

- [x] **HV-0** — brainstorm + ui-ux 讨论，确认方向，产出设计文档（**Opus，2026-06-10**）
- [ ] **HV-1** — provider 大类：字号 10px→22px、`--fg` 亮白、4px 品牌色左边框 + 极淡背景带、12px 品牌色标记、count 升 pill、箭头 ~16px 染色 + hover 圆底（`index.ejs` + `layout.css`）
- [ ] **HV-2** — sdk 小类：字号 9px→13px、改 chip（同色系淡底 + 深浅色左圆点）、缩进嵌套、箭头放大染色（`index.ejs` + `layout.css`）
- [ ] **HV-3** — demo 卡片：顶部渐变条 + 极淡背景调改用 sdk 深浅色、`h3` 12px→13px（`index.ejs` + `layout.css`）
- [ ] **HV-4** — sdk 深浅色表 + 兜底派生规则（见设计文档 §4.4）；coming-soon 段同步新样式
- [ ] **HV-5** — 双主题 + 对比度验收（设计文档 §5、§6）；`/design-review` 或人工对照

---

## JSSDK v5（当前阶段）

> 完整计划：`docs/plans/paypal/2026-05-15-plan-jssdk-v5-v1.md`

### 基础设施

- [x] **Task 1** — 项目脚手架（package.json、.env.example、目录结构、npm install）
- [x] **Task 0A** — PayPal Access Token 缓存（`config/paypal.js`，CN + US，8h TTL）
- [x] **Task 0B** — 路由工厂函数（`_factory.js`：createStandardRoute + createVaultWithPurchaseRoute）
- [x] **Task 2** — Supabase 配置加载（`config/products.js`，demohub schema，ws transport）
- [x] **Task 3** — Express 入口（`app.js`，挂载所有路由，导出供 gateway 复用）
- [x] **Task 4** — 共享 CSS（`base.css`、`layout.css`、`sandbox.css`，Dark/Light 双主题）
- [x] **Task 5** — EJS Partials（`header.ejs`、`footer.ejs`，移动端水平 scroll tabs）
- [x] **Task 6** — 首页路由 + 视图（`routes/index.js`、`views/index.ejs`）
- [x] **Task 17** — Supabase 建表 + 14 条 seed 数据（已在 Supabase SQL Editor 执行）
- [x] 生产 gateway（根目录 `server.js`，单端口挂载所有 app）

### PayPal JSSDK v5 — 路由 + 视图 + JS 分离

**架构：** EJS 提供 HTML 结构 + 注入 `window.DEMO`，静态 JS 文件处理 SDK 逻辑。

#### 静态 JS 文件（`src/public/js/paypal/jssdk-v5/`）

- [x] **`spb.js`** — PayPal Buttons（createOrder + captureOrder）
- [x] **`acdc.js`** — CardFields（含 vault 模式）
- [x] **`buttons.js`** — 多按钮双 SDK（PayPal/PayLater/BCDC + Venmo）+ CardFields ACDC 区块（2026-12-21）
- [x] **`vault-setup.js`** — Vault setup-only（createVaultSetupToken + confirm）
- [x] **`vault-return.js`** — Return buyer（点击 "Get Vaulted Payment Methods" 按钮 → GET `/api/vault-return/payment-tokens` → 渲染 radio 卡片；PayPal token → `paypalSDK.Buttons({ fundingSource: PAYPAL })`；card → Pay Now（`payment_source.card.vault_id`，`PayPal-Request-Id` 头）；apple_pay → radio 禁用（Apple 指南限制））
- [x] **`applepay-ecm.js`** — Apple Pay ECM（`ApplePaySession.supportsVersion(4)` + `canMakePayments()` 检测；`paypalSDK.Applepay().config()` → 创建 `<apple-pay-button>` web component + `#custom-applepay-btn`；流程：`onvalidatemerchant` → `validateMerchant()` → `completeMerchantValidation()`；`onpaymentmethodselected` → `completePaymentMethodSelection()`；`onpaymentauthorized` → createOrder（body: `{ amount, currency }`）→ `confirmOrder({ orderId, token, billingContact, shippingContact })` → 解包 `confirmResult.approveApplePayPayment` → 检查 `.status === 'APPROVED'` → capture → 检查 COMPLETED → `completePayment(STATUS_SUCCESS/FAILURE)`；3DS 由 Apple Pay 协议内部处理，无需 `initiatePayerAction`；`requiredBillingContactFields: ['name','phone','email','postalAddress']`（ECM 无 shippingFields））
- [x] **`applepay-ecs.js`** — Apple Pay ECS（`requiredShippingContactFields: ['name','phone','email','postalAddress']`；`SHIPPING_METHODS` 数组（Standard $5 / Express $10）；`onshippingmethodselected` → 更新 `chosenShipping` → `completeShippingMethodSelection({ newTotal, newLineItems })`；`onshippingcontactselected` → `completeShippingContactSelection({ newTotal, newLineItems })`（不按地址重算）；`normalizeContact()` 剥离 phoneNumber 中非数字（E.164 `+14089741010` → `14089741010`）；`fmtAmt()` + `calcTotal()` 含运费总价；ECS 流程：`onpaymentauthorized` → createOrder（body: `{ amount, currency, shippingContact, billingContact, shippingAmount: chosenShipping.amount }`）→ `confirmOrder({ orderId, token, billingContact: normalizeContact(bc), shippingContact: normalizeContact(sc) })` → 解包 `confirmResult.approveApplePayPayment` → 检查 `.status === 'APPROVED'` → capture → 检查 COMPLETED）
- [x] **`googlepay-ecm.js`** — Google Pay ECM（命名函数拆分；**Promise 模式**：`PaymentsClient` 无 `paymentDataCallbacks`，`loadPaymentData` 无 `callbackIntents`，sheet 关闭后 Promise resolve 再调 `processPayment`，3DS 窗口不被 sheet 遮挡；`confirmOrder` → PAYER_ACTION_REQUIRED 时 `initiatePayerAction` → `getOrderDetails` → `handle3DS`（解析 `payment_source.google_pay.card.authentication_result`，比 ACDC 多一层 `google_pay`）；`doCapture` 检查 COMPLETED；含 SCA 下拉、完整 console.log 日志；`addGooglePayButton` 额外启用 `#custom-googlepay-btn` 并绑定 hover/press/click）
- [x] **`googlepay-ecs.js`** — Google Pay ECS（`shippingAddressRequired: true`，`emailRequired: true`，`phoneNumberRequired: true`，`shippingOptionRequired: true`；`SHIPPING_OPTIONS` 数组（Standard $5 / Express $10）；`chosenShipping` 模块状态；**Full Callback 模式**：`paymentDataCallbacks: { onPaymentAuthorized, onPaymentDataChanged }`，`callbackIntents:['SHIPPING_ADDRESS','SHIPPING_OPTION','PAYMENT_AUTHORIZATION']`（只要注册 paymentDataCallbacks 就必须有 PAYMENT_AUTHORIZATION，否则 OR_BIBED_06）；`onPaymentAuthorized`：createOrder 在此回调内执行，返回 `Promise<{transactionState}>`；`onPaymentDataChanged`：INITIALIZE/SHIPPING_ADDRESS→`{newTransactionInfo, newShippingOptionParameters}`，SHIPPING_OPTION→仅 `{newTransactionInfo}`；`shippingOptions` 只含 `{id,label,description}`（不能有 price/selected）；`COUNTRY_DIAL` + `parsePhoneNumber()` 把 E.164 电话转成 PayPal `{ country_code, national_number }`；buyerName/email/parsedPhone/shippingAmount 注入 create-order；3DS 逻辑与 ECM 相同）

- [x] **`plm-div.js`** — Pay Later Messages — div 方式（`updateAllMessages()`：`querySelectorAll("[data-pp-message]")` → `setAttribute("data-pp-amount", val)` 触发 SDK MutationObserver 自动更新；`COUNTRY_TO_CUR` 映射；国家选择器 `#demo-country`：切换时带 `?country=XX&currency=YYY` 刷新页面；零小数位货币格式化；无 render() 调用）
- [x] **`plm-js.js`** — Pay Later Messages — JS API 方式（`renderMessages(amount)`：每次调用 `paypalSDK.Messages({ amount, placement, buyerCountry, style, onRender, onClick, onApply }).render('#plm-js-container')`；金额变化直接重新调 Messages() 而非 setAttribute；`logEvent()` 写入 `#plm-event-log`；`updateConfigDisplay()` 更新 `#plm-js-config`；Clear 按钮重置日志；`COUNTRY_TO_CUR` 映射；国家切换带 `?country=XX&currency=YYY` 刷新）

#### EJS 视图（`src/views/paypal/jssdk-v5/`）

- [x] **Task 8/9** — spb-ecm, spb-ecs（使用 `spb.js`）
- [x] **Task 10** — buttons（使用 `buttons.js`，双 SDK；2026-12-21 追加 ACDC CardFields 第 5 区块）
- [x] **Task 11** — acdc（使用 `acdc.js`）
- [x] **Task 14** — vault-paypal-with-purchase（**完整自定义路由**；GET 调 `fetchIdToken()` 注入 `data-user-id-token`；SDK URL 含 `buyer-country=US&vault=true&enable-funding=paylater&disable-funding=...`；`payment_source` 在顶层（含 `store_in_vault:ON_SUCCESS`、`usage_type:MERCHANT`、`customer_type:CONSUMER`、`permit_multiple_payment_tokens:false`、`description`、`attributes.customer.merchant_customer_id`、`experience_context.brand_name`、`shipping_preference:SET_PROVIDED_ADDRESS`）；capture 返回 `vaultId` + `customerId`；`vault-paypal-with-purchase.js` 专属 JS 展示 Vault Result 面板）
- [x] **Task 14** — vault-acdc-with-purchase（完整自定义路由；GET 传 `sandboxCardholderName`/`sandboxBilling`/`currency`；create-order 读 `saveVault`，勾选时在 `payment_source.card.attributes` 加 `vault.store_in_vault:ON_SUCCESS` + `customer.merchant_customer_id: 'CUST_' + randomBytes(6).hex`，始终加 `verification.method:scaMethod`；capture-order 提取 `vaultId`+`customerId` 返回；EJS：3DS select disabled（沙盒限制，说明"This demo focuses on vault functionality only. For 3DS testing, visit the ACDC demo."）；vault checkbox（默认勾选）+ `#vault-result` 面板；测试卡 `4012 0000 3333 0026`；**专属 `vault-acdc-with-purchase.js`**（不与 acdc.js 共用）；`getVaultChecked()`/`showVaultResult(vaultId, customerId)`；NumberField placeholder `4012000033330026`；console.log 前缀 `[ACDC-Vault]`）
- [x] **Task 14** — vault-applepay-with-purchase（完整自定义路由；虚拟产品，无 shipping；GET：SDK URL 硬编码 `currency=USD&vault=true`；create-order：purchase_unit 无 shipping；`payment_source.apple_pay`：`experience_context`（动态 return/cancel_url）+ `stored_credential`（CUSTOMER/RECURRING/`usage:FIRST`）+ `attributes.vault.store_in_vault:ON_SUCCESS`；capture-order：提取 `payment_source.apple_pay.attributes.vault`：`{id→vaultId, customer.id→customerId, status→vaultStatus}`，返回 `{...data, vaultId, customerId, vaultStatus}`；EJS：无 amount/currency 选择器；订阅套餐卡片（7-Day Trial $25.00 / Then weekly $40.00 USD/week / Cancel anytime）；`extraScripts` 加载 Apple Pay CDN；"⚡ Vault + Purchase" badge；无 shipping 地址区；custom button + `#custom-applepay-btn`；`#vault-result` 面板含 Vault Token / Customer ID / Vault Status；**专属 `vault-applepay-with-purchase.js`**（不与 applepay-ecm.js 共用）；硬编码 `TRIAL_AMOUNT="25.00"` / `REGULAR_AMOUNT="40.00"` / `CURRENCY="USD"`；paymentRequest：`requiredShippingContactFields:['email']` + `recurringPaymentRequest`（trial 7天$25 + regular 每7天$40，`billingAgreement`/`managementURL`）+ `lineItems`（`paymentTiming:recurring`）+ `total`（含 recurring 字段）；`ApplePaySession(4, paymentRequest)`；`recurringPaymentIntervalUnit: "day"`（Apple Pay 无 "week"）；button type `"subscribe"`；`showVaultResult(vaultId, customerId, vaultStatus)`；console.log 前缀 `[Apple Pay Vault]`）
- [x] **Task 15** — vault-paypal-setup-only（自定义路由；GET 调 `fetchIdToken()` 注入 `data-user-id-token`；create-setup-token body 含 `customer.merchant_customer_id`、`description`、`permit_multiple_payment_tokens:false`、`usage_pattern:IMMEDIATE`、`customer_type:CONSUMER`、`experience_context.shipping_preference:NO_SHIPPING`、`payment_method_preference:IMMEDIATE_PAYMENT_REQUIRED`、动态 return_url/cancel_url；confirm-setup-token 返回 `paymentTokenId` + `customerId`；EJS 加 `#vault-result` 面板；`vault-paypal-setup-only.js` 加 `showVaultResult()`）
- [x] **Task 15** — vault-acdc-setup-only（完整自定义路由；`/v3/vault/setup-tokens` API；create-setup-token body：顶层 `customer.merchant_customer_id`（随机 CUST_）+ `payment_source.card.billing_address`（SANDBOX_BILLING）+ `experience_context.return_url/cancel_url`（动态）+ `verification_method`（直接挂 card 下，非 attributes）；3DS 启用（SCA_WHEN_REQUIRED / SCA_ALWAYS）；onApprove 3DS 决策：`liabilityShift==='YES'||'POSSIBLE'` → 直接 confirm；否则 GET setup token → `token.status==='APPROVED' && verification_status==='VERIFIED'` → confirm（SCA_WHEN_REQUIRED 不触发 3DS 时 PayPal 仍返回 VERIFIED，已测试）；新增 GET setup-token 端点；confirm-setup-token 返回 `paymentTokenId` + `customerId`；EJS 展示 `#vault-result` 面板；**专属 `vault-acdc-setup-only.js`**（不与 acdc.js 共用）；console.group 分组打印 liabilityShift / token.status / verification_status；console.log 前缀 `[ACDC-Setup]`）
- [x] **Task 16** — vault-return（完整自定义路由；GET 调 `fetchIdToken()`；GET API 端点按需加载 payment tokens；create-and-capture 用 `tokenType` 区分 card/apple_pay；create-order + capture-order 供 PayPal SDK Buttons；`shipping: SANDBOX_SHIPPING`；`PayPal-Request-Id: randomUUID()` 头；**SDK URL 必须含 `commit=true&buyer-country=US`，否则弹 popup**；create-order `payment_source.paypal.experience_context`（无 vault_id）；`data-user-id-token` 识别回头买家）
- [x] **Task 18** — plm-div（`createStandardRoute`；`sdkParams: "components=messages"`；EJS：国家选择器（US/AU/DE/ES/FR/IT/GB/CA）+ 金额输入框；服务端 `COUNTRY_TO_CUR/CUR_TO_COUNTRY` 映射；EJS 读 `?country` 参数保留 ES/FR/IT 选择；`data-pp-buyercountry` 注入每个 message div；3 个 text 布局 + 2 个 flex 布局；`max-width:680px` 宽度；无按钮；Supabase sort_order=15）
- [x] **Task 19** — plm-js（`createStandardRoute`；`sdkParams: "components=messages"`；EJS：同 plm-div 的国家选择器；容器 `#plm-js-container`；Current JS Config `<pre>`；Event Log 面板（onRender/onClick/onApply）+ Clear 按钮；`window.DEMO.buyerCountry` 传给 JS；金额变化直接重新调 `paypalSDK.Messages({...}).render()` 而非 setAttribute；Supabase sort_order=16）
- [x] **Task 12a** — applepay-ecm（自定义路由；`sandboxShipping` 传给 EJS 展示；create-order 含 `payment_source.apple_pay.experience_context`（return_url/cancel_url）；`applepay-ecm.js` 处理完整 session 流程；`confirmOrder` 响应解包：`confirmResult.approveApplePayPayment.status === 'APPROVED'`；Apple Pay button CSS from `applepay.cdn-apple.com`）
- [x] **Task 12b** — applepay-ecs（自定义路由；ECS 流程；`shippingMethods` 选择；`onshippingmethodselected` + `onshippingcontactselected`；`normalizeContact()` 剥非数字；create-order 接收 shippingContact + shippingAmount；`payment_source.apple_pay` 含 name/email_address/phone_number（`national_number` only，无 country_code）/experience_context；total = item + shippingAmount）
- [x] **Task 13a** — googlepay-ecm（自定义路由：SCA 下拉、reference_id/invoice_id/custom_id/soft_descriptor、return_url+cancel_url、merchant 预填 shipping；Custom Button（#custom-googlepay-btn）；**Promise 模式（无 callbackIntents）**；流程改为先开 sheet（emailRequired:true）→ 获取 email → createOrder（email + SANDBOX_PHONE 注入 payment_source.google_pay.email_address/phone_number）→ processPayment；3DS via GET order details；EJS 地址区显示预填 shipping + 电话）
- [x] **Task 13b** — googlepay-ecs（已实现：ECS 流程；email/phone/name 从 sheet 获取；parsePhoneNumber E.164 → PayPal 格式；mapGooglePayAddress Google Pay → PayPal 格式；3DS 与 ECM 相同路径；**2026-05-28 补充**：shippingOptionRequired + SHIPPING_OPTIONS；**Full Callback 模式**（paymentDataCallbacks:{ onPaymentAuthorized, onPaymentDataChanged }；callbackIntents:['SHIPPING_ADDRESS','SHIPPING_OPTION','PAYMENT_AUTHORIZATION']；只要注册 paymentDataCallbacks 就必须含 PAYMENT_AUTHORIZATION，否则 OR_BIBED_06）；onPaymentAuthorized 内执行 createOrder；onPaymentDataChanged：INITIALIZE/SHIPPING_ADDRESS→两个字段，SHIPPING_OPTION→仅 newTransactionInfo；shippingOptions 只含 {id,label,description}；create-order 含 shippingAmount，total = item + shipping）

### 动态金额 + 常量文件 + 币种选择器

> 设计文档：`docs/design/paypal/2026-05-18-design-be-dynamic-amount-and-constants.md`
> 币种设计：`docs/design/paypal/2026-05-18-design-be-currency-selector.md`

- [x] **新建** `src/config/constants.js`（INTENT、CURRENCY、DEMO_ITEM、SANDBOX_SHIPPING、SANDBOX_BILLING、buildOrderBody、validateAmount）
- [x] 更新 `_factory.js`、`buttons.js`、`acdc.js`、`vault-return.js`：用 `buildOrderBody` + 读 `req.body.amount`
- [x] 更新前端 JS：金额输入框 + validateAmount（$1–$30,000）
- [x] 更新 EJS 视图：金额输入框 UI + sandbox.css 样式
- [x] 重构 `_factory.js`：支持 `buildBody(amount, currency)` 模式
- [x] 迁移 `spb-ecm.js` → `buildBody` + `const demoParams = require('.../constants')`

#### 待迁移：所有工厂路由改用 `buildBody`（参考 spb-ecm.js）

- [x] `spb-ecs.js`
- [x] `applepay-ecm.js`
- [x] `applepay-ecs.js`
- [x] `googlepay-ecm.js`（已改为自定义路由，不再用工厂）
- [x] `googlepay-ecs.js`
- [x] `vault-paypal-with-purchase.js`
- [x] `vault-acdc-with-purchase.js`
- [x] `vault-applepay-with-purchase.js`

#### 待实现：币种选择器

- [ ] `constants.js` 加 `SUPPORTED_CURRENCIES`（30 种）、`ZERO_DECIMAL_CURRENCIES`、`isZeroDecimal`
- [ ] 更新 `buildOrderBody`：按币种格式化金额（零小数位取整）
- [ ] 更新 `validateAmount`：接收 `currency` 参数，零小数位特殊校验
- [ ] `_factory.js` GET handler：读 `req.query.currency`，传给 EJS + SDK URL
- [ ] `_factory.js` POST handler：读 `req.body.currency`，传给 `buildOrderBody`
- [ ] `buttons.js`、`acdc.js` 同上
- [ ] 所有有购买 EJS 视图：加 `<select id="demo-currency">` 30 种货币，`window.DEMO.currency`
- [ ] 前端 JS（spb/acdc/buttons）：`getCurrency()`、`isZeroDecimal()`、`change` 事件刷新（携带 amount+currency 到 URL）、`createOrder` 带 currency
- [ ] `sandbox.css`：`.amount-row`、`.currency-group`、`.currency-select` 并排布局
- [ ] 更新 `_factory.js`：POST handler 读 `req.body.amount`，调用 `buildOrderBody`
- [ ] 更新 `buttons.js`、`acdc.js`：改用 `buildOrderBody`
- [ ] 更新前端 JS（spb/acdc/buttons）：`createOrder` 读输入框 amount 传给后端
- [ ] 更新所有有购买行为的 EJS 视图：加金额输入框（default $100.00，验证，blur 格式化）
- [ ] 更新 `sandbox.css`：加金额输入框样式

#### 验证

- [ ] 浏览器测试 SPB ECM 完整支付流程（`npm run dev:demo-hub` → http://localhost:3000）
- [ ] 浏览器测试自定义金额（修改金额后支付，PayPal 结账页显示正确金额）
- [ ] 浏览器测试 ACDC 完整支付流程
- [ ] 浏览器测试 Vault setup-only 并获取 Payment Token
- [ ] 浏览器测试 Vault return buyer（用上面获取的 token）
- [ ] PayPal 结账页确认：商品名称、描述、收货地址预填正确

---

## PayPal JSSDK v6（进行中）

> 完整计划：`docs/superpowers/plans/2026-05-30-jssdk-v6.md`
> 设计文档：`docs/superpowers/specs/2026-05-30-jssdk-v6-design.md`

### 基础设施（Tasks 1–3）

- [x] **Task 1** — v6 路由工厂（`src/routes/paypal/jssdk-v6/_factory.js`：`createStandardRoute`，buildBody 必填，返回 `orderId` 小写 d）
- [x] **Task 2** — 共享 init.js（`src/public/js/paypal/jssdk-v6/init.js`：`getPPInstance()` 单例 + sessionStorage 缓存）
- [x] **Task 3** — app.js 挂载 v6 路由（仅 paypal-ecm + paypal-ecs，其余增量添加）

### Supabase（Task 4）

- [x] **Task 4** — 20 条 v6 seed 数据（用户已在 Supabase SQL Editor 执行）

### PayPal ECM / ECS（Tasks 5–7）

- [x] **Task 5** — 路由文件：`paypal-ecm.js` + `paypal-ecs.js`（buildBody 含 SANDBOX_SHIPPING / GET_FROM_FILE 差异）
- [x] **Task 6** — EJS 视图：`paypal-ecm.ejs` + `paypal-ecs.ejs`（window.DEMO 注入 clientId + components，defer SDK；**2026-05-31 新增** custom trigger button）
- [x] **Task 7** — 前端 JS：`paypal-ecm.js` + `paypal-ecs.js`（各产品独立文件；嵌套 .then 保证 instance 作用域；session.start 传 Promise 引用；**2026-05-31 新增** handleClick 抽取 + custom button 绑定）
- [x] **Task 22** — CLAUDE.md + 规则文档（`src/routes/paypal/jssdk-v6/CLAUDE.md`，V6-1 到 V6-10，含 3 个 symlinks）

### E2E 验证（Task 11）

- [ ] **Task 11** — E2E 浏览器测试：paypal-ecm / paypal-ecs 完整支付流程（**用户人手测试中**）

### 待实现（Tasks 12–21，等各产品 markdown）

- [x] **Task 8** — PayLater ECM + ECS（`paylater-ecm.js/ejs`、`paylater-ecs.js/ejs`；**2026-05-31 新增** custom trigger button；`paypal-pay-later-button` web component + `createPayLaterOneTimePaymentSession`）
- [x] **Task 9** — Venmo ECM + ECS（`venmo-ecm.js/ejs`、`venmo-ecs.js/ejs` 路由+视图+前端 JS；使用 US 账号；`createVenmoOneTimePaymentSession`；仅 `auto` 模式；`findEligibleMethods({ currencyCode: 'USD' })`；**2026-06-01 完成**）
- [x] **Task 10** — BCDC ECM + ECS（`bcdc-ecm.js/ejs`、`bcdc-ecs.js/ejs`；`createPayPalGuestOneTimePaymentSession`（async）；eligibility key `basic_cards`；`paypal-basic-card-container` + `paypal-basic-card-button`；components `['paypal-guest-payments']`；无 custom trigger；固定 `presentationMode: 'auto'`；**2026-06-01 完成**）
- [x] **Task 12** — Standalone Buttons（`buttons.js/ejs`，多 funding source；CN 账号：PayPal/PayLater/BCDC；US 账号：Venmo；CN 用 `clientId`，US 用 `clientToken` from `getUSClientToken()`；固定 USD；**2026-06-01 完成**）
- [x] **Task 13** — ACDC（`acdc.js/ejs`，CardFields v6 API；`createCardFieldsOneTimePaymentSession` 同步；`submit(orderId, { billingAddress })` 命令式；3DS 决策与 v5 一致；调试 inspect() 探查；**2026-06-02 完成**）
- [x] **Task 14** — Apple Pay ECM（`applepay-ecm.js/ejs`；v6 流程：`findEligibleMethods` → `eligibility.getDetails('applepay')`（注意在 eligibility 上调用，非 instance）→ `createApplePayOneTimePaymentSession()`（同步）→ `formatConfigForPaymentRequest(details.config)` Object.assign 展开 → `new ApplePaySession(4, paymentRequest)` → validateMerchant / completePaymentMethodSelection / confirmOrder 防御式 / capture COMPLETED；**2026-06-02 完成**）
- [x] **Task 15** — Apple Pay ECS（`applepay-ecs.js/ejs`；v6 ECS 流程：ECM 骨架 + ECS 增量（SHIPPING_METHODS / chosenShipping / normalizeContact / onshippingcontactselected / onshippingmethodselected）；paymentRequest 用 Object.assign 追加 requiredShippingContactFields + shippingType + shippingMethods + lineItems + calcTotal；create-order body 与 v5 逐字一致（item+shipping breakdown + apple_pay name/email/phone）；返回 orderId 小写 d；**2026-06-02 完成**）
- [x] **Task 16** — Google Pay ECM（`googlepay-ecm.js/ejs`；**Promise 模式实测确认可用，无 OR_BIBED_06**；v6 流程：`findEligibleMethods({currencyCode}).isEligible('googlepay')` → `eligibility.getDetails('googlepay')` → `createGooglePayOneTimePaymentSession()`（同步）→ `formatConfigForPaymentRequest(details.config)`（同步）→ `new PaymentsClient({environment:'TEST'})`（无 callbacks）→ `isReadyToPay` → 官方 createButton + 客制按钮同 handler → `loadPaymentData(req).then(paymentData)` 取 email → createOrder → `confirmOrder` → capture COMPLETED；三层资格检查；inspect 全程探查；create-order body 与 v5 逐字一致，返回 orderId 小写 d；**3DS（SCA_ALWAYS）为已知限制——v6 `initiatePayerAction()` 是 void no-op、无 `resume()`，callback 模式也修不了，免挑战可用**；**2026-06-03 完成**）
- [x] **Task 17** — Google Pay ECS（`googlepay-ecs.js/ejs`，Full Callback 模式；route+view+js 已建并挂载；**2026-06-04 完成**）
- [x] **Task 18** — PayPal Vault w/ Purchase（`vault-paypal-with-purchase.js/ejs`；clientId 认证、`paymentFlow:'VAULT_WITH_PAYMENT'`、`savePayment:true`、capture 提取 vaultId/customerId；route+view+js 已建并挂载；**2026-06-05 完成**）
- [x] **Task 19** — PayPal Vault Setup-only（`vault-paypal-setup-only.js/ejs`；`createPayPalSavePaymentSession` + Vault v3 两步 token（setup-token → payment-token）；`paymentFlow:'VAULT_WITHOUT_PAYMENT'`；route+view+js 已建并挂载；**2026-06-05 完成**）
- [x] **Task 20** — ACDC Vault w/ Purchase（`vault-acdc-with-purchase.js/ejs`）
  - 需求：`docs/req/paypal/2026-06-05-req-jssdk-v6-vault-acdc-with-purchase.md` ✅
  - 设计：`docs/design/paypal/2026-06-05-design-be-jssdk-v6-vault-acdc-with-purchase.md` + `...-fe-...` ✅
  - 计划：`docs/plans/paypal/2026-06-05-plan-jssdk-v6-vault-acdc-with-purchase-v1.md` ✅（**2026-06-05 过 eng review，CLEARED**）
  - 模型 = v6 acdc（card-fields 一次性 session）+ v5 vault-acdc-with-purchase（vault 层）；create-order body 与 v5 逐字一致，仅 orderId 小写 d；3DS 镜像 v5（SCA 禁用）
  - **2026-06-05 实现完成**（route + EJS + JS 已建，app.js 已挂载，CLAUDE.md 已更新规则）；⏳ **Supabase INSERT 待用户手动执行**
- [x] **Task 21** — ACDC Vault Setup-only（`vault-acdc-setup-only.js/ejs`；`createCardFieldsSavePaymentSession` + Vault v3 两步 token（3 端点，含 GET setup-token）；v5 严格 3DS 门；route+view+js 已建并挂载；**2026-06-05 完成**）
- [x] **Task 23** — PLM HTML（`plm-html.js/ejs`）
  - 设计文档：`docs/design/paypal/2026-06-04-design-fe-plm-html-v6.md` ✅
  - 实现计划：`docs/superpowers/plans/2026-06-04-plm-html-v6.md` ✅
  - 实现：**2026-06-04 完成**（GET-only 路由 + EJS 3 placements + 8 行 Style Gallery + 前端 JS）
- [x] **Task 24** — PLM JS（`plm-js.js/ejs`；JS API `createPayPalMessages` + `fetchContent`；国家/币种切换；route+view+js 已建并挂载；**2026-06-05 完成**）
- [x] **Task 25** — Apple Pay Branded/Hosted（`applepay-branded-ecm.js/ejs`；PayPal 托管 hosted popup，不加载 Apple SDK、无域名注册；`createBasicApplePayOneTimePaymentSession` + `session.start()`；route+view+js 已建并挂载；**2026-08-24 完成，实测通过**）
  - 需求/设计/计划/handover：`docs/req/paypal/2026-08-24-req-applepay-branded-ecm-v6.md`、`docs/design/paypal/2026-08-24-design-{be,fe}-applepay-branded-ecm-v6.md`、`docs/plans/paypal/2026-08-24-plan-applepay-branded-ecm-v6-v1.md`、`docs/handover/paypal/2026-08-24-handover-applepay-branded-ecm-v6.md`
  - ✅ **payment sheet 拉起确认通过**（2026-08-24，用户实测）；根因见 `docs/debug-log.md`：create-order body 移除 `payment_source.paypal`、账号 CN→HK、补 `clientMetadataId`
  - Supabase 行已存在（`sort_order=43`，无需 INSERT）

---

## Fastlane（JSSDK v5）

> 需求：`docs/req/paypal/2026-06-08-req-fastlane-pui.md`
> 设计：`docs/design/paypal/2026-06-08-design-fe-fastlane-pui.md` + `...-be-...`
> 计划：`docs/plans/paypal/2026-06-08-plan-fastlane-pui-v1.md`

- [x] **Task FL-1** — fastlane-pui（Fastlane Quick Start / Payment UI 组件）**2026-06-08 代码完成**
  - 决策：纯 Fastlane Quick Start；US 账户（`PAYPAL_US_*`）；币种锁 USD；intent CAPTURE；仅 create-order（`payment_source.card.single_use_token`）
  - [x] Task 1：`getUSClientToken({ intent })` 加可选参数（config/paypal.js）
  - [x] Task 2：路由 `fastlane-pui.js`（GET 渲染 + POST create-order + shipping 映射）
  - [x] Task 3：视图 `fastlane-pui.ejs`（三段式表单始终可见 + fl-* CSS 三态 + scoped `<style>` + `data-sdk-client-token`）
  - [x] Task 4：前端 `fastlane-pui.js`（email→OTP→收货→FastlanePaymentComponent→下单 + inspect/probe；member 路径 Shipping `markVisited` 显地址摘要；CSS 三态 fl-active/fl-visited/locked；shipping checkbox 控制地址字段显隐；member edit 地址后 `setShippingSummary` 刷新摘要；成功提示含 Capture ID；成功后 Checkout + 全部 Edit 按钮永久 disabled，刷新页面重试）
  - [x] Task 5：`app.js` 挂载
  - [ ] Task 6：⏳ **Supabase INSERT 待用户手动执行** + 重启
  - [ ] Task 7：QA（guest/member/OTP/边界）+ **自动扣款确认**（若返回 CREATED 则补 capture-order）
  - [x] Task 8：更新 v5 CLAUDE.md + progress.md

### Fastlane Flexible (fastlane-fp)

> 需求：`docs/req/paypal/2026-06-09-req-fastlane-fp.md`
> 设计：`docs/design/paypal/2026-06-09-design-fe-fastlane-fp.md` + `...-be-...`
> 计划：`docs/plans/paypal/2026-06-09-plan-fastlane-fp-v1.md`

- [x] **Task FL-2** — fastlane-fp（Fastlane Flexible / `FastlaneCardComponent`）**2026-06-09 代码完成**
  - 决策：Flexible 卡组件 + 自建 Billing 表单；3DS **三套** flow（None/When Required + JSSDK + API）；API flow 独立 return 页 + 服务端 capture；US 账户；币种锁 USD；intent CAPTURE；多 funding 不做（留 todo）
  - [x] Task 1：路由 `fastlane-fp.js`（GET 渲染 + POST create-order〔三套 3DS 分支，后端 none/jssdk 行为一致〕+ GET return〔服务端 capture〕；复制 mapShipping）
  - [x] Task 2：return 结果页 `fastlane-fp-return.ejs`（success/cancelled/error 三态 + order JSON + 返回链接；不加载 SDK）
  - [x] Task 3：主视图 `fastlane-fp.ejs`（四步 Customer/Shipping/Billing/Payment；复用 pui 三态 CSS + `.fl-step.fl-active.fl-visited .fl-step__edit` 新规则；3DS Flow 下拉〔**none 默认**/ jssdk / api〕；#card-component/#payment-watermark/#selected-card）
  - [x] Task 4：前端 `fastlane-fp.js`（email→OTP→收货→账单→FastlaneCardComponent→3DS〔None 直接下单；JSSDK isEligible/show + nonce 替换；API redirect〕→下单 + inspect/probe；member-有卡 Payment 步 `markVisited` 使 Edit 可见，触发 `showCardSelector`；规则 13；成功锁表单）
  - [x] Task 5：`app.js` 挂载
  - [ ] Task 6：⏳ **Supabase INSERT 待用户手动执行** + 重启
  - [ ] Task 7：QA（guest/member-有卡/member-无卡 × None/JSSDK/API；API 取消；inspect 定稿 order body 字段/nonce 替换；✅ return 参数已确认：state/code/liability_shift，orderId 由 sessionKey→Map 反查）
  - [x] Task 8：更新 v5 CLAUDE.md + progress.md + 所有设计文档（回填待 QA 后补充）

### Fastlane Deferred（后续独立迭代）

- [ ] **fastlane-fp-multifunding** — Fastlane Flexible + PayPal/Venmo/PayLater 多 funding（Buttons 组件并存；参考用户 Flexible demo code；SDK 加 `buttons&enable-funding=venmo,paylater`；radio 切换；PayPal/Venmo 走 create+capture 两步）
- [ ] **fastlane-pui-multifunding** — Fastlane Quick Start + PayPal/Venmo/PayLater 多 funding（同上，基于 fastlane-pui）

---

## Shipping Module（JSSDK v5）

> 需求：`docs/req/paypal/2026-06-09-req-jssdk-v5-shipping-module.md`
> 设计：`docs/design/paypal/2026-06-09-design-be-jssdk-v5-shipping-module.md` + `...-fe-...`
> 计划：`docs/plans/paypal/2026-06-09-plan-jssdk-v5-shipping-module-v1.md`

- [x] **Task SM-1** — 路由 `shipping-module.js`（GET + create-order + callback + capture-order；CN/US 切换；buildCallbackUrl 内嵌 item_total/currency/decline；D2 取整顺序；422 拒绝逻辑；inspect/probe console.log）
- [x] **Task SM-2** — 视图 `shipping-module.ejs`（Merchant/Currency/Amount/Subscribe/Decline 控件；sticky selected；info notice；sdk-loading）
- [x] **Task SM-3** — 前端 `shipping-module.js`（readControls；merchant+currency reload；amount blur；Buttons createOrder/onApprove 规则 13；capture 展示最终金额）
- [x] **Task SM-4** — `app.js` 挂载（v5 区块 fastlane-fp 之后）
- [x] **Task SM-5** — `.env.example` 加 `PUBLIC_BASE_URL`
- [x] **Task SM-6** — `src/routes/paypal/jssdk-v5/CLAUDE.md` 更新（SDK params 表 + 自定义路由备注 + 规则 20）
- [ ] **Task SM-7** — ⏳ **Supabase INSERT 待用户手动执行** + 重启 demo-hub
- [ ] **Task SM-8** — 本地 QA（curl callback 全场景：首次回调/选项回调/decline/奇数分/脏数据守卫）
- [ ] **Task SM-9** — 服务器 QA（部署 demo.cwen5.com 后 inspect/probe 定稿）

### Shipping Module Deferred（非本期）

- [ ] **Venmo payment_source** — 需 US 账户 + buyer-country=US；callback_events 同 PayPal
- [ ] **client-side 回调** — onShippingAddressChange / onShippingOptionsChange（文档不推荐，与 Venmo 不兼容）

---

## Contact Module（JSSDK v5）

> 需求：`docs/req/paypal/2026-06-10-req-jssdk-v5-contact-module.md`
> 设计：`docs/design/paypal/2026-06-10-design-be-jssdk-v5-contact-module.md` + `...-fe-...`
> 计划：`docs/plans/paypal/2026-06-10-plan-jssdk-v5-contact-module-v1.md`
> 状态：设计 + 计划完成（Opus 只写文档）；代码待切换非 Opus 模型实现

- [x] **Task CM-1** — 路由 `contact-module.js`（GET + create-order + capture-order；US-only `getUSToken`；内置 `CONTACT_PREFS` 白名单 + `DEMO_CONTACT`；contact_preference + shipping 联系方式；Approach A：capture 内 GET Order 读联系方式；inspect/probe console.log）
- [x] **Task CM-2** — 视图 `contact-module.ejs`（US-only 提示条；contact preference 下拉；USD 锁定；只读联系方式展示；info notice）
- [x] **Task CM-3** — 前端 `contact-module.js`（readControls：amount + contactPreference；amount blur；Buttons createOrder/onApprove 规则 13 复判 raw；展示最终 contact）
- [x] **Task CM-4** — `app.js` 挂载（v5 区块 shipping-module 之后）
- [ ] **Task CM-5** — ⏳ **Supabase INSERT 待用户手动执行** + 重启 demo-hub
- [ ] **Task CM-6** — 本地 QA（curl create-order 三 preference + 非法 fallback + 金额校验）+ 浏览器端到端（UPDATE/RETAIN/NO 联系方式行为）
- [x] **Task CM-7** — `src/routes/paypal/jssdk-v5/CLAUDE.md` 更新（SDK params 表 + 自定义路由备注 + 规则 21）

### Contact Module Deferred（非本期）

- [ ] **可编辑联系方式输入框** — 页面改 email/phone + RETAIN 单字段 / 空值 fallback 边界
- [ ] **before/after 对比面板** — merchant 传入 vs 买家返回
- [ ] **Venmo / card / 其他 payment_source**；多币种 / CN 商户

---

## APM iDEAL（JSSDK v5）

> 需求：`docs/req/paypal/2026-06-10-req-jssdk-v5-apm-jssdk.md`
> 设计：`docs/design/paypal/2026-06-10-design-be-jssdk-v5-apm-jssdk.md` + `...-fe-...`
> 计划：`docs/plans/paypal/2026-06-10-plan-jssdk-v5-apm-jssdk-v1.md`

- [x] **Task 1** — `config/constants.js`：新增 `NL_SHIPPING`（荷兰地址）并加入 `module.exports`
- [x] **Task 2** — 路由 `apm-jssdk.js`（GET 渲染 + create-order + capture-order；CN token；EUR 锁定；`payment_source.ideal`；`NL_SHIPPING`；规则 13 服务端返回完整体）
- [x] **Task 3** — 视图 `apm-jssdk.ejs`（iDEAL 说明条 + EUR Amount + `#ideal-mark` + `#ideal-btn` + 结果区）
- [x] **Task 4** — 前端 `apm-ideal.js`（Mark + Button `fundingSource: IDEAL`；createOrder/onApprove 规则 13；onCancel/onError）
- [x] **Task 5** — `app.js` 挂载（v5 区块 contact-module 之后）
- [ ] **Task 6** — ⏳ **Supabase INSERT 待用户手动执行** + 重启 demo-hub
- [ ] **Task 7** — QA + inspect/probe（启动 → 渲染 → 点击 → 跳转银行 → capture → 规则 13；7 项 inspect/probe 逐一核对 → 回填计划 Task 7 §6）

---

## 待启动（后续讨论）

- [x] PayPal JSSDK v6 — Tasks 12–24 全部完成（含 Task 20 ACDC Vault w/ Purchase，**2026-06-05**）；⏳ Task 20 Supabase INSERT 待用户手动执行
- [x] **Braintree server-sdk / Drop-in UI** — `/braintree/server-sdk/dropin-ui` **2026-06-12 完成**
  - 4 文件：`_factory.js`（clientTokenOptions + currency）、`dropin-ui.js`（路由）、`dropin-ui.ejs`、`public/js/.../dropin-ui.js`
  - 支付方式：信用卡 / PayPal checkout / Venmo / Apple Pay / Google Pay（Drop-in 全量）
  - USD/EUR 双币种各走正确 merchantAccountId（generate + sale 两处一致）
  - deviceData 收集 + 完整 transaction.sale 参数（billing/shipping/customer/descriptor）
  - 3DS：checkbox 控制，create 时 `threeDSecure: true`，requestPaymentMethod 时传 threeDSecureParameters
  - 结果展示：状态行 + JSON 响应块（#response-data）
  - 成功后 Pay Now → New Payment 按钮切换，点击 teardown+recreate 回到选择界面
- [x] **Braintree server-sdk / Hosted Fields** — **2026-06-18 完成**
  - 3 文件：`hosted-fields.js`（路由）、`hosted-fields.ejs`、`public/js/.../hosted-fields.js`
  - 3 字段（card number/expiry/CVV）+ 8 事件全打印 + inspect probe
  - 卡种 SVG 图标随 cardTypeChange 切换；Amex CVV label → CID，placeholder → 4 位
  - 3DS 可选开关（verifyCard + liabilityShift 决策；`challenge_required` 沙盒放行）
  - USD/EUR 双币种（BT-2）；New Payment reset 清空字段
- [x] **Braintree Drop-in 废弃横幅** — **2026-08-19 完成**（Part A，方向 1）
  - 背景：Braintree 官方通知 Drop-in SDK 2026-09-01 废弃、2027-09-01 不再支持，建议迁移到 braintree-web v3
  - 计划：`docs/plans/braintree/2026-08-19-plan-btjs-migration-v1.md`（已过 `/plan-eng-review`，scope 收窄为 Part A + B1）
  - `dropin-ui.ejs` + `dropin-vault-with-purchase.ejs` 顶部加 `.deprecation-banner`（琥珀色系）：死线文案 + 官方 v3 迁移链接 + 站内组件 demo 链接（Hosted Fields · PayPal）
  - 收款流程不受影响（横幅纯展示）
  - PayPal 站内链接指向 `/braintree/server-sdk/braintree-paypal`（B1 完成前会 404，符合预期）
- [x] **Braintree server-sdk / Drop-in Vault Return Buyer** — `/braintree/server-sdk/dropin-vault-return-buyer` **2026-08-21 代码完成**（Sonnet 实现，Opus 只写文档 + handover）
  - 需求/设计/计划/handover：`docs/req/braintree/2026-08-21-req-dropin-vault-return-buyer.md`、`docs/design/braintree/2026-08-21-design-{be,fe}-dropin-vault-return-buyer.md`、`docs/plans/braintree/2026-08-21-plan-dropin-vault-return-buyer-v1.md`、`docs/handover/braintree/2026-08-21-handover-dropin-vault-return-buyer.md`
  - 自定义路由（不用 `_factory.js`）：GET find-first + 降级生成 clientToken；POST transaction 复用 with-purchase 的 sale 参数构造
  - 全 5 种支付方式；Customer ID / 币种变更 reload；`storeInVaultOnSuccess` 自举闭环；v1 不含 3DS / Vault Manager
  - ⏳ **Supabase INSERT 待用户手动执行**（sort_order=5）+ 重启
  - ✅ **核心闭环 sandbox 测试通过**（2026-08-21，RB1–RB5：空状态降级、已存客户回显、已存/新增方式付款、自举闭环）
  - ✅ **交互行为测试通过**（2026-08-21，RB6/RB7：Customer ID 变更 reload、币种切换 reload）
  - ✅ **支付方式测试（部分）**（2026-08-21，RB8/RB11：Card/PayPal/Google Pay 新增方式 vault 成功）
    - ⚠️ **新发现**：Apple Pay / Google Pay 已存方式**不会**在 Drop-in 回显（推测因钱包类 vault 仅供 recurring/MIT，非 one-time 复用），已记入 `docs/debug-log.md`
  - ✅ **风险确认通过**（2026-08-21，RB12：多次新增方式支付同一张卡，Vault 无重复条目，`card.vaultCard` 无需改回 `false`）
  - ✅ **`payload.vaulted` 字段确认存在**（2026-08-21，PayPal 已存方式实测 `vaulted === true`）
  - ⏳ 剩余测试待跑：Venmo（无测试条件）、Apple Pay 新增方式（待线上环境）
- [ ] **Braintree server-sdk / Drop-in Auto-submit vs Manual-submit 对比 demo** — `/braintree/server-sdk/dropin-auto-vs-manual` **2026-08-22 代码完成（Sonnet），待浏览器实测 + Supabase INSERT**
  - 需求/设计/计划/handover：`docs/req/braintree/2026-08-22-req-dropin-auto-vs-manual.md`、`docs/design/braintree/2026-08-22-design-{fe,be}-dropin-auto-vs-manual.md`、`docs/plans/braintree/2026-08-22-plan-dropin-auto-vs-manual-v1.md`、`docs/handover/braintree/2026-08-22-handover-dropin-auto-vs-manual.md`
  - 同页左右两栏两个 live Drop-in：左 Manual（Pay 常显、永不自动送）/ 右 Auto（`paymentOptionSelected` 控按钮显隐 + `paymentMethodIsSelected` 控自动送）
  - 顶部共享控件（金额/币种/3DS）作用两栏；全量 6 种支付方式（未减配，冲突需实测确认）；后端复用工厂 `createBraintreeRoute`，`buildTransaction` 逐字同 dropin-ui
  - [x] Step1 路由 `dropin-auto-vs-manual.js`（工厂）/ Step2 挂载 `app.js` / Step3 EJS（风险横幅 + 共享控件 + 两栏 grid）/ Step4 前端 JS（`instances.manual/auto` 双实例 + `submitting[mode]` 防抖 + `isCardOption()` 占位判断）
  - [ ] Step5 ⏳ **Supabase INSERT 待用户手动执行**（sort_order=6，SQL 见 handover 文档）+ 重启
  - [ ] Step7 浏览器实测探针 1–6（🔴 探针2：两套 Apple Pay/Google Pay 同页初始化冲突；🔴 探针4：自动提交幂等防重复扣款；探针1：`paymentOptionSelected` 取值定型 `isCardOption()`，当前占位判断 `e.paymentOption === 'card'` 未实测；探针3/5/6：左栏延后取回 nonce / 同 clientToken 建两实例 / deviceData 隔离）
  - [ ] Step8 文档收尾（test-cases.md 用例、debug-log.md 探针结论）
- [ ] **Braintree server-sdk / Hosted Fields Vault (With Purchase)** — `/braintree/server-sdk/hosted-fields-vault-with-purchase` **2026-08-22 代码完成（Sonnet），待浏览器实测 + Supabase INSERT**
  - 需求/设计/计划/handover：`docs/req/braintree/2026-08-22-req-hosted-fields-vault-with-purchase.md`、`docs/design/braintree/2026-08-22-design-{fe,be}-hosted-fields-vault-with-purchase.md`、`docs/plans/braintree/2026-08-22-plan-hosted-fields-vault-with-purchase-v1.md`、`docs/handover/braintree/2026-08-22-handover-hosted-fields-vault-with-purchase.md`
  - 前端 = `hosted-fields` 三件套复制 + 2 控件：Save card 复选框（默认勾选，语义同 PayPal ACDC vault demo）+ Customer ID 输入框（`demo-cust-` + 后缀 `00001`，搬自 dropin-vault-with-purchase）
  - brainstorm 已确认：未勾选=普通扣款+置灰 Customer ID（不建 customer/不 vault）；3DS toggle 保留（与 vault 正交）；仅信用卡（无 PayPal/钱包分支）
  - 后端用工厂 `createBraintreeRoute`，`buildTransaction` 改 async + 按 `saveCard` 分流 + 先查后分流（`customer.find` 防 "Customer ID has already been taken"，同 dropin-vault-with-purchase）
  - [x] Step1 路由 `hosted-fields-vault-with-purchase.js`（工厂，async buildTransaction）/ Step2 挂载 `app.js` / Step3 EJS（Customer ID 输入框 + Save card 复选框）/ Step4 前端 JS（`getCustomerId()` + `syncCustomerIdEnabled()`）
  - [ ] Step5 ⏳ **Supabase INSERT 待用户手动执行**（sort_order=7，SQL 见 handover 文档）+ 重启
  - [ ] Step7 浏览器实测探针（勾选新/勾选已存/未勾选/3DS+vault 正交/空后缀/币种）+ Step8 文档收尾
- [ ] **Braintree server-sdk / Hosted Fields Vault (No Purchase)** — `/braintree/server-sdk/hosted-fields-vault-without-purchase` **2026-08-22 代码完成（Sonnet），待浏览器实测 + Supabase INSERT**
  - 需求/设计/计划/handover：`docs/req/braintree/2026-08-22-req-hosted-fields-vault-without-purchase.md`、`docs/design/braintree/2026-08-22-design-{fe,be}-hosted-fields-vault-without-purchase.md`、`docs/plans/braintree/2026-08-22-plan-hosted-fields-vault-without-purchase-v1.md`、`docs/handover/braintree/2026-08-22-handover-hosted-fields-vault-without-purchase.md`
  - 前端 = `hosted-fields` 三件套复制，**删金额 UI**、加 Customer ID 输入框（`demo-cust-` + 后缀 `00005`，始终启用无联动）、主按钮 `Save Card`/`Save Another`；**无 Save card 复选框**（存卡是唯一目的）
  - brainstorm 已确认：自定义 Router（不用 `_factory.js`，工厂只做 `transaction.sale`）；入库用 `paymentMethod.create` 顶层 `options.verifyCard:true`（不是 `storeInVaultOnSuccess`）；不下单；find-first 新客户；3DS toggle 保留（与卡验证正交）；仅信用卡
  - [x] Step1 路由 `hosted-fields-vault-without-purchase.js`（自定义 Router，`POST /vault` 走 find-first + `paymentMethod.create`）/ Step2 挂载 `app.js` / Step3 EJS（无金额 UI + Customer ID 输入框）/ Step4 前端 JS（`getCustomerId()` + `VERIFICATION_AMOUNT` 常量喂 3DS）
  - [ ] Step5 ⏳ **Supabase INSERT 待用户手动执行**（sort_order=8，SQL 见 handover 文档）+ 重启
  - [ ] Step7 浏览器实测探针（新 id / 已存 id / 验证失败卡 / 3DS / 空后缀 / 币种）+ Step8 文档收尾
- [ ] **Braintree braintree-web v3 组件 demo（B1 PayPal）** — 下一步要做
  - 计划：`docs/plans/braintree/2026-08-19-plan-btjs-migration-v1.md` Part B1 + `## GSTACK REVIEW REPORT` 的 Implementation Tasks
  - 路由 `routes/braintree/server-sdk/braintree-paypal.js`（`PayPalAccount` 分支 + BT-6 买家联系方式覆盖）
  - 视图 `braintree-paypal.ejs`（`client` + `paypal-checkout` + `data-collector`；**不硬编 PayPal JS SDK script**，由 `loadPayPalSDK()` 动态加载）
  - 前端 `public/js/braintree/server-sdk/braintree-paypal.js`（`paypalCheckout.create` → `loadPayPalSDK` → `paypal.Buttons`；埋 `inspect()`；UI 辅助函数自拷一份，不抽共享文件）
  - 探针实测 `tokenizePayment` payload 结构，校正 BT-6 映射后记入 `docs/debug-log.md`
  - `app.js` 挂载 + Supabase 插 1 行 + DESIGN.md 色值检查 + `routes/braintree/CLAUDE.md` 更新 BT-3/BT-6 注记 + `docs/test-cases.md` 补用例
  - 芬兰合规微调（Part D）：Drop-in `paymentOptionPriority` 里 `paypalCredit` 移到非信用类之后
- [ ] **Braintree braintree-web v3 组件 demo（B2/B3/B4，后续独立 follow-up）** — 本轮不做
  - B2 Venmo：`braintree.venmo.create` + 自建按钮；BT-7 `descriptor.name` ≤22 字符
  - B3 Apple Pay：`braintree.applePay.create` + 自建 `ApplePaySession`；`applePaySessionVersion` 改由 `new ApplePaySession(version)` 控制（组件版不再是 create 参数，BT-4 需重写）；域名需 `bt.cwen5.com`
  - B4 Google Pay：`braintree.googlePayment.create` + Google `paymentsClient`
  - 理由（2026-08-19 `/plan-eng-review` Step 0）：Apple Pay / Google Pay 依赖真实设备与域名环境，实测成本高；拆成独立 issue 逐个做，避免一次性 ~14 文件的大改
- [ ] Braintree GraphQL — 产品待定
- [ ] Stripe stripe-js — 产品待定
- [ ] Adyen Web Components — 产品待定
- [ ] admin-console — 需求讨论
- [ ] store-fashion — 需求讨论

---

## 已完成

- [x] 需求讨论（/office-hours）→ `docs/req/2026-05-15-req-demo-hub.md`
- [x] JSSDK v5 产品清单确认 → `docs/req/paypal/2026-05-15-req-jssdk-v5.md`
- [x] 路由三层结构设计 → `docs/design/2026-05-15-design-be-routing.md`
- [x] UI/UX 设计（Dark OLED，双主题，响应式）→ `DESIGN.md`
- [x] Supabase 多 schema 数据库设计 → `docs/design/2026-05-15-design-db-supabase.md`（全局）
- [x] JSSDK v5 实现计划 → `docs/plans/paypal/2026-05-15-plan-jssdk-v5-v1.md`
- [x] CEO Review + Eng Review + Design Review → 计划全部 CLEAR
- [x] 全栈实现：CSS + EJS partials + 首页 + 14 个路由 + 工厂函数
- [x] EJS/JS 分离重构：`window.DEMO` 模式，静态 JS 文件复用
- [x] Supabase 建表 + seed 数据已执行
- [x] 生产 gateway 架构（`server.js`）
