# Req — PayPal JSSDK v6 Branded / Hosted Apple Pay (`applepay-branded-ecm`)

- 日期：2026-08-24
- Provider / SDK / product_key：`paypal` / `jssdk-v6` / `applepay-branded-ecm`
- 设计文档：`docs/design/paypal/2026-08-24-design-fe-applepay-branded-ecm-v6.md`、`docs/design/paypal/2026-08-24-design-be-applepay-branded-ecm-v6.md`
- 权威参考：`docs/reference/paypal/Jsv6-Basic Apple Pay — Integration Guide v1.0-240826-131233.pdf`

---

## 1. 背景

现有 `paypal/jssdk-v6/applepay-ecm` 是**直连原生** Apple Pay（浏览器 `ApplePaySession` + 加载 Apple SDK + merchant 域名注册 + `validateMerchant`/`confirmOrder`/`completePayment`）。

PayPal 另有一种 **Branded / Basic Apple Pay**：把整个 Apple Pay 交互交给 PayPal 的 **hosted popup/overlay**，商户无需集成 Apple SDK、无需域名注册。本需求即新建一个**完全独立**的 demo 演示这条路径。

## 2. 用户诉求（已确认）

1. 完全独立的新 demo，**不修改**现有 `applepay-ecm`。
2. PayPal 托管 Apple Pay：不单独集成 Apple Pay，不加载 `apple-pay-sdk.js`；PayPal 弹 hosted popup，买家在其中完成支付。
3. 只做 **v6**，忽略文档里所有 v5 材料。
4. 认证用 **clientToken**（忽略 `clientMetadataId`），账号用 **CN**。
5. create-order 用 **paypal-ecm 的 body**（`payment_source.paypal` + `SANDBOX_BUYER`）。
6. UI 参考 v6 `applepay-ecm`，做**官方按钮 + 客制按钮**两种。
7. product_key = **`applepay-branded-ecm`**。
8. 这是**实验性 demo**，不保证成功（沙盒账号是否开通 Basic Apple Pay 未知）。

## 3. 功能需求

| 编号 | 需求 | 验收 |
|---|---|---|
| R1 | 新路由 `GET /paypal/jssdk-v6/applepay-branded-ecm` 渲染页面 | 页面出现币种/金额/只读地址/按钮区/result |
| R2 | 前端取 CN client token（`intent=sdk_init`） | Network 有 `client-token` 200，返回 `{ clientToken }` |
| R3 | `createInstance({ clientToken, components:['applepay-payments'] })`（忽略 clientMetadataId） | 探针 P1 打印 instance 含目标方法 |
| R4 | 资格检查 `isEligible('basic_apple_pay')` | 探针 P2 打印真实布尔；不合格显示明确文案 |
| R5 | `createBasicApplePayOneTimePaymentSession` + `canMakePayments()` | 探针 P3/P4 确认形态；不支持显示明确文案 |
| R6 | 官方（`<apple-pay-mark>` + checkout 按钮）+ 客制按钮，双通过后渲染并可点，绑同一 handler | 两按钮可见可点 |
| R7 | 点击 → `session.start({}, orderPromise)` → PayPal 弹 hosted popup | popup 弹出 |
| R8 | `onApprove` → capture → 只认 `captures[0].status==='COMPLETED'` | 成功显示成功，DECLINED/PENDING 显示错误 |
| R9 | onCancel / onError 显示红色提示 | 取消/错误有提示 |
| R10 | 首页出现新产品卡片 | Supabase INSERT + 重启后首页可见并可进入 |

## 4. 非功能需求 / 约束

- 遵守 demo-hub v6 规则：V6-1（orderId 小写 d）、V6-2（start 传 Promise 不 await）、V6-10（showResult class）、规则 13（capture COMPLETED）。
- EJS/JS 分离：EJS 注入 `window.DEMO`，逻辑在 `public/js/...`。
- 凭证从 `.env` 读，绝不 hardcode。
- 每个新 JS 文件含 `inspect()` + 探针（P0–P8），实测后结论记 `docs/debug-log.md`，保留探针代码。
- 最小改动：只新增 3 个文件 + 改 `config/paypal.js`（加 `getCNClientToken`）+ 改 `app.js`（挂载）。不触碰 `applepay-ecm`。

## 5. 超出范围（Out of Scope）

- v5 Branded Apple Pay（忽略）。
- ECS（Express Checkout with shipping）变体、installment、full-page-overlay 深度定制。
- 直连原生 Apple Pay（已有 applepay-ecm）。
- 自动化测试框架（本 app 用浏览器手测 + console 探针）。

## 6. 已知风险

- CN 沙盒账号可能未开通 Basic Apple Pay → 资格 false（预期，非 bug）。
- `brand` bundle 与 defer core 的时序（`<apple-pay-mark>` 渲染）。
- `intent=sdk_init` 在 CN 账号可能被拒 → 回退无 intent，记 debug-log。

---

## 7. 实测后更新（2026-08-24，见 `docs/debug-log.md`）

浏览器实测暴露决策 4/5 的问题，均已修正，用户确认 "这回可以正常拉起 paymentsheet 了"：

- **决策 4 修正**：`clientMetadataId` 改为**采纳**（PDF Step 3 "Recommended"），`onPayPalWebSdkLoaded()` 每次加载生成一次 `crypto.randomUUID()` 传入 `createInstance`。账号从 **CN 改为 HK**（CN 沙盒商户国家解析出无效 ISO 码 `"C2"`，触发 Apple `ApplePaySession` 构造函数校验拒绝——CN 账号配置问题，非本 demo bug）。
- **决策 5 修正**：create-order body **不能**逐字复用 paypal-ecm——必须整段移除 `payment_source.paypal` 字段，body 只留 `intent` + `purchase_units`。原因：`createBasicApplePayOneTimePaymentSession()` 的托管会话会自行在弹窗内附加 `apple_pay` payment source，带任何 `payment_source` 都会导致托管弹窗直接显示 "Something went wrong"。
