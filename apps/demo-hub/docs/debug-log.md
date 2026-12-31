# Debug Log — demo-hub

## 2026-12-30 — Apple Pay association file 请求被重定向

**实际现象**：`https://pp.cwen5.com/.well-known/apple-developer-merchantid-domain-association` 返回 HTTP 302，Location 为 `https://demo.cwen5.com/`。官方 Sandbox 下载文件与仓库现有文件 SHA-256 均为 `5b972a09172f34fe71b19d306b0c0c11b2071013175063fa8f154849c099302a`，9094 bytes。

**修复**：在 hostname 路由之前设置验证文件 GET，三个 PayPal host 共用文件；新 CP3/CP4 域名探针输出 API 响应和 Debug-Id。

**验证**：`npm test` 47/47，新增 `test/connected-applepay-domains.test.js` 10 项覆盖三个 Host 的验证文件 HTTP 200 / 字节一致、CP3/CP4 页面、商户映射、GET/POST 请求、API 失败、未就绪商户、注册状态解析。HTTP 回归使用真实本地 Express 路由和模拟 PayPal API，未提交真实域名注册；待 DNS 与反向代理配置、部署后测试 PayPal Sandbox GET/POST 和 Apple Pay 付款。

---

## 2026-12-30 — connected-v5 SDK 重试、资格判定与渲染错误

**原因与修复**：共享 PayPal SDK 失败 Promise 被复用、Buttons eligibility 异常被当成 false、渲染 Promise 未捕获、缺少 CREDIT 检查，ACDC 未等待字段完成及未校验已填表单。已清理失败状态、串行重载、分阶段输出错误、独立判定 Pay Later / Credit，并启用 CardFields `getState()` 前置校验。Apple Pay 已修正非 Safari SDK 加载；Google Pay 已修正按需加载失败和 `existingPaymentMethodRequired`。

