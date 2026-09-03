# 需求 — Braintree Web SDK + PayPal JS v5 一次性支付（Direct Script Tag Load）

> 日期：2026-09-03 · 路由：`/braintree/server-sdk/websdk-jsv5-paypal-onetime-direct-load`
> 参考文档：`docs/reference/braintree/braintree-paypal-client-side-javascript-v3.md`、`docs/reference/braintree/braintree-paypal-one-time-payments-v3.md`、`docs/reference/braintree/braintree-web-PayPalCheckout.md`

## 1. 目标

在 demo-hub 中新增一个 Braintree `server-sdk` 产品 demo，与已有的 `websdk-jsv5-paypal-onetime`（2026-08-25）组成**同一集成路径的两种 SDK 加载方式对照**：

- **已存在**：`websdk-jsv5-paypal-onetime` — Braintree `loadPayPalSDK()` 动态加载 PayPal JS SDK v5（client-id 由 Braintree 从 client token 配置自动注入）
- **本 demo**：`websdk-jsv5-paypal-onetime-direct-load` — **商户手动 `<script src>` 直接加载 PayPal JS SDK v5**（client-id 显式取自 env），即 client-side 参考文档的「方式二 / Script 标签加载方式」

除「SDK 由谁加载」外，其余**完全照搬** `websdk-jsv5-paypal-onetime`：UI 结构、createPayment 参数、tokenize 链路、POST 字段、`transaction.sale` 参数、币种/金额交互、探针规范均保持一致，便于开发者对比两种加载方式的差异。

## 2. 硬性约束（用户明确要求）

| # | 约束 | 说明 |
|---|------|------|
| 1 | 集成路径必须是 **v3 组件路径**（`paypal-checkout.min.js`） | 不是 v6（`paypal-checkout-v6.min.js` + `createOneTimePaymentSession`） |
| 2 | **手动 script tag 加载 PayPal JS SDK v5** | `<script src="https://www.paypal.com/sdk/js?client-id=...">`，**不调用 `loadPayPalSDK()`**；参考文档已确认「方式一（loadPayPalSDK）/ 方式二（script tag）两者均可」 |
| 3 | client-id **显式取自 env**，不得硬编码 | 新环境变量 `BRAINTREE_US_PAYPAL_CLIENT_ID`（Braintree 沙盒控制面板 → PayPal Options → Client ID；已由用户写入 `.env`）；env 缺失时 GET 返回 500 并带明确报错（与 `_config.js` 网关凭据缺失行为一致） |
| 4 | 一次性支付实现按 one-time-payments 指南 | `createOrder` 内 `return paypalCheckoutInstance.createPayment({ flow: 'checkout', ... })`；`onApprove` 内 `tokenizePayment(data)`；不使用 `purchase_units` / `actions.order.create` |
| 5 | `product_key = 'websdk-jsv5-paypal-onetime-direct-load'` | 用户指定（brainstorm 问题 1 确认）；URL `/braintree/server-sdk/websdk-jsv5-paypal-onetime-direct-load` |
| 6 | **除 SDK 加载方式外，UI / 流程 / 参数完全照搬 `websdk-jsv5-paypal-onetime`** | 用户明确要求（prompt 4.5）：EJS 结构、按钮渲染（不传 fundingSource、style vertical/gold/rect、`userAction: 'COMMIT'`）、POST body、`transaction.sale`（bt-constants + BT-2/BT-6）、USD/EUR reload、探针规范 |
| 7 | 币种范围 **USD + EUR** | 跟随兄弟 demo：`?currency=&amount=` reload 刷新 clientToken 与 SDK script URL |
| 8 | sdk_version 为 `server-sdk` | 项目实际名称，路由挂载 `app.use('/braintree/server-sdk', ...)` |
| 9 | 文档格式参考 dropin-ui 家族 | req / design（fe + be 分开）/ plan 四份文档，目录 `apps/demo-hub/docs/{req,design,plans}/braintree/` |
| 10 | 本会话只交付文档 + SQL | 代码实现下一步执行（brainstorm 问题 3 确认） |

## 3. 关键设计决策（brainstorm 已确认）

### 3.1 两种 SDK 加载方式对照（本 demo 的核心差异）

