# 需求 — Braintree Web SDK + PayPal JS v5 Vaulted Payments(纯 Vault,无扣款)Demo

> 日期：2026-09-04 · 路由：`/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase`
> 参考文档：`docs/reference/braintree/braintree-paypal-vaulted-payments-v3.md`（官方 Vault flow 指南 v3，2026-09-04 抓取）、`docs/reference/braintree/braintree-paypal-client-side-javascript-v3.md`、`docs/reference/braintree/braintree-web-PayPalCheckout.md`

## 1. 目标

在 demo-hub 中新增一个 Braintree `server-sdk` 产品 demo：

- 用 **Braintree Web SDK v3**（`braintree.paypalCheckout` 组件，`paypal-checkout.min.js`）+ **PayPal JS SDK v5**（`loadPayPalSDK({ vault: true })` 动态加载 + `paypal.Buttons()`）实现 **Vaulted Payments（纯 Vault flow）**
- 买家点 PayPal 按钮 → PayPal 弹窗登录、同意 **Billing Agreement** → 回跳 → tokenize 拿 nonce → 服务端 `PaymentMethod.create` 把 PayPal 账号存入 Braintree Vault（挂到指定 demo customer）→ 展示 paymentMethodToken / 买家信息
- **全程不发生任何扣款**，页面不出现金额与币种（官方 Vault flow 本身不显示金额，currency presentment N/A）
- 与 `dropin-vault-without-purchase`、`hosted-fields-vault-without-purchase` 形成同一家族（本 demo 为其 PayPal JS v5 版），UI 结构参考 `websdk-jsv5-paypal-onetime` 的 sandbox-card 设计

## 2. 硬性约束（用户明确要求）

| # | 约束 | 说明 |
|---|------|------|
| 1 | 集成路径必须是 **v3 组件路径**（`paypal-checkout.min.js` + `flow: 'vault'`） | 不是 v6 组件路径（`createBillingAgreementSession` 等属 v6） |
| 2 | **纯 Vault 存储，不扣款** | 服务端只做 `PaymentMethod.create`，不调用 `transaction.sale`；POST 端点命名 `/vault` 而非 `/transaction` |
| 3 | `product_key = 'websdk-jsv5-paypal-vault-without-purchase'` | 用户指定；URL 为 `/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase` |
| 4 | PayPal SDK **loadPayPalSDK 动态加载** | `loadPayPalSDK({ vault: true })`，client-id 由 Braintree 自动注入，无需新增 env；不做 direct-load 变体 |
| 5 | **金额与币种彻底去掉** | UI 无金额/币种控件；服务端无 amount/currency/merchantAccountId 逻辑（固定 US 默认 merchant account） |
| 6 | 官方 vault 指南页面抓取到 `docs/reference/braintree` | 已产出 `braintree-paypal-vaulted-payments-v3.md`（命名参考同目录 one-time-payments 系列） |
| 7 | 文档格式参考 websdk-jsv5-paypal-onetime | req / design（fe + be 分开）/ plan 四份文档，目录 `apps/demo-hub/docs/{req,design,plans}/braintree/` |
| 8 | SQL 交给用户自行执行 | 本任务只产出 INSERT SQL，不操作数据库 |
| 9 | sdk_version 为 `server-sdk` | 项目实际名称（`web-sdk` 仅为旧文档残留），路由挂载 `app.use('/braintree/server-sdk', ...)` |

## 3. 关键设计决策（brainstorm 已确认）

### 3.1 Vault flow 核心流程（v3 组件 + PayPal JS v5）

```
1. EJS 注入 window.DEMO = { clientToken, urls.vault }
2. 加载 CDN：client.min.js + paypal-checkout.min.js（3.144.0）
3. braintree.client.create({ authorization: clientToken })
4. braintree.paypalCheckout.create({ client })
5. loadPayPalSDK({ vault: true })   → 动态加载 PayPal JS SDK v5（自动注入 client-id）
6. paypal.Buttons({ fundingSource: paypal.FUNDING.PAYPAL,
                    createBillingAgreement, onApprove, onCancel, onError }).render('#paypal-button-container')
   - createBillingAgreement: () => inst.createPayment({
       flow: 'vault',
       billingAgreementDetails: { description: 'CWEN5 PayPal Vault Demo' },
       enableShippingAddress: true, shippingAddressEditable: false,
       shippingAddressOverride: { bt-constants 地址 },
     })
   - onApprove: (data) => inst.tokenizePayment(data, cb) → payload.nonce
7. 前端 POST { nonce, customerId, payerEmail/payerPhone/payerCountry } → 服务端 /api/<key>/vault
   → PaymentMethod.create 存 Vault → 展示 token
```

### 3.2 与 onetime demo 的差异（vault 专属）

