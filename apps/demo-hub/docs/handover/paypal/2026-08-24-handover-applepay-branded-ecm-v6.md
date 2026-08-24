# Handover — v6 Branded / Hosted Apple Pay (`applepay-branded-ecm`)

- 日期：2026-08-24
- 交接方向：Opus（只写 markdown，已完成 req/design/plan）→ 执行会话（非 Opus，如 Sonnet，写代码）
- product_key：`applepay-branded-ecm` · URL：`/paypal/jssdk-v6/applepay-branded-ecm`

## 0. 一句话任务

新建**完全独立**的 v6 demo，演示 **PayPal 托管（Branded / Basic）Apple Pay**：支付交互交给 PayPal hosted popup，**不加载 Apple SDK、不做域名注册、不改现有 `applepay-ecm`**。这是实验 demo，**不保证成功**（沙盒账号资格未知）。

## 1. 先读这些（顺序）

1. 计划（照它逐 Task 做）：`docs/plans/paypal/2026-08-24-plan-applepay-branded-ecm-v6-v1.md`
2. 前端设计：`docs/design/paypal/2026-08-24-design-fe-applepay-branded-ecm-v6.md`
3. 后端设计：`docs/design/paypal/2026-08-24-design-be-applepay-branded-ecm-v6.md`
4. 需求：`docs/req/paypal/2026-08-24-req-applepay-branded-ecm-v6.md`
5. 权威流程原文：`docs/reference/paypal/Jsv6-Basic Apple Pay — Integration Guide v1.0-240826-131233.pdf`
6. v6 通用规则：`src/routes/paypal/jssdk-v6/CLAUDE.md`

## 2. 已定决策（用户拍板，勿再改）

| # | 决策 |
|---|---|
| 1 | 完全独立新 demo，**不触碰** `applepay-ecm.{js,ejs}` 及其 JS |
| 2 | PayPal 托管 popup 流程，**不加载** `apple-pay-sdk.js`，无域名注册 |
| 3 | 只做 v6，忽略所有 v5 材料 |
| 4 | 认证用 **clientToken**（忽略 `clientMetadataId`），**CN 账号** |
| 5 | client-token 与 create-order **都用 CN**（账号必须一致，否则 capture 必失败） |
| 6 | create-order body **逐字复用 paypal-ecm**（`payment_source.paypal` + `SANDBOX_BUYER` + `EXPERIENCE_CONTEXT`） |
| 7 | 官方（`<apple-pay-mark>` + checkout 按钮）+ 客制按钮，**绑同一 handler** |
| 8 | product_key = `applepay-branded-ecm` |

## 3. 关键流程（PDF Step by Step）

```
window.load → getClientToken()（CN, intent=sdk_init）
 → paypal.createInstance({ clientToken, components:['applepay-payments'] })   // 不传 clientMetadataId
 → findEligibleMethods({ currencyCode }) → isEligible('basic_apple_pay')      // ← key 注意
 → createBasicApplePayOneTimePaymentSession({ onApprove,onCancel,onError })   // 同步（待探针确认）
 → session.canMakePayments()                                                  // PayPal 自动加载 Apple SDK
 → 双通过 → 渲染 <apple-pay-mark>+checkout 按钮 & 启用客制按钮
点击 → session.start({}, createOrder().then(id=>({orderId:id})))             // hosted popup
onApprove({orderId}) → capture → captures[0].status==='COMPLETED'
```

## 4. 易错点（务必注意）

- **V6-1**：orderId 全链路小写 d（后端返回 `{orderId}`、前端 `data.orderId`、capture body `{orderId}`）。
- **V6-2**：`session.start` 第二参传 **Promise 引用**，click handler 内**不要 await**（否则弹窗被拦）。
- **V6-10**：`showResult` 的 class 用 `'success'`/`'error'`（无 `result-` 前缀），onCancel 用 `'error'`（红色）。
- **规则 13**：capture 只认 `purchase_units[0].payments.captures[0].status==='COMPLETED'`，DECLINED/PENDING 视为失败。
- **脚本顺序**：init.js → 产品 JS → `<script defer core>` → `<script defer brand>`。**不要**加 `apple-pay-sdk.js`（这是和 ecm 四段式的关键区别）。
- **window.DEMO 无 clientId**：本 demo 用 clientToken，EJS 注入的是 `urls.clientToken` 端点，不是 clientId（与 V6-6 其它 demo 刻意不同）。
- **账号一致性**：`getCNClientToken` 与 `getCNToken`（create/capture）都是 CN，别混入 US。
- **只加不改**：`config/paypal.js` 只**新增** `getCNClientToken` + 补 exports，不动现有函数。

