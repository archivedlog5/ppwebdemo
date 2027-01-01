# 设计：Embedded Path Demo（前端 + 后端 + 数据）

日期：2026-12-25 · 对应需求 `2026-12-25-req-embedded-path-demo.md`

> 标 **（待探针）** 的地方，是官方资料里没有细节、需要沙盒实测后再定型的点；代码里先按"最小假设"写，并保留探针。

## 1. 产品与路由

`provider = paypal`，新增 `sdk_version = embedded-v5`，三个产品，各一个路由文件：

| product_key | 页面路由 | 路由文件 | EJS | 前端 JS |
|---|---|---|---|---|
| `onboarding-connect` | `/paypal/embedded-v5/onboarding-connect` | `routes/paypal/embedded-v5/onboarding-connect.js` | `views/paypal/embedded-v5/onboarding-connect.ejs` | `public/js/paypal/embedded-v5/onboarding.js`（共用） |
| `onboarding-create` | `/paypal/embedded-v5/onboarding-create` | `routes/paypal/embedded-v5/onboarding-create.js` | `views/paypal/embedded-v5/onboarding-create.ejs` | 同上（共用） |
| `checkout` | `/paypal/embedded-v5/checkout` | `routes/paypal/embedded-v5/checkout.js` | `views/paypal/embedded-v5/checkout.ejs` | `public/js/paypal/embedded-v5/checkout.js` |

共享后端模块（不是产品路由，不对应 URL）：
- `config/paypal-ep.js`：按 **partner profile** 读取凭证、token 缓存（8 小时）、`buildAuthAssertion(accountId)`、通用请求头（Authorization、BN Code、Request-ID）、返回 `PayPal-Debug-Id` 的请求封装。
- `config/embedded-merchants.js`：读写本地 JSON。

### Partner profile（为场景 B/C 预留）

`.env` 按 profile 前缀读取：`EP_<PROFILE>_CLIENT_ID`、`EP_<PROFILE>_CLIENT_SECRET`、`EP_<PROFILE>_BN_CODE`、`EP_<PROFILE>_PARTNER_ID`。第一期只有 `DEFAULT`。`paypal-ep.js` 的所有函数接收 `profile`（缺省 `default`），token 缓存按 profile 分开。后续场景 B（STANDALONE_HYBRID）或 C（Partner 结算）加一个新 profile（如 `STANDALONE`），路由里指定 profile 即可，页面逻辑不动。商户记录里保存 `profile` 字段，付款页据此选凭证。

> 两个 onboarding 页的前端 JS 共用一个文件（`window.DEMO.flow = 'connect' | 'create'` 区分）。付款页 JS 从 connected path 的 `checkout.js` 复制后按 embedded 调整，**不跨目录 require**，避免两个 demo 互相牵连。

## 2. Onboarding 流程（SDK 形态）

```
页面填 external_id（Partner 侧商户标识）+ 预填信息（邮箱、国家=US）
  → POST create-referral   后端：partner token → Referrals API（待探针：请求体）
  → POST client-token       后端：生成 Onboarding SDK 用的 client token（待探针：接口和参数）
  → 页面加载 Onboarding SDK 脚本并初始化，micro-frontend 渲染在页面容器内（待探针）
  → 商户在容器内走 Connect 或 Create 流程（可能跳 PayPal 授权后回到 Return URL）
  → 回调 / 回到页面 → GET status?external_id=   后端取 Spoke account id 和状态（待探针：接口）
  → 写入本地 JSON；能收款 → status = ready，否则 not_ready
```

两个场景页：

| | Connect Flow | Create Flow |
|---|---|---|
| 页面说明 | 商户已有 PayPal Business 账号，登录后关联生成 Spoke | 商户没有账号，新建 Hub 并生成 Spoke |
| 演示脚本提示 | 先用沙盒 Business 账号登录；该账号成为 Hub | 沙盒数据：企业名含 `APPROVED`，PAU 名含 `UNBRNDEN`；SSN/ITIN、电话任意 |
| 代码差异 | 取决于 SDK 是否用参数区分两条路径（待探针）；若同一入口，则两页只在说明文字和 `flow` 字段上不同 | 同左 |

页面区域：①预填表单 ②SDK 容器（嵌入的 onboarding UI） ③商户列表（flow、状态、Spoke id、刷新按钮） ④最近一次 API 的 `PayPal-Debug-Id` 和原始响应折叠区。

Webhook：订阅 onboarding 相关事件（具体事件名待探针，Connected Path 用的是 `MERCHANT.ONBOARDING.COMPLETED`），复用现有 `webhook-listener`，收到后按 `external_id` 或 account id 刷新本地状态。

## 3. 付款页（单页 radio）

```
[ 商户下拉框（仅 status=ready） ]   金额 / 币种（沿用 #demo-amount / #demo-currency）

( ) PayPal   ( ) Pay Later   ( ) Venmo   ( ) BCDC   ( ) ACDC 卡   ( ) Apple Pay   ( ) Google Pay

[ 对应控件的容器：只渲染当前选中的一个 ]
[ 结果区：showResult + PayPal-Debug-Id ]
```

