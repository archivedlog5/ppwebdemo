# PayPal JSSDK v5 Standalone Buttons — 增加 ACDC（CardFields）设计

**Date**: 2026-12-21
**Topic**: `/paypal/jssdk-v5/buttons` 页面在现有 4 个按钮下方增加 ACDC CardFields 支付区块

---

## 背景与目标

`/paypal/jssdk-v5/buttons` 目前有 4 个独立按钮：paypalCN 渲染 PayPal / PayLater / BCDC，paypalUS 渲染 Venmo。现要在同一页面加一块 ACDC（Advanced Credit/Debit Card，CardFields 托管表单），凭证走中国账户（`PAYPAL_CN_CLIENT_ID` / `PAYPAL_CN_CLIENT_SECRET`），CardFields 交互、3DS 处理全部照搬现有 `/paypal/jssdk-v5/acdc` demo。

**非目标：**
- 不改动现有 4 个按钮的渲染逻辑与 body
- 不新增产品路由 / Supabase 产品行 / 首页卡片
- 不引入 Vault（存卡）逻辑

## 已确认决策（用户拍板）

1. **SDK 加载**：`card-fields` 合并进现有 CN SDK URL，不单独开 namespace。
   - `cnSdkUrl` 的 `components` 改为 `buttons,card-fields,funding-eligibility`，页面里直接用 `paypalCN.CardFields(...)`。
   - 若实测 `commit=true&buyer-country=US&disable-funding=...` 影响 CardFields，再回退为单独脚本方案（届时重新讨论）。
2. **后端接口**：全部放在 `src/routes/paypal/jssdk-v5/buttons.js`，不跨产品调用 `/api/acdc/*`。
3. **UI**：ACDC 完整表单（3DS 选择 + Name on Card + Card Number / Expiry / CVV + Pay Now + 测试卡提示）放在 4 个按钮下面作为第 5 个区块，共享页面顶部 Amount。

## 我的取舍（可纠正）

- **Currency 下拉维持现状 `disabled`**：不顺手放开；ACDC 区块不复制 acdc demo 的 currency-change reload 监听（select 禁用，监听了也不会触发）。
- **3DS 下拉位置**：照搬 acdc demo 的 `<select id="demo-sca">`（`SCA_WHEN_REQUIRED` 默认 / `SCA_ALWAYS`），放在 ACDC 区块顶部（acdc demo 里它在 amount-row 第三列；buttons 页 amount-row 已存在，不往那里塞）。
- **卡片宽度不变**：不给 buttons 页加 `sandbox-card--wide`，ACDC 字段沿用现有卡片宽度。
- **结果提示共用**：ACDC 与 4 个按钮共用页面底部的 `#result`。

## 实现设计

### 路由 `src/routes/paypal/jssdk-v5/buttons.js`

- 引入常量：`buildOrderBody`、`ACDC_EXPERIENCE_CONTEXT`、`SANDBOX_BILLING`、`SANDBOX_BUYER`（从 `config/constants`）。
- `GET /buttons`：
  - `cnSdkUrl` 的 `components` 改为 `buttons,card-fields,funding-eligibility`。
  - 新增注入 `sandboxCardholderName`（`SANDBOX_BUYER.name.given_name + ' ' + surname`）、`sandboxBilling`（camelCase：`addressLine1/adminArea2/adminArea1/postalCode/countryCode`），同 acdc 路由。
- `POST /api/buttons/create-order-card`：照搬 acdc 路由 `create-order`。
  - 读取 `amount / currency / scaMethod / cardholderName / billingAddress`；`scaMethod` 白名单 `['SCA_WHEN_REQUIRED','SCA_ALWAYS']`，非法 fallback `SCA_WHEN_REQUIRED`；`billingAddress` camelCase → snake_case。
  - `validateAmount` → `getCNToken()` → `POST /v2/checkout/orders`，body 用 `buildOrderBody(amount, { currency, topLevel: { payment_source: { card: { name, billing_address, experience_context: ACDC_EXPERIENCE_CONTEXT, attributes: { verification: { method: scaMethod } } } } } })`。
  - 返回 `{ id }`。
- `GET /api/buttons/order/:orderID`：照搬 acdc 路由 `GET order`（CN token，返回完整 order JSON，前端解析 3DS 字段）。
- capture：复用现有 `POST /api/buttons/capture-order`，前端传 `account: 'cn'`（该端点 `account === 'us'` 才走 US token，否则 CN）。

### 视图 `src/views/paypal/jssdk-v5/buttons.ejs`

