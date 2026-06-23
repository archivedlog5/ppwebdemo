# 需求 — Braintree Hosted Fields Demo

> 日期：2026-06-18 · 范围：demo-hub · provider=braintree · sdk_version=server-sdk · product_key=hosted-fields

## 1. 目标

在 demo-hub 新增 Braintree Hosted Fields 集成 demo，路由 `/braintree/server-sdk/hosted-fields`。展示**自定义卡片字段**（卡号 / 有效期 / CVV，各为 Braintree 注入的安全 iframe）→ `tokenize()` 得到 nonce →（可选 3DS `verifyCard()`）→ 后端 `transaction.sale` 扣款的完整流程。区别于 Drop-in UI 的预制界面，Hosted Fields 让开发者完全掌控字段布局与样式（PCI SAQ A）。供开发者参考"自建卡片表单"的真实集成。

## 2. 硬性约束（用户明确要求）

1. **参考文档**：实现严格对照 `docs/reference/braintree/` 下全部 Hosted Fields 文档（overview / setup-integration-v3 / styling / events / faq / web-HostedFields / web-hosted-fields-module）。
2. **client token 生成**：参考 `simple-server.md`（`gateway.clientToken.generate()`），后端生成后注入页面。
3. **前端集成**：参考 `braintree-hosted-fields-setup-integration-v3.md`（`client.create` → `hostedFields.create` → `tokenize`）。
4. **server side create sale**：参考 `simple-server.md` + `braintree-transaction-sale-node.md`（`gateway.transaction.sale`）。
5. **所有事件打印控制台**：Hosted Fields 的全部 8 个事件（`focus / blur / empty / notEmpty / cardTypeChange / validityChange / inputSubmitRequest / binAvailable`）都要 `console.log` 打印。
6. **对象 inspect**：关键 SDK 对象都要用 `inspect()` 探针打印结构（client / hostedFields 实例 / threeDSecure 实例 / dataCollector / getState / tokenize payload / verifyCard result / 后端 transaction 响应）。
7. **类参考** `braintree-web-HostedFields.md`，**方法参考** `braintree-web-hosted-fields-module.md`——以这两份为 API 事实来源。
8. **流程用 brainstorm 讨论后确认**（已完成，结论见第 3 节）。

## 3. 关键设计决策（brainstorm 已确认）

### 3.1 3DS 范围 —— 基础流程 + 可选开关

- 默认走基础流程（参考文档描述的 `tokenize → sale`）。
- 页面提供 3DS 开关（默认关）。开启后，在 `tokenize()` 拿到 raw nonce 之后、调后端之前，前端手动调 `threeDSecure.verifyCard()`，用 verified nonce 扣款。
- **与 Drop-in 的区别**：Drop-in 是 `create` 时传 `threeDSecure: true` 由 SDK 内置处理；Hosted Fields 需手动 `threeDSecure.create()` + `verifyCard()`。
- **verified nonce 自带 3DS 认证数据**，后端把它当普通 nonce 传 `paymentMethodNonce` 即可，无需额外 3DS 参数。

### 3.2 字段范围 —— 仅 卡号 + 有效期 + CVV

- 只渲染 `number` / `expirationDate` / `cvv` 三个 Hosted Fields（匹配 setup-integration-v3 示例的最小集）。
- 持卡人姓名 / 邮编**不作为字段**，作为常量放入 `tokenize()` 的 `cardholderName` + `billingAddress`（用于 AVS / 3DS）。

### 3.3 币种 / merchantAccountId（规则 BT-2，沿用 dropin）

| 操作 | 是否需要新 clientToken | 处理方式 |
|------|----------------------|---------|
| 修改 amount（同币种） | ❌ 否 | 仅更新 JS 变量（金额只在 tokenize/verifyCard/sale 时用，无需重建字段） |
| 切换 currency | ✅ 是 | 页面 reload（`?currency=EUR&amount=...`），后端用对应 merchantAccountId 生成 clientToken |
| 切换 3DS 开关 | ❌ 否 | 仅切布尔；支付时按需 `verifyCard`（无需 teardown 重建） |

- USD → `BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID`
- EUR → `BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID`
- `clientTokenOptions`（GET）与 `buildTransaction`（POST）两处 merchantAccountId 必须一致，否则 3DS eligibility 出错。

### 3.4 前端→后端 POST 字段

```json
{ "nonce": "...", "deviceData": "...", "amount": "10.00", "currency": "USD", "threeDSecure": { /* 仅日志/inspect */ } }
```

Hosted Fields 只产 `CreditCard` nonce，**无 paymentType 分支**——后端 `buildTransaction` 比 dropin 简单。

### 3.5 `transaction.sale` 参数结构