```
兄弟 demo websdk-jsv5-paypal-onetime（Braintree 托管加载）:
  1. EJS 注入 window.DEMO = { clientToken, amount, currency, urls.transaction }
  2. CDN 加载 client.min.js + paypal-checkout.min.js（3.144.0）
  3. braintree.client.create({ authorization }) → braintree.paypalCheckout.create({ client })
  4. paypalCheckoutInstance.loadPayPalSDK({ currency, intent, components, ... }, cb)
     → Braintree 内部取 client-id（client token 配置）、拼 URL、动态插 script
  5. loadSDKErr 回调成功 → renderButtons()

本 demo websdk-jsv5-paypal-onetime-direct-load（商户手动加载）:
  1. EJS 注入 window.DEMO = { clientToken, amount, currency, urls.transaction }（同左）
  2. EJS 直接输出 <script src="https://www.paypal.com/sdk/js?client-id=<env>&..."></script>
     （client-id / currency / 其余参数由服务端从 env + req.query 拼接，全部显式可见）
  3. CDN 加载 client.min.js + paypal-checkout.min.js（3.144.0）（同左）
  4. braintree.client.create({ authorization }) → braintree.paypalCheckout.create({ client })(同左)
  5. 等待 window.paypal 就绪（SDK script 异步引导加载，需轮询探测）→ renderButtons()
  6. renderButtons 及之后链路与兄弟 demo 完全一致
```

- 参考依据：client-side 参考文档「方式二」+ `braintree-web-PayPalCheckout.md` 的「Checkout Flow with PayPal SDK」示例（script tag + `createPayment`/`tokenizePayment` 与 `loadPayPalSDK` 方式完全同构）
- **教学价值**：演示「商户自己提供 client-id」的集成形态 —— 文档指出 PayPal Client ID 须取 Braintree 控制面板 Settings → Account Settings → PayPal → Options → PayPal Client ID（沙盒/生产 ID 不同，本 demo 用沙盒）

### 3.2 SDK 参数位置迁移（loadPayPalSDK options → script URL query params）

兄弟 demo 传给 `loadPayPalSDK` 的 options 在本 demo 中全部落到 script URL query params：

| loadPayPalSDK options（兄弟 demo） | script URL query param（本 demo） | 值 |
|---|---|---|
| `currency` | `currency` | `USD` / `EUR`（服务端按 `req.query.currency`） |
| `intent` | `intent` | `capture` |
| `components` | `components` | `buttons,messages` |
| `'buyer-country'` | `buyer-country` | `US` |
| `commit` | `commit` | `true` |
| `'disable-funding'` | `disable-funding` | `bancontact,blik,eps,giropay,ideal,mercadopago,mybank,p24,sepa,sofort` |
| `'enable-funding'` | `enable-funding` | `paylater,venmo` |

URL 由服务端拼接（仓库既有模式：PayPal v5 demo 的 `sdkUrl` 即由 env client-id 拼成），经 EJS 渲染变量注入视图。

### 3.3 client-id 来源与 env 缺失守卫

- 新环境变量：`BRAINTREE_US_PAYPAL_CLIENT_ID`（沙盒 PayPal client-id，与 Braintree 网关关联的 PayPal 账户；**不可**复用 `PAYPAL_CN_CLIENT_ID` / `PAYPAL_US_CLIENT_ID`）
- `.env.example` 同步补一行（注释说明取值位置）
- GET handler 中 `buildSdkUrl(currency)` 若 env 缺失 → throw 明确报错 → 工厂 catch → 500（提示信息含变量名）

### 3.4 金额 / 币种交互（与兄弟 demo 一致）

- 金额：`createOrder` 每次点击从 `#demo-amount` 读取 → 变更无需重建按钮组件
- 币种：`#demo-currency` change → `?currency=&amount=` **reload** —— 原因：script URL `currency` 参数在页面加载时固定，且不同币种对应不同 merchantAccountId 需要新 clientToken（BT-2 规则）

### 3.5 前端 → 后端 POST 字段（照搬）

```json
{
  "nonce":        "tokenize 返回的 payment method nonce",
  "paymentType":  "payload.type（恒为 PayPalAccount）",
  "amount":       "字符串金额",
  "currency":     "USD | EUR",
  "payerEmail":   "payload.details.email（可选）",
  "payerPhone":   "payload.details.phone（可选）",
  "payerCountry": "payload.details.countryCode（可选）"
}
```

### 3.6 `transaction.sale` 参数结构（照搬兄弟 demo）

与 `websdk-jsv5-paypal-onetime` 的 `buildTransaction` 完全一致（详见其 design-be 文档 §6）：

- `amount`、`paymentMethodNonce`、`merchantAccountId`（按币种，BT-2 两处同时传）
- `customer` / `billing` / `shipping` = bt-constants 的 BILLING_* / SHIPPING_* 常量 + internationalPhone
- `options.submitForSettlement: true`；`paymentType === 'PayPalAccount'` → `options.paypal = { description: C.PAYPAL_DESC, customField: C.PAYPAL_FIELD }`
- `lineItems`（unitAmount = amount）、`descriptor`、`taxAmount`、`purchaseOrderNumber`（Level 2）
- PayPal 买家联系方式回传（BT-6）：`extra.payerEmail` / `payerPhone` / `payerCountry` 覆盖 customer（+ shipping phone）

