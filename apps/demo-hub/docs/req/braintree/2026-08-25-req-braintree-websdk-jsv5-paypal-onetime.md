# 需求 — Braintree Web SDK + PayPal JS v5 一次性支付 Demo

> 日期：2026-08-25 · 路由：`/braintree/server-sdk/websdk-jsv5-paypal-onetime`
> 参考文档：`docs/reference/braintree/braintree-paypal-client-side-javascript-v3.md`、`docs/reference/braintree/braintree-paypal-one-time-payments-v3.md`、`docs/reference/braintree/braintree-web-PayPalCheckout.md`

## 1. 目标

在 demo-hub 中新增一个 Braintree `server-sdk` 产品 demo：

- 用 **Braintree Web SDK v3**（`braintree.paypalCheckout` 组件，`paypal-checkout.min.js`）+ **PayPal JS SDK v5**（`loadPayPalSDK()` 动态加载 + `paypal.Buttons()`）实现 **一次性支付（One-Time Checkout）**
- 买家点 PayPal 按钮 → PayPal 弹窗登录授权 → 回跳 → tokenize 拿 nonce → 服务端 `transaction.sale` 扣款 → 展示结果
- UI 风格与交互模式参考 dropin-ui（sandbox-card、金额/币种控件、结果展示），但不包含 3DS toggle（PayPal 无 3DS）
- 顺带复活 `dropin-ui.ejs` 废弃横幅中的 PayPal 死链（`/braintree/server-sdk/braintree-paypal` → 新 URL）

## 2. 硬性约束（用户明确要求）

| # | 约束 | 说明 |
|---|------|------|
| 1 | 集成路径必须是 **v3 组件路径**（`paypal-checkout.min.js`） | 即参考文档 1 的「loadPayPalSDK 与按钮渲染（v3）」部分，**不是** v6 组件路径（`paypal-checkout-v6.min.js` + `createOneTimePaymentSession`） |
| 2 | 实现按 one-time-payments 指南 | `createOrder` 内 `return paypalCheckoutInstance.createPayment({ flow: 'checkout', ... })`；`onApprove` 内 `tokenizePayment(data)` |
| 3 | `product_key = 'websdk-jsv5-paypal-onetime'` | 用户指定；URL 为 `/braintree/server-sdk/websdk-jsv5-paypal-onetime` |
| 4 | **不传 `fundingSource`** | `paypal.Buttons()` 不带 fundingSource 参数，让 PayPal SDK 自动渲染所有可用按钮（沙盒下通常 PayPal + Venmo） |
| 5 | 币种范围 **USD + EUR** | 跟随 dropin-ui：币种切换通过 `?currency=&amount=` reload（currency 必须在 `loadPayPalSDK` 与 `createPayment` 两处一致） |
| 6 | sdk_version 为 `server-sdk` | 项目实际名称（`web-sdk` 仅为旧文档残留），路由挂载 `app.use('/braintree/server-sdk', ...)` |
| 7 | 文档格式参考 dropin-ui | req / design（fe + be 分开）/ plan 四份文档，目录 `apps/demo-hub/docs/{req,design,plans}/braintree/` |

## 3. 关键设计决策（brainstorm 已确认）

### 3.1 一次性支付核心流程（v3 组件 + PayPal JS v5）

```
1. EJS 注入 window.DEMO = { clientToken, amount, currency, urls.transaction }
2. 加载 CDN：client.min.js + paypal-checkout.min.js（3.144.0）
3. braintree.client.create({ authorization: clientToken })
4. braintree.paypalCheckout.create({ client })
5. loadPayPalSDK({ currency, intent: 'capture' })   → 动态加载 PayPal JS SDK v5
6. paypal.Buttons({ createOrder, onApprove, onCancel, onError }).render('#paypal-button-container')
   - createOrder: () => inst.createPayment({ flow: 'checkout', amount, currency, intent: 'capture', ... })
   - onApprove: (data) => inst.tokenizePayment(data, cb) → payload.nonce
7. 前端 POST nonce → 服务端 transaction.sale → 展示结果
```

### 3.2 金额变更策略（v3 路径优势）

- `createOrder` 回调**每次点击时执行**，从 DOM 读取当前金额 → 金额变更**无需重建按钮组件**（对比 dropin-ui 需要 `updateConfiguration` 或 teardown）
- 币种变更必须 reload（currency 在 `loadPayPalSDK` 时固定，无法运行时改）

### 3.3 前端 → 后端 POST 字段

```json
{
  "nonce":        "tokenize 返回的 payment method nonce",
  "deviceData":   "可选，本 demo 不采集（无 dataCollector）",
  "paymentType":  "payload.type（恒为 PayPalAccount）",
  "amount":       "字符串金额",
  "currency":     "USD | EUR",
  "payerEmail":   "payload.details.email（可选）",
  "payerPhone":   "payload.details.phone（可选）",
  "payerCountry": "payload.details.countryCode（可选）"
}
```