- 在 BCDC 槽位之后、`#result` 之前插入 ACDC 区块（同 `.sandbox-card` 内），结构照搬 acdc demo：
  - 分隔标题（如 `ACDC (Advanced Card · CardFields)`）
  - 3DS select `#demo-sca`
  - `#card-name`（预填 `sandboxCardholderName`）
  - `#card-number-container`（初始 `sdk-loading` spinner）/ `#card-expiry-container` / `#card-cvv-container`
  - `#acdc-pay-btn`（Pay Now）与测试卡提示 `4032030176760800 · Any future date · Any CVV`
- `window.DEMO` 增加：`urls.createOrderCard: '/paypal/jssdk-v5/api/buttons/create-order-card'`、`urls.getOrder: '/paypal/jssdk-v5/api/buttons/order/:orderID'`、`billing: <%- JSON.stringify(sandboxBilling) %>`。

### 前端 `src/public/js/paypal/jssdk-v5/buttons.js`

- 在现有 `window.addEventListener('load', ...)` 内追加 CardFields 初始化（照搬 `public/js/paypal/jssdk-v5/acdc.js`）：
  - 守卫：`typeof paypalCN === 'undefined' || !paypalCN.CardFields` → 显示错误/不可用提示。
  - `clearLoading('card-number-container')`；`paypalCN.CardFields({ createOrder, onApprove, onError, onCancel, style, inputEvents })`。
  - `createOrder`：校验金额 → POST `urls.createOrderCard`，body `{ amount, currency, scaMethod, cardholderName, billingAddress }`。
  - `onApprove`：完整照搬 3DS 决策逻辑（`liabilityShift` POSSIBLE/缺失 → capture；否则 GET order 读 `authentication_result.three_d_secure` 的 `enrollment_status/authentication_status` 与 `liability_shift`，按 acdc demo 的 continue/reject 表处理）。
  - `doCapture(orderID)`：POST `urls.captureOrder` 带 `{ orderID, account: 'cn' }`，成功后检查 `captures[0].status === 'COMPLETED'`（规则 13），提示文案沿用 acdc（`✓ Payment captured · Order: <id>`）。
  - `onError / onCancel / style / inputEvents`（卡类型 console 探针、字段 valid/invalid 边框、focus/blur）照搬。
  - `isEligible()` → 渲染 `NumberField / ExpiryField / CVVField`；否则容器显示 "Card Fields not available for this account."。
  - `#acdc-pay-btn` 点击：`validateAmount()` → 禁用按钮 → `cardFields.submit({ billingAddress: window.DEMO.billing })`，catch 后报错并重新启用。
- 复用文件里已有的 `getCurrency / getAmount / isZeroDecimal / validateAmount / showResult / getSCA / getName`。

### 文档更新（现有 Standalone Buttons 相关 markdown 全部同步）

本次改动完成后，逐一更新以下**仍描述 buttons 现状**的文档（全部要改，不只是 file-map）：

| 类型 | 文档 | 更新内容 |
|------|------|----------|
| 需求（req） | `docs/req/paypal/2026-05-15-req-jssdk-v5.md` | ① 产品列表第 3 行 `buttons` 说明改为含 ACDC CardFields；② 「`buttons` 页面 — 同页多 SDK 实例加载」章节：CN script `components` 加 `card-fields`，补 `paypalCN.CardFields(...)` 用法，注明 ACDC 走 CN 账户 |
| 设计（design） | `docs/design/paypal/2026-05-18-design-be-jssdk-v5-file-map.md` | ① `Standalone Buttons` 小节标题/引言改为「4 个按钮 + ACDC CardFields 第 5 区块」；② 路由/EJS/JS 三行表格补充新端点 `create-order-card`、`order/:orderID`、`cnSdkUrl` 合并 `card-fields`、EJS 第 5 区块与 `window.DEMO` 新字段、JS CardFields 初始化与 3DS 决策；③ 常用微调点补 ACDC 条目（样式指向 acdc 段落）；④ 底部路由迁移状态表 `buttons.js` 行、Capture 成功判断表 `buttons.js` 行（`doCapture` 覆盖 CardFields）同步 |
| 计划（plan） | `docs/plans/paypal/2026-05-15-plan-jssdk-v5-v1.md` | ① 静态 JS 对应表 `buttons.js` 行、目录树注释（`buttons.js` 两处）、文件表 `buttons.js` 行补 ACDC；② Task 10「Standalone Buttons Demo」下追加 `2026-12-21 更新` 子节：新增 `create-order-card` + `GET order` 端点、SDK 合并 `card-fields`、EJS 第 5 区块、客户端 CardFields + 3DS 逻辑。**不改写历史步骤代码块** |
| Todo | `docs/todos.md` | ① 顶部「最后更新」日期；② 新增「PayPal JSSDK v5 Standalone Buttons — ACDC CardFields（2026-12-21）」清单（设计/路由/视图/JS/文档/实测）；③ 静态 JS 列表 `buttons.js` 条目、`Task 10` 条目补 ACDC |
| 进度 | `docs/progress.md` | 顶部新增 `## 2026-12-21 — PayPal JSSDK v5 Standalone Buttons 增加 ACDC CardFields 区块` 条目（背景、完成内容、验证结果、改动文件） |
| 测试用例 | `docs/test-cases.md` | 顶部新增 `## PayPal JSSDK v5 Standalone Buttons + ACDC（2026-12-21）` 用例表：5 区块渲染、CardFields 支付成功（COMPLETED）、SCA_ALWAYS 3DS 分支、3DS cancel、原 4 按钮回归、`/acdc` 页面回归 |
| CLAUDE.md | `apps/demo-hub/CLAUDE.md` | 目录结构注释 `buttons.js # 自定义（双 SDK：CN + US）` 与路由列表 `GET /paypal/jssdk-v5/buttons` 行补 ACDC CardFields |
| CLAUDE.md（v5） | `src/routes/paypal/jssdk-v5/CLAUDE.md`（symlink 自动同步到 views/js 目录） | ① SDK Params 速查表 `buttons` 行：CN `components=buttons,card-fields,funding-eligibility`；② 自定义路由备注 `// buttons.js` 行补充 CardFields ACDC 区块、新端点、SDK 合并、3DS 照搬 acdc |