### 3.7 按钮渲染（照搬）

- `paypal.Buttons({ style: { layout: 'vertical', color: 'gold', shape: 'rect' } })`，不传 fundingSource（自动渲染可用来源）
- `userAction: 'COMMIT'` + script URL `commit=true` → 按钮文案 "Pay Now"
- `displayName` / `enableShippingAddress` / `shippingAddressEditable: false` / `shippingAddressOverride` / `lineItems` / `amountBreakdown` 与兄弟 demo 逐项一致

### 3.8 已知限制

| # | 限制 | 说明 |
|---|------|------|
| 1 | 一次性支付不 vault | `flow: 'checkout'` 官方语义：不保存 PayPal 账号（要 vault 走 Checkout-with-Vault 指南） |
| 2 | 无 3DS | PayPal 支付无 3DS 流程 |
| 3 | Contact Module 仅美国 | shippingAddressOverride 只用基础地址字段 |
| 4 | Pay Later / Venmo 渲染不确定 | 由 PayPal 账户配置与买家资格决定 |
| 5 | `deviceData` 不采集 | 与 dropin-ui 的 dataCollector 不同，保持精简 |
| 6 | **新增（direct-load 专属）**：client-id 需商户手动维护 | 换 PayPal 账户/环境时需同步更新 env；漏配时页面 500 提示（vs 兄弟 demo 由 Braintree 自动注入，无此负担）——这正是两种方式的差异点 |
| 7 | **新增（direct-load 专属）**：window.paypal 就绪需探测 | `paypal.com/sdk/js` 引导脚本异步加载真实 SDK，业务 JS 不能假设 script 标签解析完即可用 `window.paypal.Buttons`，需轮询等待 + 超时提示 |
| 8 | **待验证**：手动加载与 `loadPayPalSDK` 的 SDK URL 参数差异 | loadPayPalSDK 是否注入额外默认参数（locale 等）需 Network 面板实测对比后记录结论（见 plan 风险 1） |

## 4. 完成标准（可验证）

- [ ] `/braintree/server-sdk/websdk-jsv5-paypal-onetime-direct-load` 页面可访问，sandbox-card 布局与兄弟 demo / dropin-ui 一致
- [ ] 页面 HTML 中存在显式 `<script src="https://www.paypal.com/sdk/js?client-id=<env值>&currency=...&intent=capture&...">`，参数齐全
- [ ] 页面加载后 PayPal 按钮自动渲染（不传 fundingSource）
- [ ] 点按钮 → PayPal 沙盒登录授权 → 回跳 → 自动 tokenize → 自动 POST → 页面显示 ✓ + transactionId + status（settled/settling）
- [ ] 弹窗内取消 → 显示取消提示（非错误）
- [ ] 修改金额后再次支付 → 服务端按新金额结算（lineItems.unitAmount 同步）
- [ ] USD ↔ EUR 切换 → reload → script URL currency 同步更新 → transaction 按对应 merchantAccountId 结算
- [ ] 临时移除 env 变量 → GET 500 且报错信息指明 `BRAINTREE_US_PAYPAL_CLIENT_ID`
- [ ] 客户端 JS 包含 `inspect()` 探针（`[websdk-jsv5-paypal-onetime-direct-load-PROBE]` 前缀），关键对象均打印
- [ ] Supabase `demohub.products` 插入成功（SQL 见 plan Step 6），重启 demo-hub 后首页出现新卡片
- [ ] Network 面板对比两 demo 的 paypal SDK 请求，参数差异已记录结论

## 5. 关联文档

- 后端设计：`docs/design/braintree/2026-09-03-design-be-braintree-websdk-jsv5-paypal-onetime-direct-load.md`
- 前端设计：`docs/design/braintree/2026-09-03-design-fe-braintree-websdk-jsv5-paypal-onetime-direct-load.md`
- 实现计划：`docs/plans/braintree/2026-09-03-plan-braintree-websdk-jsv5-paypal-onetime-direct-load-v1.md`
- 参考文档：`docs/reference/braintree/braintree-paypal-client-side-javascript-v3.md`（方式二：Script 标签加载）、`docs/reference/braintree/braintree-paypal-one-time-payments-v3.md`（一次性支付实现）、`docs/reference/braintree/braintree-web-PayPalCheckout.md`（组件 API / Checkout Flow with PayPal SDK）
- 兄弟 demo（复制来源）：`apps/demo-hub/docs/{req,design,plans}/braintree/2026-08-25-*-braintree-websdk-jsv5-paypal-onetime.md`
- 模板参考：`apps/demo-hub/docs/req/braintree/2026-06-11-req-braintree-dropin-ui.md`
