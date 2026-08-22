# 设计文档 — Braintree 后端架构（demo-hub）

**日期：** 2026-06-11  
**状态：** 架构设计完成，待实现  
**关联需求：** `docs/req/braintree/2026-06-11-req-braintree.md`

---

## 请求流程（所有产品通用）

```
1. GET /braintree/server-sdk/{product}
   后端：gateway.clientToken.generate()
   → 注入 window.DEMO = { clientToken, urls: { transaction: '...' } }
   → 渲染 EJS 页面

2. 前端：braintree.client.create({ authorization: clientToken })
   → 各产品组件初始化（dropin / hostedFields / paypal / venmo / applepay / googlepay）
   → 用户操作完成 → 生成 paymentMethodNonce

3. POST /braintree/server-sdk/api/{product}/transaction
   body: { nonce, amount, ...extra }
   后端：gateway.transaction.sale(buildTransaction(nonce, amount, extra))
   → 返回 { transactionId, status } 或 error
```

与 PayPal 对比：

| | PayPal | Braintree |
|--|--------|-----------|
| 前端凭证 | clientId（SDK URL 参数） | clientToken（后端生成，注入页面） |
| 前端操作产物 | orderID | paymentMethodNonce |
| 后端扣款 | capture order | transaction.sale |
| 金额确定时机 | create-order（服务端） | transaction.sale（服务端） |

---

## 目录结构

```
src/routes/braintree/
├── CLAUDE.md
├── server-sdk/
│   ├── _config.js                   ← Braintree gateway 单例
│   ├── _factory.js                  ← 工厂函数
│   ├── dropin-ui.js
│   ├── hosted-fields.js
│   ├── paypal.js
│   ├── venmo.js
│   ├── applepay.js
│   ├── googlepay.js
│   ├── vault-card-setup-only.js
│   ├── vault-card-with-purchase.js
│   ├── vault-paypal-setup-only.js
│   └── vault-paypal-with-purchase.js
└── graphql/
    └── （同结构 10 个空文件，enabled: false）

src/views/braintree/
└── server-sdk/                      ← 10 个 EJS（同结构 graphql 占位）

src/public/js/braintree/
└── server-sdk/                      ← 10 个前端 JS
```

---

## `_config.js` — Gateway 单例

```js
const braintree = require('braintree')

const gateway = new braintree.BraintreeGateway({
  environment: braintree.Environment.Sandbox,
  merchantId:  process.env.BRAINTREE_MERCHANT_ID,
  publicKey:   process.env.BRAINTREE_PUBLIC_KEY,
  privateKey:  process.env.BRAINTREE_PRIVATE_KEY,
})

module.exports = { gateway }
```

---

## `_factory.js` — 工厂函数职责边界

**工厂管：**
- GET 路由：调 `gateway.clientToken.generate()` → 渲染 EJS
- POST 路由：接收 nonce + amount + extra → 调产品的 `buildTransaction` → `gateway.transaction.sale()` → 返回结果
- 成功判断：`result.success === true`（Braintree SDK 约定）
- 统一错误处理与返回格式

**每个产品文件管：**
- `buildTransaction(nonce, amount, extra)` — 完整 transaction body，只在产品文件里改
- EJS 需要的额外变量（如 applepay 需要传 `merchantId`）
- 产品特殊端点（vault 类产品有 customer 创建流程）

```js
// 工厂调用示例
module.exports = createBraintreeRoute({
  productKey: 'hosted-fields',
  view: 'braintree/server-sdk/hosted-fields',
  buildTransaction: function (nonce, amount, extra) {
    return {
      amount,
      paymentMethodNonce: nonce,
      options: { submitForSettlement: true },
    }
  },
})
```

---

## 3DS 设计

### Hosted Fields — 手动 verifyCard()

```
前端流程：
1. hostedFields.tokenize() → rawNonce
2. threeDSecure.verifyCard({ nonce: rawNonce, amount, ... }) → verifiedNonce + liabilityShift
3. POST transaction with verifiedNonce

liabilityShift 决策（参考 PayPal ACDC 规则）：
- 'YES' | 'POSSIBLE' → 直接 transaction
- 'NO' + enrollment N/U/B → transaction（未入会）
- 'NO' + 其他 → 拒绝
- 'UNKNOWN' → 提示重试
```

### Drop-in UI — 内置 3DS

Drop-in UI 通过 `threeDSecure` 配置项自动处理，无需手动调用 `verifyCard()`：

```js
braintree.dropin.create({
  authorization: clientToken,
  container: '#dropin-container',
  threeDSecure: { amount },   // 传金额，SDK 内部处理验证流程
})
```

---

## Vault 设计

Braintree vault 核心模型：**Customer（买家档案）→ PaymentMethod（支付方式）**

> **2026-07-23 更新：** 原规划的 4 个按支付方式拆分的品牌专属 key（`vault-card-setup-only` / `vault-card-with-purchase` / `vault-paypal-setup-only` / `vault-paypal-with-purchase`）已废弃，从未实现，Supabase 中对应行已删除。实际落地为 Drop-in / Hosted Fields 层面的通用 vault demo。
>
> **2026-08-22 更新：** vault demo 已扩展为下表 4 个（Drop-in 3 + Hosted Fields 1）。

