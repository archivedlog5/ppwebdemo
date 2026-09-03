# 后端设计 — Braintree Web SDK + PayPal JS v5 一次性支付（Direct Script Tag Load）

> 日期：2026-09-03 · 文件：`src/routes/braintree/server-sdk/websdk-jsv5-paypal-onetime-direct-load.js`
> 路由：`/braintree/server-sdk/websdk-jsv5-paypal-onetime-direct-load`（GET）+ `/braintree/server-sdk/api/websdk-jsv5-paypal-onetime-direct-load/transaction`（POST）
> 参考：`apps/demo-hub/docs/design/braintree/2026-06-11-design-be-braintree-dropin-ui.md`（模板）、`apps/demo-hub/docs/design/braintree/2026-08-25-design-be-braintree-websdk-jsv5-paypal-onetime.md`（兄弟 demo，后端主体与之完全一致）

## 1. 路由清单

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/braintree/server-sdk/websdk-jsv5-paypal-onetime-direct-load` | 生成 clientToken → 拼 PayPal SDK URL → 渲染 EJS 视图 |
| POST | `/braintree/server-sdk/api/websdk-jsv5-paypal-onetime-direct-load/transaction` | nonce + amount → `transaction.sale` → 返回结果 JSON |

挂载方式（`app.js` server-sdk 块末尾）：

```js
app.use(btSdk, require('./routes/braintree/server-sdk/websdk-jsv5-paypal-onetime-direct-load'))
```

## 2. 为什么用工厂 + 一处工厂扩展

使用 `_factory.js` 的 `createBraintreeRoute({ productKey, view, buildTransaction, extraVars, clientTokenOptions })`，与全部 braintree server-sdk demo 一致。本 demo 需要自定义：

| 回调 | 用途 |
|------|------|
| `clientTokenOptions(req)` | 按币种选 merchantAccountId（BT-2，与兄弟 demo 相同） |
| `buildTransaction(nonce, amount, extra)` | 构造 `transaction.sale` 参数（与兄弟 demo **完全相同**，见 §6） |
| `extraVars(req)` | **函数形式**：按 `req.query.currency` 动态生成 `paypalSdkUrl` 注入视图（兄弟 demo 无此需求） |

### `_factory.js` 小扩展（向后兼容，唯一涉及既有文件的改动）

当前工厂把 `extraVars` 当作**静态对象**直接展开进 render locals。本 demo 的 SDK URL 依赖 `req.query.currency`，需要**函数形式**。改动仅一处，静态用法不受影响：

```js
// _factory.js  GET handler 内，改动前：
res.render(view, { ..., ...extraVars })

// 改动后：
const vars = typeof extraVars === 'function' ? extraVars(req) : extraVars
res.render(view, { ..., ...vars })
```

理由：直接复写自定义 GET 会丢失工厂统一的 clientToken/视图变量/错误处理；函数化 extraVars 是最小、向后兼容的改动（PayPal 侧 v5 demo 亦有 `sdkUrl` 注入需求，属同类模式）。实现时确认既有 9 个 demo 均传静态对象或省略 → 无回归。

## 3. 常量文件

服务端常量来自 `src/config/bt-constants.js`（BT-1：路由整体 `const C = require(...)`），与兄弟 demo 完全一致（BILLING_* / SHIPPING_* / COUNTRY_DIAL_MAP / TAX_AMOUNT / PURCHASE_ORDER_NUMBER / LINE_ITEM_* / DESCRIPTOR_* / PAYPAL_DESC / PAYPAL_FIELD / SHIPPING_METHOD）。**bt-constants 无需改动。**

新增常量只存在于本路由文件顶部（SDK URL 参数，与前端无关、不共享）：

```js
// ── PayPal JS SDK script URL 参数（原兄弟 demo loadPayPalSDK options → query params）──
const PAYPAL_SDK_URL_BASE = 'https://www.paypal.com/sdk/js'
const PAYPAL_SDK_PARAMS = [
  'intent=capture',
  'components=buttons,messages',
  'buyer-country=US',
  'commit=true',
  'disable-funding=bancontact,blik,eps,giropay,ideal,mercadopago,mybank,p24,sepa,sofort',
  'enable-funding=paylater,venmo',
]
```

## 4. 环境变量

| 变量 | 用途 | 状态 |
|------|------|------|
| `BRAINTREE_US_MERCHANT_ID` / `BRAINTREE_US_PUBLIC_KEY` / `BRAINTREE_US_PRIVATE_KEY` | 网关凭据（`_config.js` 懒加载，sandbox） | 已有 |
| `BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID` / `BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID` | USD / EUR merchantAccountId | 已有 |
| `BRAINTREE_US_PAYPAL_CLIENT_ID` | **新增**：Braintree 关联 PayPal 账户的沙盒 client-id（Braintree 沙盒控制面板 → Settings → Account Settings → PayPal → Options → PayPal Client ID） | 用户已写入 `.env`；实施时同步补 `.env.example` 一行 |

> ⚠️ 不可复用 `PAYPAL_CN_CLIENT_ID` / `PAYPAL_US_CLIENT_ID`（PayPal 自家 demo 的 app，tokenize 无法通过 Braintree 关联校验）。

## 5. GET handler

工厂默认实现，三个回调配合：

```js
// 1) clientTokenOptions —— 与兄弟 demo 相同（BT-2）
clientTokenOptions: function (req) {
  var currency = req.query.currency || 'USD'
  var mid = currency === 'EUR'
    ? process.env.BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
    : process.env.BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID
  return mid ? { merchantAccountId: mid } : {}
},