## 5. 探针待确认项（P0–P8，实测为准，结论记 `docs/debug-log.md`，保留探针代码）

| 探针 | 待确认 | 若与假设不符怎么办 |
|---|---|---|
| P0 | client-token 端点取得 token | 500 且因 `intent=sdk_init` 被拒 → 回退**无 intent** 的 client token |
| P1 | instance 含 `findEligibleMethods`/`createBasicApplePayOneTimePaymentSession` | 方法名不同则按实测改 |
| P2 | `isEligible('basic_apple_pay')` 真实值 | key 不同则改（PDF 明确是 `basic_apple_pay`） |
| P3 | `createBasicApplePayOneTimePaymentSession` **是否同步返回** | 若为 Promise 则加 await |
| P4 | `canMakePayments()` 是否 Promise | 计划已用 `Promise.resolve()` 兼容两种 |
| P5 | `session.start({},promise)` popup 是否弹出 | 不行试 `{fullPageOverlay:{enabled:true}}` |
| P6 | `onApprove(data)` 的 key 是否 `orderId` | 按实测调整 |
| P7 | capture 响应 `captures[0].status` | — |
| P8 | `<apple-pay-mark>` 是否正常渲染（brand+defer 时序） | 空白则资格通过后延迟插入 mark |

## 6. 落地文件清单

**新增：**
- `src/routes/paypal/jssdk-v6/applepay-branded-ecm.js`
- `src/views/paypal/jssdk-v6/applepay-branded-ecm.ejs`
- `src/public/js/paypal/jssdk-v6/applepay-branded-ecm.js`

**修改：**
- `src/config/paypal.js`（+`getCNClientToken` +exports）
- `src/app.js`（挂载路由）

**手动：** Supabase `demohub.products` INSERT（见 plan Task 6）→ 重启 demo-hub

## 7. 验收步骤（Definition of Done）

1. `node --check` / `require()` 语法自检通过（plan Task 1/2/5 的 Step）。
2. `curl .../api/applepay-branded-ecm/client-token` 返回 `{clientToken}`。
3. 页面渲染正常；Console 探针 P0–P4 输出符合预期（或已按实测调整并记 debug-log）。
4. Safari + Apple Pay 设备：点按钮 → PayPal popup → 完成 → result `✓ Payment completed`；取消 → 红色提示。
5. 首页出现「Apple Pay (Branded / Hosted)」卡片并可进入。
6. 结论写入 `docs/test-cases.md` + `docs/debug-log.md`，进度写入 `docs/progress.md`。
7. 全程未改动 `applepay-ecm` 任何文件。

> 若 CN 账号资格 false（P2）→ 记为**已知限制**，非 bug。用户已知悉「不一定成功」。

---

## 8. 实测后更新（2026-08-24 22:xx，已确认，详见 `docs/debug-log.md`）

三项探针结论与决策表第 4/5/6 条不符，均已修正并实测通过（用户反馈："这回可以正常拉起 paymentsheet 了"）：

| # | 原决策 | 实测结论与修正 |
|---|---|---|
| 4/5 | 认证用 CN 账号，client-token 与 create-order 都用 CN | CN 沙盒商户国家解析出无效 ISO 码 `"C2"`，Apple `ApplePaySession` 构造函数拒绝 → **全链路改用 HK 账号**（`getHKToken`/`getHKClientToken`，新申请的 HK 沙盒账号） |
| 6 | create-order body 逐字复用 paypal-ecm（含 `payment_source.paypal`） | 托管会话自动附加 `apple_pay` payment source，带任何 `payment_source` 会导致弹窗 "Something went wrong" → **body 移除整个 `payment_source` 字段**，只留 `intent` + `purchase_units` |
| 3（流程图 createInstance）| 忽略 `clientMetadataId` | 按 PDF Step 3 Recommended，`onPayPalWebSdkLoaded()` 每次生成 `crypto.randomUUID()` 传入 `createInstance`（非 bug，官方推荐参数补全） |

**最终代码状态：**
- `src/routes/paypal/jssdk-v6/applepay-branded-ecm.js` — 认证/create/capture 全用 HK；create-order body 无 `payment_source`
- `src/config/paypal.js` — 新增 `getHKToken()` + `getHKClientToken()`（非 plan 原定的 `getCNClientToken`）
- `.env` — 新增 HK 沙盒账号凭证
- `src/public/js/paypal/jssdk-v6/applepay-branded-ecm.js` — `onPayPalWebSdkLoaded()` 加 `clientMetadataId`

结论已回填 `docs/debug-log.md`、`docs/req/paypal/2026-08-24-req-applepay-branded-ecm-v6.md` 第 7 节、两份 design 文档第 10/8 节。