**本次新建的文档：**
- 本设计文档：`docs/superpowers/specs/2026-12-21-paypal-jssdk-v5-buttons-acdc-design.md`
- 实现计划（writing-plans 产出）：`docs/superpowers/plans/2026-12-21-paypal-jssdk-v5-buttons-acdc.md`

**明确不改的文档：**
- `docs/design/paypal/2026-05-18-design-be-dynamic-amount-and-constants.md`、`docs/design/paypal/2026-05-18-design-be-currency-selector.md`：历史改造设计，仅把 buttons 列为受影响文件之一，不改写。
- `docs/superpowers/plans/2026-05-30-claude-md-split.md`、v6 相关文档：不涉及 v5 buttons。
- 根 `CLAUDE.md` / `CLAUDE.en.md`：无 v5 buttons 专属内容。
- Supabase `demohub.products` 的 `buttons` 行 display_name / description 不动（首页卡片文案保持现状，不需要用户执行 SQL）；文档里的 seed SQL 文本也保持原样与 DB 一致。

## 验证

浏览器打开 `/paypal/jssdk-v5/buttons`：
1. 4 个按钮正常渲染（CN 沙盒 IP 下 PayPal / PayLater / BCDC；Venmo 视 US 条件）。
2. 页面下方出现 ACDC 区块，卡号/有效期/CVV 托管字段加载并可输入。
3. 用测试卡 `4032030176760800` 支付成功，`#result` 显示 captured / Order id（captures[0].status === COMPLETED）。
4. 切 `SCA_ALWAYS` 验证 3DS 弹窗与 liabilityShift 分支（弹窗关闭走 onCancel 恢复按钮）。
5. 原 4 个按钮任一笔流程回归正常（合并不影响）。
6. 现有 `/paypal/jssdk-v5/acdc` 页面无回归。

## 改动文件清单

代码：
- `apps/demo-hub/src/routes/paypal/jssdk-v5/buttons.js`
- `apps/demo-hub/src/views/paypal/jssdk-v5/buttons.ejs`
- `apps/demo-hub/src/public/js/paypal/jssdk-v5/buttons.js`

文档：
- `apps/demo-hub/docs/superpowers/specs/2026-12-21-paypal-jssdk-v5-buttons-acdc-design.md`（本文件）
- `apps/demo-hub/docs/superpowers/plans/2026-12-21-paypal-jssdk-v5-buttons-acdc.md`（实现计划）
- `apps/demo-hub/docs/req/paypal/2026-05-15-req-jssdk-v5.md`
- `apps/demo-hub/docs/design/paypal/2026-05-18-design-be-jssdk-v5-file-map.md`
- `apps/demo-hub/docs/plans/paypal/2026-05-15-plan-jssdk-v5-v1.md`
- `apps/demo-hub/docs/todos.md`
- `apps/demo-hub/docs/progress.md`
- `apps/demo-hub/docs/test-cases.md`
- `apps/demo-hub/CLAUDE.md`
- `apps/demo-hub/src/routes/paypal/jssdk-v5/CLAUDE.md`