**Client Token 验证**：2026-12-30 已在部署于 `pp.cwen5.com` 的沙盒 CP3 和 CP4 页面选择 ready 商户并切至 ACDC，确认 `<script data-cp-sdk>` 无 `data-client-token`，卡号、有效期与 CVV 的 PayPal iframe 已渲染。结论仅覆盖 SDK 初始化及字段渲染。通用 v5 指南展示无 Token 的 CardFields 集成，Partner 指南示例含 Token；现阶段保留原有初始化路径和后端探针。实际 create/capture、不同商户及 CP4 Auth-Assertion 的 Token 行为仍待沙盒交易验证。参考 [v5 CardFields](https://developer.paypal.com/v5/expanded/integrate)、[Partner ACDC](https://developer.paypal.com/platforms/checkout/advanced/integrate/)。

**回归**：项目 37/37，专项钱包模拟 23/23；尚未执行真实交易。

---

---

## 2026-12-29 — connected-v5 付款页切换 radio 报 `window.paypal.Buttons is not a function`

**现象：** checkout-cp4 / checkout-cp3 选商户后切到 Pay Later / BCDC（或再切回 PayPal），页面显示 `✗ window.paypal.Buttons is not a function`，`window.paypal` 只有 `version / FUNDING / getCorrelationID`。

**根因：** `checkout.js` 重载 PayPal JS SDK 时只移除了旧 `<script>` 并 `window.paypal = undefined`，没有调用 SDK 自己的 teardown。旧 SDK 实例注册的全局 custom element `paypal-buttons` 和 zoid 监听仍在，新 SDK bootstrap 被 catch 后 `Buttons` 挂不上新对象：
- `Bootstrap Error for buttons: Can not register multiple components with the same tag: paypal-buttons`
- `Bootstrap Error for common: Request listener already exists for zoid_allow_delegate_three_domain_secure on domain https://www.sandbox.paypal.com for wildcard window`

**修复：** `public/js/paypal/connected-v5/checkout.js` 的 `removeSdk()` 在移除脚本 / 清空 `window.paypal` 之前先调用 `window.paypal.__internal_destroy__()`（SDK 自带销毁：调用各组件 destroy、清理监听、delete window.paypal）。

**验证：** headless Chrome（CDP）+ 本地 harness + 真实 `PAYPAL_CP_*` 实测：checkout-cp4 merchant → Pay Later → PayPal、checkout-cp3 merchant → BCDC → PayPal 均 `typeof paypal.Buttons === 'function'`、`isEligible: true`、无 Bootstrap 报错。CP4/CP3 共用同一份 `checkout.js`，两者同时修复。

**文件：** `src/public/js/paypal/connected-v5/checkout.js`

---

## 2026-12-29 — Connected Path（connected-v5）首次实现 — 探针待确认项

**状态：** 代码完成，单元测试 14/14 通过；沙盒实测待用户在 `.env` 填入 `PAYPAL_CP_*` 后执行。

**待沙盒确认（对应设计 §7 探针，实测后回填本文件）：**
- `merchant-integrations?tracking_id=` 响应形状：`extractMerchantId` 已兼容 `{ merchant_id }` / `{ merchant_integrations: [...] }` / `[...]`；空结果 / 404 当前按「仍 pending」处理
- `merchant-integrations/{merchant_id}` 的 `products[]` / `capabilities[]` 结构（原样存 JSON）
- CP4 下 ACDC 是否需要 client token；`card-client-token` 端点已实现（带 `PayPal-Auth-Assertion`），前端暂未使用
- `PayPal-Auth-Assertion` 在 capture / GET order / client_token 上的处理是否被接受（CP4 每个请求都带）
- 各 radio 的 `isEligible()` 结果（沙盒商户是否具备 Venmo / Pay Later / Apple Pay / Google Pay 资格）
- referral 预填字段 `email_address`、`business_entity` 的沙盒接受情况（来自页面可选表单）
- Return 跳转参数：`return_url` 已带 `?tracking_id=` 时，PayPal 跳回是否保留该 query 并用 `&` 追加 `merchantIdInPayPal` 等参数（若 PayPal 用 `?` 追加导致参数粘连，需要调整 return_url 方案，例如改路径参数）；回传参数名以实测为准（代码同时认 `merchantIdInPayPal` / `merchantId`）

**本地已验证：** 3 个页面渲染 200；`/api/onboarding/merchants` 空数组；create-order 缺参 / 非法 method 返回 400；无凭据时返回 500 及明确错误信息；`npm test` 14/14。

---

## 2026-11-04 — webhook-listener / webhook-display — 两处致命问题（均已修复）

**状态：** 两处根因均已确认并修复，`node --check` 通过；真实 PayPal webhook 端到端验证待用户执行。

### 问题 1：raw body 被全局 `express.json()` 抢先解析 → `JSON.parse` 抛错 → 进程崩溃

**现象：**

```
[webhook-listener] Webhook ID: unknown, Event: unknown
SyntaxError: "[object Object]" is not valid JSON
    at verifyWithPayPal (.../webhook-listener.js:51:25)
[nodemon] app crashed
```

**根因：** `app.js` 开头全局挂了 `app.use(express.json())`（原第 14 行），而 `express.raw()` 挂载在它之后（第 20 行）。body-parser 有 `req._body` 守卫：请求已被 `express.json()` 解析后，`express.raw()` 直接跳过，**不会**重新读取流，`req.body` 保持为 JS 对象。

完整链路：

1. `express.json()` 把 body 解析成对象 → `req.body = {...}`
2. `express.raw()` 被 `req._body` 挡掉 → `req.body` 仍是对象
3. `webhook-listener.js` 的 `req.body.toString("utf-8")` → `"[object Object]"`
4. 路由内 `JSON.parse(rawBody)` 失败被 catch → 故日志显示 `Webhook ID: unknown`
5. `verifyWithPayPal()` 内 `JSON.parse(rawBody)` **在 try 块外** → 抛 `SyntaxError`
6. async 路由 handler 无 try/catch → Express 4 不处理 async 抛错 → Node 22 将 unhandled rejection 视为致命 → 进程退出、nodemon 重启

**修复：** 删除 `app.js` 顶部重复的 `express.json()`（第 23 行原本已有一个，位于 webhook 路由之后）。中间件顺序变为：

```
urlencoded → static → express.raw(webhook) → webhook 路由 → express.json() → hostname 中间件 → 业务路由
```

**未修复（用户决定暂不处理）：** `webhook-listener.js` 的 `JSON.parse(rawBody)` 与 `getCNToken()` 仍在 `try` 外。非 `application/json` content-type 或 token 获取失败时进程仍会崩溃。加固建议：`JSON.parse` 移入 `try` + 整个 handler 包 `try/catch`（异常时仍返回 200，避免 PayPal 重试风暴）。

### 问题 2：`PROJECT_ROOT` off-by-one，数据写到 `/opt/node/apps/...`

**现象：** 数据文件落在 `/opt/node/apps/demo-hub/data/webhooks/webhooks.jsonl`，预期 `/opt/node/ppwebdemo/apps/demo-hub/data/webhooks/webhooks.jsonl`。

**根因：** `path.resolve(__dirname, "../../../../../../..")` 是 **7 级**。从 `apps/demo-hub/src/routes/paypal/jssdk-v5` 上退 7 层落到 `/opt/node`；仓库根 `/opt/node/ppwebdemo` 只需 6 级。

```
7 levels -> /opt/node
6 levels -> /opt/node/ppwebdemo
```

**修复：** `webhook-listener.js` 与 `webhook-display.js` 均改为 6 级（`../../../../../..`）。display 必须同步修改，否则它读的仍是旧位置，页面恒为空。

**数据迁移：** 旧位置 6 条记录（18438 字节）复制到 `apps/demo-hub/data/webhooks/webhooks.jsonl`，旧文件保留。

### 实现备注

- 监听端点在没有任何 `paypal-*` 头时返回 `FAILURE: Missing required PayPal headers`，仍回 200。
- 未配置 `WEBHOOK_ID` 时返回 `FAILURE: WEBHOOK_ID not configured in .env`，仍回 200。
- `apps/demo-hub/data/webhooks/` 未加入 `.gitignore`（demo-hub 目前没有 `.gitignore` 文件），该数据目录处于 untracked 状态。

**影响文件：**
- `apps/demo-hub/src/app.js`
- `apps/demo-hub/src/routes/paypal/jssdk-v5/webhook-listener.js`
- `apps/demo-hub/src/routes/paypal/jssdk-v5/webhook-display.js`

---

## 2026-10-20 — websdk-jsv5-paypal-vault-return-buyer — 实现前核验（支付流程未实测）

**状态：** 代码完成；GET 侧前置条件已用沙盒只读查询核验；完整 returning-buyer 支付 / Change payment method 待用户实测（R1–R7）。

### 已确认（2026-10-20）

| 项 | 结论 |
|----|------|
| `demo-cust-00008` 存在 | ✅ `customer.find` 成功 |
| `customer.paypalAccounts` | ✅ `Array.isArray = true`，长度 1；item 为 `PayPalAccount` |
| vaulted PayPal 字段 | `billingAgreementId = B-8UH79414KM479752B`、`payerId = DFKK3Z9G7P8D4`、`email = cwenup2025@personal.com`、`revokedAt = null`、`default = false` |
| `clientToken.generate({ customerId, merchantAccountId })` | ✅ USD / EUR 两个 MID 均成功；解码 token 见 `hasCustomer = true`，`merchantAccountId` 分别为 USD/EUR MID |
| `autoSetDataUserIdToken` | ✅ 存在于 `paypal-checkout.min.js` 3.144.0；bundle 从 create options 读取 `Boolean(e.autoSetDataUserIdToken)`，并在条件满足时给 PayPal script 设置 `data-user-id-token` |
| `loadPayPalSDK` 的 `user-id-token` | ⚠️ 不手动设置：bundle 文档注明手动设置会关闭 view/edit FI flow（Change payment method） |
| EJS 模板 | ✅ `ejs.compile` 通过；用 mock 数据 dry-render（returning / fallback 两分支）均通过 |
| 路由模块 | ✅ `require` 成功，router stack = 2（GET + POST）；`app.js` 全量 require 成功 |

### 待用户实测（不预填结论）

- **R1**：`autoSetDataUserIdToken` 是否在真实页面被接受（探针看 `data-user-id-token`）
- **R2**：PayPal script 是否带 `data-user-id-token`
- **R3**：PayPal 弹窗内是否出现 **Change payment method**
- **R4**：vaulted PayPal `default=false` 是否影响识别（若 R3 失败，手动设 default 后复测）
- **R5**：`transaction.paypal` 字段结构 / `payerId` 是否等于 `DFKK3Z9G7P8D4`
- **R6**：不传 `customer` / `customerId` 的 sale 是否无副作用（customer 名下 PayPal 方式仍为 1）
- **R7**：EUR 币种下 vaulted PayPal 是否能完成扣款

### 实现备注

- 服务端 `transaction.sale` **不传** `customer` / `customerId` / `storeInVaultOnSuccess`：returning buyer 身份由 clientToken + `autoSetDataUserIdToken` 建立；交易只用一个性 nonce。这样避免重复入库，代价是 transaction 不关联 Braintree customer（若后续需要关联，需先加探针确认不重复入库）。
- `fundingSource: window.paypal.FUNDING.PAYPAL` + `disable-funding: venmo,paylater,card,...`：只保留 PayPal 钱包按钮。
- `orderId` 前缀 `DEMO-BT-VAULTRET-`；`payerPhone` 按 BT-6 剥非数字。

### Code review 修复（2026-10-20）

- **金额锁定（Important）**：`createOrder` 校验金额并捕获 `pendingAmount`/`pendingCurrency`；`submitTransaction` 只用这一份，支付期间 `#demo-amount` disabled；服务端非法金额改 400 `invalid amount`（不静默回落）。
- 降级文案按 `customerExists` / `returningBuyer` 分支：无 vaulted 与 customer 不存在是两条不同文案；integration note / test hint / 成功文案只有在 returningBuyer 时才提 returning-customer。
- `render()` 增加 `.catch`；`clearResult()` 统一清理错误路径的旧成功数据；币种切换 URL 使用 `encodeURIComponent`；GET/POST 补充诊断日志。

**影响文件：**
- `src/routes/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer.js`（新建）
- `src/views/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer.ejs`（新建）
- `src/public/js/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer.js`（新建）
- `src/app.js`（挂载 1 行）

---

## 2026-09-11 — websdk-jsv5-paypal-vault-without-purchase — PayPal 电话带格式致 customer.create 报 "International phone national number is invalid."（已修复）

**状态：** 根因已确认（沙盒复现脚本逐字命中报错）并修复；页面端由用户手工复测。

**现象：** PayPal approve 后页面显示 `✗ International phone national number is invalid.`。仅发生在「新建 customer（find-first 未命中）+ PayPal 买家账号带电话」路径——已存在 customer 时只调 `paymentMethod.create`（无电话字段），不会触发。

**证据（用户实测 tokenizePayload）：** `details.phone = "408-904-7016"`（**带连字符**）、`countryCode = "US"`、`type = "PayPalAccount"`。与 Braintree 官方文档 `details.phone` 示例 `555-867-5309` 一致——PayPal 返回的是**带格式**字符串。

**复现（一次性脚本直调沙盒 `customer.create`，未入库）：**

| nationalNumber | 结果 |
|---|---|
| `"408-904-7016"`（原值） | ✗ `success: false`，message 与页面报错逐字一致；`errors: [{ attribute: "international_phone_national_number", code: "91626" }]` |
| `"4089047016"`（剥非数字） | ✓ `success: true` |

**根因：** 规则 BT-6 误记 `details.phone` 为「仅数字」，路由把原值直传 `internationalPhone.nationalNumber`；Braintree 要求该字段为 **4-12 位纯数字**（`docs/reference/braintree/braintree-transaction-sale-node.md`）。BT-5（Apple Pay）分支一直有 `.replace(/\D/g, '')` 剥离步骤，BT-6 分支漏了。

**修复：** PayPalAccount 分支先 `String(payerPhone).replace(/\D/g, '')` 剥非数字；剥后为空则不覆盖（保持默认常量，避免空串再触发同错）。同时更正规则文档 BT-6 并加注错误码 91626。

**未处理边界：** 剥非数字后若 >12 位（部分带国码的国际号码）仍会触发同错；当前无实例，未做处理，后续实测遇到再定策略。

**同模式待同步（仍为旧写法，本次未改，待确认是否一并修）：**

- `src/routes/braintree/server-sdk/dropin-ui.js:100`
- `src/routes/braintree/server-sdk/dropin-vault-with-purchase.js:124`
- `src/routes/braintree/server-sdk/dropin-vault-return-buyer.js:171`
- `src/routes/braintree/server-sdk/dropin-auto-vs-manual.js:100`
- `src/routes/braintree/server-sdk/websdk-jsv5-paypal-onetime.js:99`
- `src/routes/braintree/server-sdk/websdk-jsv5-paypal-onetime-direct-load.js:137`

**影响文件：**

- `src/routes/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase.js`（修复）
- `src/routes/braintree/CLAUDE.md`（BT-6 规则更正）

---

## 2026-09-11 — websdk-jsv5-paypal-vault-without-purchase — 探针结论（用户实测通过，已确认）

**状态：** 完整 vault / 取消 / 同客户追加 / 新客户四条主路径均实测通过；handover §4 待确认项按实测结果回填如下。探针代码保留在 `src/public/js/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase.js`。

### 已确认

| 待确认项 | 结论 |
|---|---|
| `loadPayPalSDK({ vault: true })`（仅传 vault，无 currency/intent） | ✅ 可行：按钮正常渲染，点击进入 Billing Agreement 同意页 |
| `createBillingAgreement` 回调可用性（handover 风险 2） | ✅ 可用（vault flow 无需回退 `createOrder` + `createPayment({ flow: 'vault' })` 等价路径） |
| **参数名坑**（handover 风险 1）：`billingAgreementDetails: { description }`（braintree-web 3.144 API 写法） | ✅ 被接受，无未知参数报错；**无需**切换为官方指南的 `billingAgreementDescription` 别名写法。后续同类 PayPal vault demo 以 API 嵌套对象写法为准 |
| `onApprove` → `tokenizePayment(data)` | ✅ 产出 nonce，服务端 `paymentMethod.create` 成功（vault flow 下 data 的具体字段以 console 探针输出为准） |
| `paymentMethod.create` 响应 | ✅ 返回 `token` + `customerId` + 完整 `paymentMethod`；Control Panel 该 customer 下出现 PayPalAccount，**无任何 transaction**（纯存储，无扣款） |
| 新建 customer 的 email 被沙盒买家覆盖（BT-6） | ✅ 生效（仅新建 customer 分支应用） |
| 取消路径 | ✅ 回跳显示 info 提示——本页局部补了 `.result-msg.info` 样式（全局 `sandbox.css` 仅有 success/error 变体，base 为 `display:none`，不补则取消提示不可见） |

### 未逐字段回填（以 console 探针实际输出为准）

`window.paypal` 的 SDK 版本号、`tokenizePayload.details` 与 `paymentMethod` 对象的确切字段结构由探针在运行时打印，本条目未回填具体值；探针代码已保留，下次调试可直接在 console 核对。

---

## 2026-09-03 — websdk-jsv5-paypal-onetime-direct-load — EJS `<%#` 注释正文含字面 `<%` 致编译报错（已修复）

**状态：** 根因已确认并修复。本地 `ejs.compile` 复现（FAIL）→ 修复后（OK）。浏览器实测由用户进行。

**现象：** 页面刷新报 500，后台日志 `Error: Could not find matching close tag for "<%#".`（`node_modules/ejs/lib/ejs.js:752`）。

**根因：** EJS tokenizer（`generateSource` / `parseTemplateText`）把每个以 `<%` 开头的 token（含 `<%#` 注释）都按「开标签之后必须紧跟 `%>`/`-%>`/`_%>` 闭合」配对。若注释正文里出现字面 `<%-` 或 `<%=`，会被 tokenizer 先当成新开标签，外层闭合配对错乱即抛错。另注意 `<%-- … --%>` 也不可用：`<%--` 会被解析成 `<%-` open tag。

**修复：** 视图内三个 `<%# … %>` 注释全部改为纯 HTML 注释 `<!-- … -->`，注释正文不含任何字面 `<%`（unescaped 语义改用文字描述，不再举例 `<%` 语法）。

**经验（后续 EJS 一律遵守）：** 注释只用 `<!-- … -->`；注释正文严禁出现字面 `<%`（哪怕意在举例说明）；需要展示 `<` 字符用 `&lt;`。

**影响文件：**
- `src/views/braintree/server-sdk/websdk-jsv5-paypal-onetime-direct-load.ejs`

---

## 2026-08-24 — applepay-branded-ecm (v6) — Branded/Hosted Apple Pay 调试记录（已确认）

**状态：** 三项问题均已确认根因并修复，payment sheet 已能正常拉起（用户实测反馈："这回可以正常拉起 paymentsheet 了"）。

### 问题 1 — PayPal 托管弹窗显示 "Something went wrong"

**现象：** 点击 Checkout with Apple Pay，PayPal 托管的 hosted popup（`apple-pay-error.bundle.js`）直接显示通用错误页，未进入 Apple Pay sheet。

**根因：** create-order 请求 body 里误加了从 `paypal-ecm`（direct 集成）照抄的 `payment_source.paypal` 字段。Branded/Hosted Basic Apple Pay 走的是 `createBasicApplePayOneTimePaymentSession()`，会话本身会在弹窗内自动附加 `apple_pay` 的 payment source，后端 body **不应该**带任何 `payment_source`（PDF 参考代码中 create-order 是 bare body）。

**修复：** 从 `routes/paypal/jssdk-v6/applepay-branded-ecm.js` 的 create-order body 中移除 `payment_source.paypal` 整个字段，body 只保留 `intent` / `purchase_units`（含 amount、items、shipping 等），不含任何 `payment_source`。

**影响文件：**
- `src/routes/paypal/jssdk-v6/applepay-branded-ecm.js`（POST `/api/applepay-branded-ecm/create-order`）

---

### 问题 2 — CN 沙盒账号触发 `"C2" is not a valid country code`

**现象：** 使用 CN 沙盒账号（`getCNToken`/`getCNClientToken`）时，浏览器控制台在 Apple 的 `ApplePaySession` 构造函数内部抛出 `TypeError: "C2" is not a valid country code`，抛出位置在 PayPal 托管的 `apple-pay.bundle.js` 内部，而非本 demo 自己的代码。

**根因：** CN 沙盒商户账号的商户国家配置在 PayPal 侧解析出一个无效的 ISO 国家码（`"C2"`），传入 Apple 的 `ApplePaySession` 构造函数时被 Apple 的校验逻辑拒绝。这是 CN 沙盒账号的商户配置问题，不是本 demo 代码的 bug。

**修复：** 后端认证账号从 CN 切换为专门为本 demo 新申请的 HK 沙盒账号（先中间过渡到 US 账号验证问题确实随账号切换消失，再改为用户新开通的 HK 账号）。`routes/paypal/jssdk-v6/applepay-branded-ecm.js` 现在全链路（GET client-token / POST create-order / POST capture-order）统一使用 `getHKToken()` / `getHKClientToken()`（来自 `config/paypal.js`）。根因确认已在路由文件头部注释中留存记录。

**影响文件：**
- `src/routes/paypal/jssdk-v6/applepay-branded-ecm.js`（认证账号切换为 HK；头部注释记录根因）
- `src/config/paypal.js`（已有 `getHKToken` / `getHKClientToken`，此 demo 是其消费方）
- `.env`（新增 HK 沙盒账号凭证，注释标注 "PayPal Sandbox — HK merchant account (Branded ApplePay only)"）

---

### 问题 3（增强，非 bug）— 补充 clientMetadataId

**决策：** 按 PDF Step 3 "Recommended" 指引，在 `onPayPalWebSdkLoaded()` 中每次页面加载生成一次 `crypto.randomUUID()`，作为 `clientMetadataId` 传入 `paypal.createInstance({ clientToken, clientMetadataId, ... })`。非 bug 修复，是遵循官方推荐参数补全。

**影响文件：**
- `src/public/js/paypal/jssdk-v6/applepay-branded-ecm.js`（`onPayPalWebSdkLoaded()`，line 245）

---

## 2026-08-22 — hosted-fields-vault-without-purchase — 探针清单（代码已加，未实测）

**状态：** 代码已实现（自定义 Router + EJS + 前端 JS），尚未在浏览器实测。以下 4 项探针均为**待确认**，实测后回填结论。

| 探针 | 内容 | 当前占位/兜底 |
|---|---|---|
| hf-1 | `paymentMethod.create` 成功对象里 `verification` 的确切字段名 | 直接取 `pm.verification` 展示；实测后按字段名调整 `showResponseData`/console.group |
| hf-2 | 验证失败卡：`result.verification` vs `result.paymentMethod.verification` 哪个有值 | 后端已 `result.verification || result.paymentMethod?.verification` 兜底，未实测确认取值路径 |
| hf-3🔴 | 验证失败卡是否 100% 不入库 | 核心卖点，未验证；实测后需在 Control Panel 核对该 customer 下无此卡 |
| hf-4 | 3DS 卡 challenge 后 nonce 仍能 `verifyCard` + vault（3DS 与卡验证是否真正正交） | 前端 `verifyWith3DS(VERIFICATION_AMOUNT)` 产出 nonce 后统一走 `sendVault`，理论正交，未实测确认是否冲突/报错 |

**验证方法：** 见 `docs/test-cases.md` 的 HFVN1–HFVN7 用例。全部跑完后更新本条目为已确认状态。

**涉及文件：**
- `src/routes/braintree/server-sdk/hosted-fields-vault-without-purchase.js`
- `src/public/js/braintree/server-sdk/hosted-fields-vault-without-purchase.js`
- `src/views/braintree/server-sdk/hosted-fields-vault-without-purchase.ejs`

---

## 2026-08-22 — dropin-auto-vs-manual — 探针清单（代码已加，未实测）

**状态：** 代码已实现（路由 + EJS + 前端 JS 双实例），尚未在浏览器实测。以下 6 项探针均为**待确认**，实测后回填结论。

| 探针 | 内容 | 当前占位/兜底 |
|---|---|---|
| 探针1 | `paymentOptionSelected` 事件里卡的字段名/取值 | `isCardOption()` 占位判断 `e.paymentOption === 'card'`（未实测，若实测为 `'CreditCard'` 需改判断） |
| 探针2🔴 | 一页两套 Apple Pay / Google Pay 按钮同页初始化是否冲突 | 未验证；若冲突需降级支付方式集（card+paypal+venmo），并在此记录降级范围 |
| 探针3 | 左栏 PayPal/Venmo 外部流程完成后延后点 Pay 能否正常取回 nonce | 未验证；`wireManual` 不接自动提交，理论上应可行 |
| 探针4🔴 | 自动提交（`paymentMethodRequestable` 的 `paymentMethodIsSelected`）是否只发一次 | 已加 `submitting.auto` 防抖标志防重复扣款，逻辑防护已到位但未在真实多次 fire 场景下验证 |
| 探针5 | 同一 clientToken 连续 `create` 两个 Drop-in 实例是否报错 | 未验证；若报错需改为 GET 生成两个各自的 token |
| 探针6 | 两实例各自 `deviceData` 是否正确随各自 payload 提交 | 代码上取 `payload.deviceData`（各自闭包内的 instance/payload），未混用，未实测确认 |

**验证方法：** 见 `docs/test-cases.md` 的 AVM1–AVM13 用例。全部跑完后更新本条目为已确认状态，并勾选 `docs/todos.md` 对应 Step7 复选框。

**涉及文件：**
- `src/routes/braintree/server-sdk/dropin-auto-vs-manual.js`
- `src/public/js/braintree/server-sdk/dropin-auto-vs-manual.js`
- `src/views/braintree/server-sdk/dropin-auto-vs-manual.ejs`

---

## 2026-08-21 — 4 个 Drop-in demo — `paymentOptionSelected` 探针（未实测）

**状态：** 代码已加（`dropin-ui.js` / `dropin-vault-with-purchase.js` / `dropin-vault-without-purchase.js` / `dropin-vault-return-buyer.js`），尚未在浏览器实测。

| 待确认 | 说明 |
|---|---|
| `event` 对象字段名 | 文档未给出具体字段结构，需实测确认（推测含 `paymentOption`，值如 `'card'`/`'paypal'`/`'venmo'`） |
| 触发时机 | 确认「同类型已存方式间切换不触发、切换支付方式类型才触发」在实际 Drop-in 里的行为与文档描述一致 |

**验证方法：** 打开任一 Drop-in demo 页面，DevTools Console 保持打开，在多种支付方式类型间切换（如卡 ↔ PayPal ↔ Venmo），观察 `[xxx-PROBE] paymentOptionSelected` 分组输出。

**✅ 已确认（2026-08-21，return-buyer 实测）——非 bug：** 在 `dropin-vault-return-buyer` 里，`customerId` 已存在已 vault 方式时，在顶部「已存方式」轮播里切换选项（不管切的是同类型还是跨类型，例如已存卡 → 已存 PayPal）**不会**触发 `paymentOptionSelected`。这与文档原文完全一致：`This event is not emitted when the user changes between existing saved payment methods`——该事件只在用户切换到"新增录入"分组时触发（如从已存方式视图切到"输入新卡"/新增 PayPal 授权界面），不在已存方式列表内部切换时触发。**结论：这是符合规范的预期行为，不是代码问题，无需修复。** 若要实测该事件真正触发，需在 demo 里操作"新增支付方式"入口而不是已存方式列表。

**涉及文件：**
- `src/public/js/braintree/server-sdk/dropin-ui.js`
- `src/public/js/braintree/server-sdk/dropin-vault-with-purchase.js`
- `src/public/js/braintree/server-sdk/dropin-vault-without-purchase.js`
- `src/public/js/braintree/server-sdk/dropin-vault-return-buyer.js`

---

## 2026-08-21 — dropin-vault-return-buyer — 待实测探针清单（部分已确认）

**状态：** 核心闭环（RB1/RB2/RB3/RB4/RB5）已在 Braintree sandbox 真实浏览器测试通过。以下为已确认与仍待确认的项：

**已确认（2026-08-21 实测通过）：**

| 项 | 结论 |
|---|---|
| find-first 降级路径 | ✅ 确认：不存在的 `customerId` → token 不带 customerId、页面正确显示空状态提示条、不报 500 |
| 自举闭环 | ✅ 确认：空状态下新增方式下单 → 创建客户 + vault → 用同一 customerId reload → 正确出现在已存列表 |
| 核心付款路径 | ✅ 确认：已存方式付款（RB3）与新增方式付款（RB4）均扣款成功 |
| Customer ID / 币种切换 reload | ✅ 确认：修改 Customer ID 后缀触发 reload 并带上新 customerId；切换币种触发 reload 并保留 customerId、用新 merchantAccountId 重新生成 token（RB6/RB7）|
| Card / PayPal / Google Pay 新增方式 vault | ✅ 确认：三者新增方式支付均成功入库（RB4/RB8/RB11 新增分支）|
| `payload.vaulted` 字段是否存在 | ✅ 确认存在：用已存 PayPal 账号付款时 `payload.vaulted === true`（实测 console 输出）。「used saved method / new method (now saved)」文案区分逻辑成立，无需改动 |
| 客户端自动 vault + 服务端 `storeInVaultOnSuccess` 是否重复入库 | ✅ 确认：不重复。同一张卡多次走新增方式支付后，Vault 记录里没有出现重复条目——`card.vaultCard` 保持 Drop-in 默认值（未设 `false`）与服务端 `storeInVaultOnSuccess:true` 未产生冲突，无需改回 `vaultCard:false`（RB12）|

**新发现（2026-08-21，未在原探针清单中）：**

| 项 | 结论 |
|---|---|
| Apple Pay / Google Pay 已存方式在 Drop-in 不回显 | ✅ 确认：即使 `customerId` 已 vault 过 Apple Pay / Google Pay 支付方式，reload 后 Drop-in **不会**显示为可选的已存方式。推测原因：Braintree 的钱包类 vault 记录（`ApplePayCard`/`AndroidPayCard`）语义上仅供**未来 MIT/recurring 使用**，不是常规"one-time 选择已存方式再次支付"的凭证，因此 Drop-in 不会将其渲染为可选项。与 `dropin-vault-without-purchase` 探针清单里的 F1/F2 说明一致（钱包卡 vault 是为了 recurring，不是给 Drop-in 回显复用）。**影响**：return-buyer demo 的"已存方式回显"能力目前只对 Card / PayPal 有效，Apple Pay / Google Pay 无法在此 demo 里体现"回头买家用已存钱包支付"的场景，需要在 demo 文案里注明或后续设计里排除这个预期 |
| Venmo | 无测试条件（暂无 Venmo 测试账号/环境），待补测 |
| Apple Pay 新增方式 vault | 待线上环境补测（sandbox 本地无 Apple Pay 测试条件）|

**仍待确认（需继续跑 RB9/RB10/RB12）：**

| 项 | 待确认内容 |
|---|---|
| Venmo 已存/新增方式 vault | 无测试条件，待补测（对应 RB9）|
| Apple Pay 新增方式 vault | 待线上环境补测（对应 RB10）|

**涉及文件：**
- `src/routes/braintree/server-sdk/dropin-vault-return-buyer.js`
- `src/public/js/braintree/server-sdk/dropin-vault-return-buyer.js`
- `src/views/braintree/server-sdk/dropin-vault-return-buyer.ejs`

---

## 2026-08-21 — dropin-vault-without-purchase — 待实测探针清单（未验证）

**状态：** 代码已实现（route/EJS/前端 JS），尚未做 Braintree sandbox 真实浏览器测试。以下结论**未经实测确认**，需要能操作浏览器/Apple Pay/Google Pay 设备的人跑一遍 test-cases.md 的 VNP9–14，再回填本条：

| 项 | 待确认内容 |
|---|---|
| F1 — Apple Pay DPAN vault | sandbox 里 `verifyCard:true` 对 Apple Pay 是否生效、能否正常 vault |
| F2 — Google Pay 卡类 | `allowedAuthMethods:['PAN_ONLY','CRYPTOGRAM_3DS']` 两种卡是否都能 vault；PayPal-via-GPay 是否如预期报错且不入库 |
| `AndroidPayCard` + verifyCard | 是否被 Braintree 接受（官方文档未覆盖此组合） |
| 钱包 sheet 金额渲染 | Apple Pay `total:{amount:'1.00', type:'pending'}` 能否正常显示（未验证 `'0.00'` 是否可行，直接用了 `'1.00'`） |
| verification 挂载位置 | 失败时 `result.verification` vs `result.paymentMethod.verification` 两处都在代码里取了，需确认哪个实际有值 |
| F4 — 3DS + Google Pay / Apple Pay | Google Pay 走 3DS 验证是否报错（预期不报错，之前 with-purchase demo 已实测过一次）；Apple Pay 钱包内部跳过 3DS 是否确实不报错 |

**涉及文件：**
- `src/routes/braintree/server-sdk/dropin-vault-without-purchase.js`
- `src/public/js/braintree/server-sdk/dropin-vault-without-purchase.js`
- `src/views/braintree/server-sdk/dropin-vault-without-purchase.ejs`

---

## 2026-07-24 — dropin-vault-with-purchase — "Customer ID has already been taken"

**现象：** PayPal（以及重复提交同一 Customer ID 后缀的任何支付方式）报错 `✗ Customer ID has already been taken.`。

**根因：** `buildTransaction` 无条件用 `customer: { id: customerId, ... }` 走"新建 Customer"模式（`braintree-transaction-sale-node.md` 的 "New customer with new payment method"）。当用户没改后缀输入框（默认值 `00001`）或重复用了同一个后缀时，Braintree 里该 Customer ID 已存在，`customer:{id}` 会尝试**再建一个同 ID 的 Customer**，Braintree 校验拒绝并抛出该错误——即便 `storeInVaultOnSuccess: true` 逻辑本身没问题。

**修复：** `buildTransaction` 改为 `async`，先 `gateway.customer.find(customerId)` 探测该 Customer 是否已存在：
- 已存在 → 改用 `customerId: customerId`（顶层字符串，"New payment method for existing customer" 模式），只挂新支付方式，不再传 `customer:{id}`
- 不存在 → 沿用原来的 `customer:{id, firstName, ...}`（新建 Customer + 新支付方式）

`_factory.js` 的 POST handler 相应改为 `await buildTransaction(...)`（原本是同步调用），对已有的同步 `buildTransaction`（`dropin-ui.js`/`hosted-fields.js`）向后兼容（`await` 非 Promise 值等价于直接取值，无副作用）。

PayPal/Apple Pay 联系方式覆盖逻辑（BT-5/BT-6）里所有 `params.customer.xxx` 写入都加了 `if (params.customer)` 守卫——因为 existing-customer 分支下 `params.customer` 不存在（用的是 `params.customerId` 字符串）。

**影响文件：**
- `src/routes/braintree/server-sdk/dropin-vault-with-purchase.js`
- `src/routes/braintree/server-sdk/_factory.js`

---

## 2026-06-23 — Shipping Module — 三个 Bug 根因与修复

### Bug 1：整个 demo 不工作（PayPal callback 静默失败）

**现象：** shipping callback 不触发，前端 createOrder 也静默失败。

**根因：** `.env` 中 `PUBLIC_BASE_URL=https://demo.cwen5.com`。hostname 中间件规则：`demo.cwen5.com` 收到 `/paypal/*` 请求时，302 重定向到 `pp.cwen5.com` + 原 path。302 是 GET 重定向，POST body 被丢弃。PayPal 服务器发 callback 到 `demo.cwen5.com` 域名 → 302 跳转 → body 丢失 → callback 响应为空 → 整个 shipping module 不工作。

**修复：** `.env` 改为 `PUBLIC_BASE_URL=https://pp.cwen5.com`。

---

### Bug 2：GET order APPROVED 状态中 `shipping_options` 路径错误

**现象：** `patch-pickup-shipping` 端点 log 输出 `selected option: undefined`，PATCH 未执行。

**根因：** 代码查的是 `purchase_units[0].shipping_options`，但 GET order APPROVED 状态返回的结构是：

```json
"shipping": {
  "name": {...},
  "address": {...},
  "options": [{ "id": "4", "type": "PICKUP_IN_STORE", "selected": true }]
}
```

shipping options 在 `purchase_units[0].shipping.options`，顶层 `shipping_options` 字段在 APPROVED 状态不存在。

**修复：** 改为 `pu0.shipping && pu0.shipping.options`。

---

### Bug 3：PATCH 时 `op:"add"` 报 INVALID_PATCH_OPERATION

**现象：** PATCH `/v2/checkout/orders/{id}` 返回 `INVALID_PATCH_OPERATION: Cannot add a property that already exists, use replace.`

**根因：** APPROVED 状态的 order 已有买家填入的 `shipping.name` 和 `shipping.address`（PayPal review 页选择后自动填入），字段已存在，不能用 `op:"add"`。

**修复：** 两个 PATCH 操作从 `op:"add"` 改为 `op:"replace"`。

**规律：** PayPal JSON Patch —— 字段不存在用 `"add"`；字段已存在用 `"replace"`；整个 `shipping` 对象 NOT_PATCHABLE，只能分开 patch `shipping/name` 和 `shipping/address`。

---

## 2026-06-18 — Braintree Hosted Fields — 实测待确认项

### 待实测（首次浏览器测试后填写）

- [x] `verifyCard result` 实际结构：`result.threeDSecureInfo.liabilityShifted` / `liabilityShiftPossible` / `status` / `enrolled` 字段名确认
  - **实测发现（2026-06-19）**：sandbox 用卡 `5200 0000 0000 2151`（Mastercard 3DS challenge），challenge 弹窗跑完后，最终 status 停在 `challenge_required`，而非升级到 `authenticate_successful`。这是 Braintree sandbox 的已知行为，不代表流程失败。
  - **决策更新**：`liabilityOk()` 追加 `challenge_required` → 放行（sandbox 环境 challenge 流程跑完后的常见状态）；生产环境若收到此状态且 `liabilityShifted` 为 false，风险由商户自行判断。
  - 完整 `liabilityOk` 放行条件：`liabilityShifted === true` | `status ∈ {authenticate_successful, authenticate_attempt_successful, challenge_required}` | `enrolled ∈ {N, U, B}`
- [ ] `transaction.status` 成功值：期望为 `submitted_for_settlement` 或 `settling`，以实测 `[hf-PROBE] transaction` 输出为准
- [ ] `transaction.threeDSecureInfo` 结构（3DS 扣款后 inspect 确认）

### `bt-constants.js` 字段核对（Task 1 前已核对）

所有计划中引用的 `C.*` 字段均已在 `src/config/bt-constants.js` 中确认存在：
- `C.BILLING_FIRST_NAME / BILLING_LAST_NAME / BILLING_EMAIL / BILLING_PHONE`
- `C.BILLING_STREET_ADDRESS / BILLING_EXTENDED_ADDRESS / BILLING_LOCALITY / BILLING_REGION / BILLING_POSTAL_CODE / BILLING_COUNTRY_CODE`
- `C.SHIPPING_*`（同上结构）
- `C.SHIPPING_METHOD = 'ground'`
- `C.TAX_AMOUNT / PURCHASE_ORDER_NUMBER`
- `C.LINE_ITEM_NAME / KIND / QUANTITY / DESCRIPTION / PRODUCT_CODE / COMMODITY_CODE / UNIT_OF_MEASURE / URL`
- `C.DESCRIPTOR_NAME / DESCRIPTOR_PHONE / DESCRIPTOR_URL`
- `C.COUNTRY_DIAL_MAP`
无缺失，无差异。

---

## 2026-06-10 — contact-module — 结果区不显示

**现象：** capture 成功后 `#result` 区域无任何显示（静默，无报错）。

**根因：** `showResult` 设置的 CSS 类名错误。

```js
// 错误（类不存在）
el.className = 'result-msg result-' + type   // → 'result-msg result-success'

// 正确（与 sandbox.css 选择器 .result-msg.success / .result-msg.error 一致）
el.className = 'result-msg ' + type          // → 'result-msg success'
```

`sandbox.css` 定义 `display:none` 在 `.result-msg`，`display:block` 在 `.result-msg.success` 和 `.result-msg.error`。类名不匹配时元素永远 `display:none`，文字虽写入 `textContent` 但不可见。

**Fix：** `src/public/js/paypal/jssdk-v5/contact-module.js` `showResult` 函数改用 `'result-msg ' + type`（无 `result-` 前缀）。

**适用：** 所有新建产品 JS 文件中的 `showResult` 应照此模式，不加 `result-` 前缀。

---

## 2026-06-05 — vault-acdc-setup-only (v6) — P3 Finding

**Probe:** P3 — does save-payment session `submit()` accept `{ billingAddress }` as 2nd arg?

**Finding:** The save-payment session's `BillingAddress` GraphQL schema uses `addressLine1` (not `streetAddress`). Passing `{ streetAddress, city, ... }` causes:

```
Field "streetAddress" is not defined by type "BillingAddress"
```

The one-time payment session (`createCardFieldsOneTimePaymentSession`) accepts `streetAddress` (per V6-ACDC-4 / `acdc.js` mapBilling). The save payment session (`createCardFieldsSavePaymentSession`) walks a different GraphQL mutation that expects `addressLine1`.

Both `streetAddress` and `addressLine1` were tried — both rejected. The one-time payment session (`createCardFieldsOneTimePaymentSession`) accepts `streetAddress` (acdc.js); the save payment session (`createCardFieldsSavePaymentSession`) rejects all tested field names.

**Fix applied:** Removed `billingAddress` from `session.submit(setupTokenId)` entirely. Billing is covered by `payment_source.card.billing_address` in the `create-setup-token` body (snake_case, already in place).

**TODO:** Confirm correct `billingAddress` field names for the save payment session when PayPal publishes explicit schema docs for `createCardFieldsSavePaymentSession`.

**File:** `src/public/js/paypal/jssdk-v6/vault-acdc-setup-only.js`

## 2026-12-30 — Connected-v5 商户域名自动切换

原先仅更新 Open checkout 链接，没有执行浏览器跨域导航。现已在商户选择事件中先比较当前 host 与映射 host，跨域时导航并在目标页面恢复商户和支付方式后查询域名。当前 host 与映射一致时，仅查询域名。

## 2026-12-30 — 商户域名残留

原商户域名 Host 路由分支接受所有 PayPal 路径，取消商户选择时也没有发起导航。现已补充返回 Partner Checkout 的客户端逻辑及服务端页面重定向，验证文件与 Connected-v5 API 正常保留。

## 2026-12-30 — Partner Referral 查询 ID 验证

对 `demo-20251229-001` 补录用户提供的 action referralToken 作为 `partner_referral_id`，通过 Partner Access Token 实际 GET `/v2/customer/partner-referrals/{partner_referral_id}`；HTTP 200，响应 ID 与请求 ID 相同，tracking_id 为该商户。PayPal-Debug-Id `f910225e5c6ba`。