// 2) SDK URL 构造（路由文件内 helper）
function buildPaypalSdkUrl(currency) {
  var clientId = process.env.BRAINTREE_US_PAYPAL_CLIENT_ID
  if (!clientId) {
    throw new Error(
      '[websdk-jsv5-paypal-onetime-direct-load] BRAINTREE_US_PAYPAL_CLIENT_ID 未配置 —— ' +
      '请在 .env 填写 Braintree 控制面板 PayPal Options 的沙盒 Client ID（参照兄弟 demo 用 loadPayPalSDK 时自动注入的 client-id）'
    )
  }
  return PAYPAL_SDK_URL_BASE + '?client-id=' + clientId +
    '&currency=' + currency + '&' + PAYPAL_SDK_PARAMS.join('&')
}

// 3) extraVars（函数形式，§2 工厂扩展后可用）
extraVars: function (req) {
  var currency = req.query.currency || 'USD'
  return { paypalSdkUrl: buildPaypalSdkUrl(currency) }
},
```

视图变量（工厂注入 + extraVars）：`title / provider / sdkVersion / currentProductKey / currentSdkVersion / sidebarProducts / showSidebar / clientToken / defaultAmount / currency / paypalSdkUrl`。EJS 用 `window.DEMO = { clientToken, amount, currency, urls }` + `<%- paypalSdkUrl %>` 输出 script tag（细节见 design-fe §2/§3）。

**env 缺失行为**：`buildPaypalSdkUrl` throw → 工厂 GET catch → `500 Failed to load demo: <报错信息>`，与 `_config.js` 网关凭据缺失的处理路径一致。

## 6. POST handler 与 `buildTransaction`

工厂 POST 端点不变（验 nonce → 金额校验 → buildTransaction → sale → 结果 JSON）。

`buildTransaction(nonce, amount, extra)` **与兄弟 demo `websdk-jsv5-paypal-onetime` 完全相同**（一次性支付链路不因 SDK 加载方式而变），完整结构见 `docs/design/braintree/2026-08-25-design-be-braintree-websdk-jsv5-paypal-onetime.md` §6，实现时直接复制该函数并替换：
- console.log 前缀 `[websdk-jsv5-paypal-onetime]` → `[websdk-jsv5-paypal-onetime-direct-load]`

参数要点（照搬，逐项核对）：

| 参数 | 内容 |
|------|------|
| `amount` / `paymentMethodNonce` | 工厂传入 |
| `merchantAccountId` | 按 `extra.currency` 选（EUR → EUR mid，否则 USD mid），与 clientToken 一致（BT-2） |
| `orderId` | `"DEMO-BT-" + Date.now()` |
| `customer` / `billing` | bt-constants 常量 + internationalPhone（COUNTRY_DIAL_MAP） |
| `shipping` | SHIPPING_* 常量 + `shippingMethod: C.SHIPPING_METHOD` + internationalPhone |
| `taxAmount` / `purchaseOrderNumber` | Level 2 |
| `lineItems[0]` | C.LINE_ITEM_*，`unitAmount = amount`、`totalAmount = amount` |
| `descriptor` | name / phone / url |
| `options.submitForSettlement` | `true` |
| `paymentType === 'PayPalAccount'` | `options.paypal = { description: C.PAYPAL_DESC, customField: C.PAYPAL_FIELD }`；`extra.payerEmail` 覆盖 `customer.email`；`extra.payerPhone`（+ `payerCountry` → dial code）覆盖 customer / shipping 的 internationalPhone（BT-6） |

**paymentType 对应表**：本 demo 只产生 `PayPalAccount`（无卡 / ApplePay / Venmo 分支）。

## 7. POST 响应

工厂默认，与兄弟 demo 一致：

- 成功：`{ transactionId, status, paymentInstrumentType: "paypal_account", transaction }`
- 失败：`400 { error: result.message }`（网关拒绝）或 `500 { error }`（服务端异常）

## 8. merchantAccountId 选择原理（BT-2）

与兄弟 demo / dropin-ui 相同：GET clientToken 与 POST sale 两处都按币种选择 merchantAccountId；币种切换 reload 页面（新 clientToken + 新 SDK URL）。

## 9. 3DS 对后端的影响

**无**。PayPal 支付无 3DS 流程，buildTransaction 无需 3DS 相关参数。

## 10. 成功标准（后端）

- [ ] GET 正常渲染；EUR/USD 下 clientToken 含对应 merchantAccountId，`paypalSdkUrl` 含正确 client-id + currency
- [ ] `.env` 临时移除 `BRAINTREE_US_PAYPAL_CLIENT_ID` → GET 500，报错信息包含变量名与取值指引
- [ ] `_factory.js` 函数化 extraVars 改动后，既有 9 个 server-sdk demo 回归通过（GET 200）
- [ ] POST 用沙盒 PayPal nonce → sale 成功 → 返回 settled/settling 状态
- [ ] `options.paypal.description/customField` 出现在 transaction 中
- [ ] 传 `payerEmail` 时 `customer.email` 被买家真实邮箱覆盖（BT-6）
- [ ] 无 nonce → 400；非法金额 → 回落默认 10.00