复用 dropin 的 base 参数（同一套 `bt-constants` 常量），去掉所有 paymentType 分支：
- `amount`、`paymentMethodNonce`、`deviceData`、`merchantAccountId`（按 currency）
- `orderId`（`DEMO-BT-HF-<timestamp>`）
- `customer` / `billing` / `shipping`（含 internationalPhone、shippingMethod）
- `taxAmount` / `purchaseOrderNumber` / `lineItems`（Level 2/3）
- `descriptor`：name / phone / url
- `options.submitForSettlement: true`

### 3.6 设备指纹

`dataCollector.create({ client })` 收集 `deviceData`，随 nonce 发后端传入 `transaction.sale`。

### 3.7 事件 + inspect（核心诉求）

- 8 个事件统一处理器绑定，逐条 `console.log('[hf-EVENT] <name>', event)`；`cardTypeChange` / `binAvailable` 额外 `inspect()`。
- `validityChange` 驱动 Pay 按钮可用态（`getState()` 全字段 isValid）。
- `cardTypeChange` 驱动卡种图标 + CVV placeholder/label 自适应。
- `inputSubmitRequest`（回车）触发一次提交尝试。

### 3.8 UI（UI/UX skill 已介入）

- 复用现有 `.field-host` 系列容器样式 + Braintree 容器 class（`braintree-hosted-fields-focused/valid/invalid`）驱动 focused/valid/invalid 状态色。
- 卡号框右侧显示卡种 SVG 品牌图标（随 `cardTypeChange` 切换，**不用 emoji**）。
- 可访问性：可见 label（非 placeholder-only）、focus ring、on-blur 校验、result 区 `role="alert" aria-live="polite"`、颜色之外配文案/图标。

### 3.9 工厂路由

使用 `createBraintreeRoute` 工厂（GET 渲染 + POST transaction），本产品只提供 `clientTokenOptions` + `buildTransaction`，不改工厂。

### 3.10 已知限制 / 注意

- iframe 内文字样式只能用系统字体（自定义 web 字体不支持），故 `styles` 用 monospace 兜底贴近 Space Mono；iframe 内无法用 CSS 变量，写死对应 hex。
- Hosted Fields 容器需显式设置高度（iframe 不自带高度，见 styling.md）。
- `verifyCard result` 实际字段结构以 inspect 实测为准（probe-first），确认后再固定 liabilityShift 决策，结论记 `debug-log.md`。

## 4. 完成标准（可验证）

- [ ] `/braintree/server-sdk/hosted-fields` 渲染成功，三个字段为可输入 iframe，Pay 初始 disabled
- [ ] 测试卡 `4111 1111 1111 1111` + 3DS 关闭 → 交易成功 `✓ <status> · TX: <id>`
- [ ] 切 USD → EUR（reload）→ 普通卡 → 成功（merchantAccountId 一致）
- [ ] 开启 3DS + 3DS 卡 `5200 0000 0000 2151` → challenge → verified nonce 扣款成功
- [ ] 字段无效时 Pay 按钮 disabled，提交被 `getState()` 拦截
- [ ] 8 个事件全部在 console 出现
- [ ] client / hostedFields / threeDSecure / state / tokenizePayload / verifyCard result / transaction 均有 `[hf-PROBE]` inspect
- [ ] 输入卡号时卡种图标随之切换；amex 时 CVV 变 4 位、label 变 CID
- [ ] 后端日志打印完整 `buildTransaction` 参数
- [ ] New Payment（reset）后可重新支付
- [ ] tokenize 错误（空字段 / 无效卡）显示对应中文文案

## 5. 关联文档

- BE 设计：`docs/design/braintree/2026-06-18-design-be-hosted-fields.md`
- FE 设计：`docs/design/braintree/2026-06-18-design-fe-hosted-fields.md`
- 实现计划：`docs/plans/braintree/2026-06-18-plan-hosted-fields-v1.md`
- 参考文档：
  - `docs/reference/braintree/braintree-hosted-fields-overview.md`
  - `docs/reference/braintree/braintree-hosted-fields-setup-integration-v3.md`
  - `docs/reference/braintree/braintree-hosted-fields-styling.md`
  - `docs/reference/braintree/braintree-hosted-fields-events.md`
  - `docs/reference/braintree/braintree-hosted-fields-faq.md`
  - `docs/reference/braintree/braintree-web-HostedFields.md`
  - `docs/reference/braintree/braintree-web-hosted-fields-module.md`
  - `docs/reference/braintree/braintree-transaction-sale-node.md`
  - `docs/reference/braintree/simple-server.md`
- 总览：`docs/req/braintree/2026-06-11-req-braintree.md`
- 母架构设计：`docs/design/braintree/2026-06-11-design-be-braintree.md`