| # | 差异 | 说明 |
|---|------|------|
| 1 | 回调是 **`createBillingAgreement`** 而非 `createOrder` | vault flow 没有 order，只有 billing agreement |
| 2 | `flow: 'vault'`，**无 amount / currency / intent** | 与 onetime 的 `flow: 'checkout'` + amount/currency 相反 |
| 3 | `loadPayPalSDK({ vault: true })` | onetime 传 `{ currency, intent: 'capture' }` |
| 4 | 只渲染 **PayPal 主按钮**（显式 `fundingSource: paypal.FUNDING.PAYPAL`） | 官方 vault 指南示例即如此；vault flow 不支持 Pay Later，Venmo 也不参与 vault 授权 |
| 5 | 无金额/币种切换控件、无 `defaultAmount` | vault 弹窗不显示金额；币种逻辑整体移除 |
| 6 | 服务端 `PaymentMethod.create`（挂 customer） | 不走 transaction；响应返回 paymentMethod 而非 transaction |

### 3.3 前端 → 后端 POST 字段

```json
{
  "nonce":        "tokenize 返回的 payment method nonce",
  "customerId":   "demo-cust-<suffix>（页面输入，默认 00002）",
  "paymentType":  "payload.type（恒为 PayPalAccount）",
  "payerEmail":   "payload.details.email（可选，覆盖 customer.email，BT-6）",
  "payerPhone":   "payload.details.phone（可选）",
  "payerCountry": "payload.details.countryCode（可选）"
}
```

### 3.4 服务端 `POST /api/<key>/vault` 逻辑

复用 dropin-vault-without-purchase 的 find-first 模式：

1. `customer.find(customerId)` → 不存在则 `customer.create`（bt-constants 常量 + PayPal 买家联系方式覆盖，BT-6）
2. `paymentMethod.create({ customerId, paymentMethodNonce: nonce, options: { makeDefault: true } })`
   - PayPal 支付方式**无需 verifyCard**（CARD_BACKED_TYPES 之外）→ 不传 verificationMerchantAccountId
   - PayPal 无 3DS 流程
3. 响应：`{ token, customerId, paymentMethod: pm }`（完整对象供 response-data + inspect）

### 3.5 已知限制

| # | 限制 | 说明 |
|---|------|------|
| 1 | Vault flow 不支持 Pay Later | 官方明确：需要 Pay Later 走 Checkout with Vault |
| 2 | vault 弹窗不显示金额 | 官方 currency presentment N/A，金额展示是商家自己的事（本 demo 无金额，天然一致） |
| 3 | `deviceData` 不采集 | 官方要求：从 Vault 记录发起**非定期交易**时必须采集 device data。本 demo 纯存储不发交易 → 不引入 dataCollector；留给「从 Vault 扣款」类 demo |
| 4 | 返回老客户 "Change payment method" 不做 | 需要 client token 带 customerId + `autoSetDataUserIdToken` + One-time flow，超出首版范围 |
| 5 | `billingAgreementDescription` 参数名歧义 | 官方指南直接写 `billingAgreementDescription`，braintree-web 3.144 API 是 `billingAgreementDetails: { description }`。以 API reference 为准，探针打印核对（详见 design 文档） |
| 6 | 同一 customer 重复 vault 会追加多个 PayPal 支付方式 | 与 dropin vault 系列一致，属预期行为（可演示"一个客户多个账号"） |

## 4. 完成标准（可验证）

- [ ] `/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase` 页面可访问，sandbox-card 布局与 onetime 系列一致
- [ ] 页面无任何金额/币种控件；加载后仅渲染 PayPal 主按钮（fundingSource: PAYPAL）
- [ ] 点按钮 → PayPal 沙盒登录 → 同意 Billing Agreement → 回跳 → 页面显示 ✓ Vaulted + paymentMethodToken + customer + PayPal email
- [ ] 弹窗内取消 → 页面显示取消提示（非错误）
- [ ] 服务端成功标志 = `paymentMethod.create` 的 `result.success`，且响应带 `paymentMethod.token`
- [ ] 同一 customerId 可重复 vault（追加第二个 PayPal 支付方式）；换新后缀自动建新 customer
- [ ] Supabase `demohub.products` 插入成功（用户自行执行），重启 demo-hub 后首页出现新卡片
- [ ] 客户端 JS 含 `inspect()` 探针（`[websdk-jsv5-paypal-vault-without-purchase-PROBE]` 前缀），关键对象（paypalCheckout instance、createPayment opts、tokenizePayload、POST 响应）均打印
- [ ] 官方指南页已抓取至 `docs/reference/braintree/braintree-paypal-vaulted-payments-v3.md`

## 5. 关联文档

- 后端设计：`docs/design/braintree/2026-09-04-design-be-braintree-websdk-jsv5-paypal-vault-without-purchase.md`
- 前端设计：`docs/design/braintree/2026-09-04-design-fe-braintree-websdk-jsv5-paypal-vault-without-purchase.md`
- 实现计划：`docs/plans/braintree/2026-09-04-plan-braintree-websdk-jsv5-paypal-vault-without-purchase-v1.md`
- 参考文档：`docs/reference/braintree/braintree-paypal-vaulted-payments-v3.md`（官方 Vault flow 指南）、`docs/reference/braintree/braintree-paypal-client-side-javascript-v3.md`（v3 组件初始化）、`docs/reference/braintree/braintree-web-PayPalCheckout.md`（组件 API）
- 模板参考：`apps/demo-hub/docs/req/braintree/2026-08-25-req-braintree-websdk-jsv5-paypal-onetime.md`