### 3.4 `transaction.sale` 参数结构

服务端沿用 dropin-ui 的 buildTransaction 模式（bt-constants 常量，BT-1 规则）：

- `amount`、`paymentMethodNonce`、`merchantAccountId`（按币种选择，BT-2 规则：clientTokenOptions 与 buildTransaction 两处同时传）
- `customer` / `billing` / `shipping`：bt-constants 的 BILLING_* / SHIPPING_* 常量
- `options.submitForSettlement: true`
- `options.paypal = { description: C.PAYPAL_DESC, customField: C.PAYPAL_FIELD }`（paymentType === 'PayPalAccount'）
- `lineItems`（unitAmount = amount，与交易金额一致）、`descriptor`、`taxAmount`、`purchaseOrderNumber`
- PayPal 买家联系方式回传（BT-6 规则）：`extra.payerEmail` / `payerPhone` / `payerCountry` 覆盖 customer

### 3.5 按钮渲染（不传 fundingSource）

- `paypal.Buttons({ style: { layout: 'vertical', color: 'gold', shape: 'rect' } })`
- 不设置 `label`（多 funding 按钮共存时 label 会被忽略）
- 沙盒下自动渲染：PayPal 主按钮 + Venmo（若 PayPal 账户配置了 Venmo 渠道）；Pay Later 是否出现取决于资格
- `userAction: 'COMMIT'` → 按钮文案 "Pay Now"

### 3.6 已知限制

| # | 限制 | 说明 |
|---|------|------|
| 1 | 一次性支付不 vault | flow: 'checkout' 无法将 PayPal 账号存入 Vault（官方文档明确） |
| 2 | 无 3DS | PayPal 支付没有 3DS 流程（PayPal 自行风控） |
| 3 | Contact Module（shippingAddressOverride 联系方式）仅美国可用 | 本 demo 的 shippingAddressOverride 不含联系方式增强字段，只用基础地址 |
| 4 | Pay Later / Venmo 按钮是否出现由 PayPal 决定 | 沙盒下受商家 PayPal 账户配置影响，不保证一定渲染 |
| 5 | `deviceData` 不采集 | 与 dropin-ui 的 `dataCollector: true` 不同；PayPal 一次性支付 demo 不展示高级风控，保持精简 |

## 4. 完成标准（可验证）

- [ ] `/braintree/server-sdk/websdk-jsv5-paypal-onetime` 页面可访问，sandbox-card 布局与 dropin-ui 一致
- [ ] 页面加载后 PayPal 按钮自动渲染（不传 fundingSource，沙盒下显示 PayPal 主按钮）
- [ ] 点按钮 → PayPal 沙盒登录 → 授权 → 回跳 → 页面显示 ✓ + transactionId + transaction 状态 COMPLETED
- [ ] 服务端捕获 `purchase_units[0].payments.captures[0].status === 'COMPLETED'` 才视为成功（CLAUDE.md 支付规则；本 demo 通过 Braintree transaction.sale 的 result.success 判断，result.transaction.status 应展示）
- [ ] 弹窗内取消 → 页面显示取消提示（非错误）
- [ ] 修改金额后再次支付 → 服务端按新金额结算（lineItems.unitAmount 同步）
- [ ] USD ↔ EUR 切换 → reload → 按钮正常渲染、transaction 按对应 merchantAccountId 结算
- [ ] `dropin-ui.ejs` 废弃横幅 PayPal 链接指向新 URL，不再 404
- [ ] Supabase `demohub.products` 插入成功，重启 demo-hub 后首页出现新卡片
- [ ] 客户端 JS 包含 `inspect()` 探针（`[websdk-jsv5-paypal-onetime-PROBE]` 前缀），关键对象（paypalCheckout instance、createPayment opts、tokenizePayload、transaction）均打印

## 5. 关联文档

- 后端设计：`docs/design/braintree/2026-08-25-design-be-braintree-websdk-jsv5-paypal-onetime.md`
- 前端设计：`docs/design/braintree/2026-08-25-design-fe-braintree-websdk-jsv5-paypal-onetime.md`
- 实现计划：`docs/plans/braintree/2026-08-25-plan-braintree-websdk-jsv5-paypal-onetime-v1.md`
- 参考文档：`docs/reference/braintree/braintree-paypal-client-side-javascript-v3.md`（v3 组件路径）、`docs/reference/braintree/braintree-paypal-one-time-payments-v3.md`（一次性支付实现）、`docs/reference/braintree/braintree-web-PayPalCheckout.md`（组件 API）
- 模板参考：`apps/demo-hub/docs/req/braintree/2026-06-11-req-braintree-dropin-ui.md`