- SDK 加载：`https://www.paypal.com/sdk/js?client-id=<PARTNER_CLIENT_ID>&merchant-id=<SPOKE_ACCOUNT_ID>&components=...&currency=...`，脚本标签加 `data-partner-attribution-id=<BN_CODE>`（**商户标识方式待探针**，先按 Connected Path CP4 的做法：`merchant-id` + 后端 `PayPal-Auth-Assertion`）。
- 商户或 radio 切换时重载 SDK。components：PayPal / Pay Later / Venmo / BCDC 用 `buttons`（加 `enable-funding=paylater,venmo`）；ACDC 用 `card-fields`；Apple Pay / Google Pay 用 `applepay` / `googlepay`（Google Pay 另需 Google JS）。
- 每个 radio 渲染前先做 `isEligible()`，不可用则显示"该商户不可用：<原因>"。
- Apple Pay 只能在 `pp.cwen5.com` 下用；localhost 显示提示。
- 页面 JS 用 IIFE，从 `window.DEMO` 读 URL；含 `inspect()` 和探针（前缀 `[EP-PROBE]`）。
- Capture 成功只认 `purchase_units[0].payments.captures[0].status === 'COMPLETED'`。

## 4. 后端 API

前缀 `/paypal/embedded-v5/api/`。

| 路由 | 方法 | 说明 |
|---|---|---|
| `onboarding/create-referral` | POST | 生成注册链接，写入一条 `pending` 记录（含 `flow`、`profile`） |
| `onboarding/client-token` | POST | 生成 SDK 用的 client token（待探针） |
| `onboarding/status` | GET | `?external_id=`，查询并更新本地状态 |
| `onboarding/merchants` | GET | 返回本地商户列表 |
| `checkout/create-order` | POST | body `{ merchantId, amount, currency, paymentMethod }` |
| `checkout/capture-order` | POST | body `{ merchantId, orderId }` |
| `checkout/card-client-token` | POST | ACDC 用，是否需要待探针 |

通用规则：
- `create-order` / `capture-order` 通过 `merchantId` 在本地 JSON 找到商户，取其 `profile` 对应的凭证。
- 所有请求保存响应的 `PayPal-Debug-Id` 并返回前端显示；`PayPal-Request-ID` 每次生成 UUID；`PayPal-Partner-Attribution-Id` 必带。
- 币种白名单、零小数位取整沿用现有规则；订单带行项目（`C.DEMO_ITEM`）。
- 错误响应原样透传（含 `debug_id`）。
- `PayPal-Auth-Assertion` 生成：`base64url({"alg":"none"}) + "." + base64url({"iss":<partner client id>,"payer_id":<spoke account id>}) + "."`。

## 5. 数据

### 5.1 本地 JSON（第一期）

文件：`apps/demo-hub/data/embedded-merchants.json`（加入 `.gitignore`），数组，每项：

```json
{
  "external_id": "ep-20261225-001",
  "flow": "connect",
  "profile": "default",
  "spoke_account_id": "ABCDEFGHIJKLM",
  "hub_account_id": null,
  "status": "ready",
  "capabilities": [],
  "created_at": "2026-12-25T08:00:00.000Z",
  "updated_at": "2026-12-25T08:10:00.000Z"
}
```

`status`：`pending`（已发起，商户未完成）、`ready`（可收款）、`not_ready`（已完成但不能收款，如资料待补）。`spoke_account_id`、`hub_account_id` 在拿不到时为 `null`。`capabilities` 原样保存接口返回，用于判断某支付方式是否开通（Embedded 能力名参考：`PAY_WITH_PAYPAL`、`APPLE_PAY`、`GOOGLE_PAY`、`CUSTOM_CARD_PROCESSING`，以实测为准）。写入用"临时文件 + rename"。

### 5.2 Supabase（用户手动执行，见 `2026-12-25-sql-embedded-path-demo.md`）

- 表 `demohub.embedded_merchants`，字段与 JSON 对应；登记 3 个产品到 `demohub.products`。
- 后续把 `config/embedded-merchants.js` 的存储换成 Supabase，接口不变。

### 5.3 环境变量（`.env` 和 `.env.example` 新增）

`EP_DEFAULT_CLIENT_ID`、`EP_DEFAULT_CLIENT_SECRET`、`EP_DEFAULT_BN_CODE`、`EP_DEFAULT_PARTNER_ID`。

## 6. 首页颜色

`paypal / embedded-v5` 需要在 `DESIGN.md`「SDK 深浅色表」登记一档颜色。Connected Path 已占用橙色，v5/v6 是蓝色，**Embedded 建议用青绿色系**（浅 `#2DD4BF`，深 `#0F766E` 预留），避免混淆。**颜色是否采用，待你确认**。

## 7. 探针（沙盒阶段必须实测）

| 探针 | 目的 |
|---|---|
| Referrals 请求/响应全文 | 确认 Embedded 下的请求体和返回的链接/标识 |
| client token 请求/响应全文 | 确认接口、参数、有效期 |
| Onboarding SDK 对象和回调参数（`inspect()`） | 确认初始化参数、事件、Connect / Create 是否同入口 |
| onboarding 完成后的状态查询响应全文 | 确认 Spoke id、Hub id、capabilities 字段 |
| Buttons / CardFields / ApplePay / GooglePay 实例和 `isEligible()` | 确认对象结构和资格 |
| 付款侧 create-order 的两种商户标识试验 | 确认 Auth-Assertion 还是 payee.merchant_id |
| capture 响应全文 | 确认 captures 字段 |

结论记入 `docs/debug-log.md`，探针代码保留。