| product_key | 流程 |
|-------------|------|
| dropin-vault-with-purchase | Drop-in UI（card/PayPal/Venmo/Apple Pay/Google Pay 任一）→ 前端可编辑 Customer ID（默认自动生成）→ 后端 `transaction.sale`（`customer.id` + `options.storeInVaultOnSuccess: true`）→ 新建 Customer + 存 Vault + 完成扣款 |
| dropin-vault-without-purchase | Drop-in UI → 可编辑 Customer ID → 后端 `paymentMethod.create`（`verifyCard: true`）纯签约 + 卡片校验，**不扣款** → 新建 Customer + 存 Vault |
| dropin-vault-return-buyer | 回头买家：client token 带 `customerId`（GET 先 `customer.find` 降级）→ Drop-in 显示已存支付方式 → 选中/新增 → `transaction.sale` |
| hosted-fields-vault-with-purchase | Hosted Fields 自定义卡片字段（仅信用卡）→ Save card 复选框（默认勾选）+ 可编辑 Customer ID → 勾选时后端 `transaction.sale`（先查后分流 `customer.id`/`customerId` + `options.storeInVaultOnSuccess: true`）→ 存 Vault + 扣款；未勾选=普通扣款不 vault |

详见：
- 需求：`docs/req/braintree/2026-07-23-req-dropin-vault-with-purchase.md`、`…/2026-08-20-req-dropin-vault-without-purchase.md`、`…/2026-08-21-req-dropin-vault-return-buyer.md`、`…/2026-08-22-req-hosted-fields-vault-with-purchase.md`
- 设计：各 demo 对应的 `docs/design/braintree/*-design-{be,fe}-*.md`
- 计划：各 demo 对应的 `docs/plans/braintree/*-plan-*-v1.md`

> 具体参数（`storeInVault` vs `storeInVaultOnSuccess`，PayPal/Venmo 走 vault 是否需要额外参数）在实现阶段按实测调整，记 `docs/debug-log.md`。

---

## Supabase 数据

> **2026-07-23 更新：** 以下反映当前实际状态（已删除未实现的 `paypal`/`venmo`/`applepay`/`googlepay`/4 个 vault 占位行）。
>
> **2026-08-22 更新：** vault demo 增至 4 个（含 Hosted Fields Vault），全清单 7 个 product_key（`hosted-fields-vault-with-purchase` 的 SQL 待用户在 Supabase 手动执行）。

```sql
-- server-sdk 产品（已实现，enabled: true）
INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES
  ('braintree', 'server-sdk', 'dropin-ui',                          'Drop-in UI',                          'Pre-built payment UI with card, PayPal, Venmo, Apple Pay, Google Pay', true, 1),
  ('braintree', 'server-sdk', 'hosted-fields',                      'Hosted Fields',                       'Custom card UI with 3D Secure', true, 2),
  ('braintree', 'server-sdk', 'dropin-vault-with-purchase',         'Drop-in Vault (w/ Purchase)',         'Vault a new customer''s payment method while completing a purchase', true, 3),
  ('braintree', 'server-sdk', 'dropin-vault-without-purchase',      'Drop-in Vault (No Purchase)',         'Vault a new customer''s payment method with card verification — no purchase', true, 4),
  ('braintree', 'server-sdk', 'dropin-vault-return-buyer',          'Drop-in Vault (Return Buyer)',        'Returning customer pays again using a saved payment method (client token with customerId)', true, 5),
  ('braintree', 'server-sdk', 'dropin-auto-vs-manual',              'Drop-in Auto-submit vs Manual-submit','Side-by-side Drop-in: external flows auto-submit vs manual Pay click', true, 6),
  ('braintree', 'server-sdk', 'hosted-fields-vault-with-purchase',  'Hosted Fields Vault (With Purchase)', 'Custom card fields (PCI SAQ A) that vault a new customer''s card while charging — server-side storeInVaultOnSuccess', true, 7);
```

> 之前规划但从未实现、已从 Supabase 删除的占位 key：`paypal`、`venmo`、`applepay`、`googlepay`、`vault-card-setup-only`、`vault-card-with-purchase`、`vault-paypal-setup-only`、`vault-paypal-with-purchase`（server-sdk 与 graphql 各一份）。如需实现，走「新增支付产品 Demo 流程」重新规划，不直接复用旧 SQL。

---

## 颜色登记（DESIGN.md）

Braintree 品牌色为深蓝 `#1F3F7A`，需在 `apps/demo-hub/DESIGN.md` 的「Provider Color Map」和「SDK 深浅色表」新增：

- Provider: `braintree` → `#1F3F7A`（深蓝）
- `server-sdk`：深色 + 浅色各一档（参考现有 PayPal / jssdk-v5 写法）
- `graphql`：同品牌色系，另一档深浅

---

## 待确认（实现阶段）

- [ ] Vault：`storeInVault` vs `storeInVaultOnSuccess` 具体参数（实测后定）
- [ ] Customer 查找策略：每次新建还是按 merchant_customer_id 复用？
- [ ] GraphQL API 版本与鉴权方式（第二阶段再议）
- [ ] ACH Direct Debit（TODO，账号开通后再做）
