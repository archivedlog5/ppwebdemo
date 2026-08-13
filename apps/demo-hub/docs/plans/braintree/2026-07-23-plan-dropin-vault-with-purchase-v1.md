# Braintree Drop-in Vault with Purchase Demo — Implementation Plan

> **For agentic workers:** Implement task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> ⚠️ **Opus 限制：本计划为 markdown。实际写 `.js`/`.ejs` 代码必须切换到非 Opus 模型（如 Sonnet）后执行。**
>
> **验证方式说明：** demo-hub 无 JS 测试框架，沿用既有 demo 的人工验证方式——curl 后端路由、浏览器跑前端、控制台看事件/inspect、sandbox 真实扣款，结果记入 `docs/test-cases.md`。

**Goal:** 在 demo-hub 新增 Braintree `server-sdk` Drop-in UI **Vault with Purchase** demo：Drop-in 全支付方式（card/PayPal/Venmo/Apple Pay/Google Pay）→ 用户可编辑的 Customer ID → 后端 `transaction.sale` 以 `customer.id` + `options.storeInVaultOnSuccess: true` 新建 Customer 并存 Vault，完成购买。

**Architecture:** 复用现有 `_factory.js`（GET 生成 clientToken / POST 调 transaction.sale）+ `_config.js`（gateway）。新增 1 个路由文件、1 个 EJS、1 个前端 JS，并在 `app.js` 挂载一行。前端复用 Drop-in UI v3（`js.braintreegateway.com/web/dropin/1.46.1`），逻辑基本照搬 `dropin-ui.js`，只加 Customer ID 输入框相关的几行。

**Tech Stack:** Node.js + Express + EJS；浏览器 Vanilla JS（IIFE）；braintree-web Drop-in 1.46.1；braintree node SDK（已装）；Supabase（产品配置，新增 1 行）。

**关联设计：**
- 需求：`apps/demo-hub/docs/req/braintree/2026-07-23-req-dropin-vault-with-purchase.md`
- 后端：`apps/demo-hub/docs/design/braintree/2026-07-23-design-be-dropin-vault-with-purchase.md`
- 前端：`apps/demo-hub/docs/design/braintree/2026-07-23-design-fe-dropin-vault-with-purchase.md`
- 参考实现：`src/routes/braintree/server-sdk/dropin-ui.js`、`src/public/js/braintree/server-sdk/dropin-ui.js`、`src/views/braintree/server-sdk/dropin-ui.ejs`

---

## File Structure

| 文件 | 操作 | 职责 |
|---|---|---|
| `apps/demo-hub/src/routes/braintree/server-sdk/dropin-vault-with-purchase.js` | 创建 | 工厂路由：`clientTokenOptions` + `buildTransaction`（含 `customer.id` + `storeInVaultOnSuccess`） |
| `apps/demo-hub/src/app.js` | 修改 | 挂载新 router 一行 |
| `apps/demo-hub/src/views/braintree/server-sdk/dropin-vault-with-purchase.ejs` | 创建 | Drop-in 容器 + Customer ID 输入框 + `window.DEMO` 注入 + SDK 脚本 |
| `apps/demo-hub/src/public/js/braintree/server-sdk/dropin-vault-with-purchase.js` | 创建 | Drop-in 初始化（复用 dropin-ui 配置）+ Customer ID 读取/生成 + fetch sale |
| Supabase `demohub.products` | 新增行 | `provider='braintree', sdk_version='server-sdk', product_key='dropin-vault-with-purchase'` |
| `docs/test-cases.md` / `docs/progress.md` / `docs/debug-log.md` | 修改 | 记录验证结果与实测结论 |
| `docs/design/braintree/2026-06-11-design-be-braintree.md` | 修改 | 移除已废弃的 4 组 vault 占位 key，补充实际现状 |

---

## Task 1: 后端路由 + 挂载

**Files:**
- Create: `apps/demo-hub/src/routes/braintree/server-sdk/dropin-vault-with-purchase.js`
- Modify: `apps/demo-hub/src/app.js`（Braintree server-sdk 块，`hosted-fields` 挂载行之后）

- [ ] **Step 1: 写路由文件**

参照 BE 设计文档第 3 节完整代码，复制 `dropin-ui.js` 的 `buildTransaction`（保留全部 paymentType 分支），新增 `customer.id`/`customerId` 与 `options.storeInVaultOnSuccess: true`。

> **2026-07-24 更新**：实测发现 Customer ID 后缀不改（或重复提交同一后缀）会命中 Braintree 已存在的 Customer，`customer:{id}` 无条件新建会报 `Customer ID has already been taken`。因此 `buildTransaction` 改为 `async`，先 `gateway.customer.find(customerId)` 探测，已存在则改用顶层 `customerId` 字符串（只挂新支付方式），不存在才用 `customer:{id}` 新建。根因与完整修复见 BE 设计文档 §10、`docs/debug-log.md`。下方代码样例已更新为实测后的最终版本：

```js
const C = require('../../../config/bt-constants')
const { createBraintreeRoute } = require('./_factory')
const { getGateway } = require('./_config')

function pickMerchantAccountId(currency) {
  return currency === 'EUR'
    ? process.env.BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
    : process.env.BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID
}

function fallbackCustomerId() {
  return 'demo-cust-' + Date.now()
}

module.exports = createBraintreeRoute({
  productKey: 'dropin-vault-with-purchase',
  view: 'braintree/server-sdk/dropin-vault-with-purchase',

  clientTokenOptions: function (req) {
    var currency = req.query.currency || 'USD'
    var mid = pickMerchantAccountId(currency)
    return mid ? { merchantAccountId: mid } : {}
  },

  buildTransaction: async function (nonce, amount, extra) {
    var currency = extra.currency || 'USD'
    var paymentType = extra.paymentType
    var customerId = extra.customerId || fallbackCustomerId()

    var customerExists = false
    try {
      await getGateway().customer.find(customerId)
      customerExists = true
    } catch (e) {
      customerExists = false
    }

    var params = {
      amount: amount,
      paymentMethodNonce: nonce,
      merchantAccountId: pickMerchantAccountId(currency),
      deviceData: extra.deviceData,
      orderId: 'DEMO-BT-VAULT-' + Date.now(),
      billing: {
        firstName: C.BILLING_FIRST_NAME,
        lastName: C.BILLING_LAST_NAME,
        streetAddress: C.BILLING_STREET_ADDRESS,
        extendedAddress: C.BILLING_EXTENDED_ADDRESS,
        locality: C.BILLING_LOCALITY,
        region: C.BILLING_REGION,
        postalCode: C.BILLING_POSTAL_CODE,
        countryCodeAlpha2: C.BILLING_COUNTRY_CODE,
      },
      shipping: {
        firstName: C.SHIPPING_FIRST_NAME,
        lastName: C.SHIPPING_LAST_NAME,
        streetAddress: C.SHIPPING_STREET_ADDRESS,
        extendedAddress: C.SHIPPING_EXTENDED_ADDRESS,
        locality: C.SHIPPING_LOCALITY,
        region: C.SHIPPING_REGION,
        postalCode: C.SHIPPING_POSTAL_CODE,
        countryCodeAlpha2: C.SHIPPING_COUNTRY_CODE,
      },
      descriptor: { name: C.DESCRIPTOR_NAME, phone: C.BILLING_PHONE, url: C.DESCRIPTOR_URL },
      options: {
        submitForSettlement: true,
        storeInVaultOnSuccess: true,
      },
    }

    if (customerExists) {
      // 已存在的 Customer：只挂新支付方式，不能再传 customer:{id}（会报 "has already been taken"）
      params.customerId = customerId
    } else {
      // 新客户 + 新支付方式
      params.customer = {
        id: customerId,
        firstName: C.BILLING_FIRST_NAME,
        lastName: C.BILLING_LAST_NAME,
        email: C.BILLING_EMAIL,
        internationalPhone: { countryCode: '1', nationalNumber: C.BILLING_PHONE },
      }
    }

    if (paymentType === 'PayPalAccount') {
      params.options.paypal = { customField: 'dropin-vault-with-purchase' }
      if (extra.payerEmail && params.customer) params.customer.email = extra.payerEmail
      if (extra.payerPhone) {
        var dialCode = C.COUNTRY_DIAL_MAP[extra.payerCountry] || '1'
        var intlPhone = { countryCode: dialCode, nationalNumber: extra.payerPhone }
        if (params.customer) params.customer.internationalPhone = intlPhone
        params.shipping.internationalPhone = intlPhone
      }
    } else if (paymentType === 'VenmoAccount') {
      params.descriptor = { name: C.DESCRIPTOR_NAME }
    } else if (paymentType === 'ApplePayCard' && extra.apBillingContact) {
      var bc = extra.apBillingContact
      if (bc.givenName || bc.familyName) {
        if (params.customer) {
          params.customer.firstName = bc.givenName || C.BILLING_FIRST_NAME
          params.customer.lastName = bc.familyName || C.BILLING_LAST_NAME
        }
        params.billing.firstName = bc.givenName || C.BILLING_FIRST_NAME
        params.billing.lastName = bc.familyName || C.BILLING_LAST_NAME
      }
      if (bc.addressLines && bc.addressLines[0]) {
        params.billing.streetAddress = bc.addressLines[0]
        params.billing.extendedAddress = bc.addressLines[1] || ''
      }
      if (bc.locality) params.billing.locality = bc.locality
      if (bc.administrativeArea) params.billing.region = bc.administrativeArea
      if (bc.postalCode) params.billing.postalCode = bc.postalCode
      if (bc.countryCode) params.billing.countryCodeAlpha2 = bc.countryCode
      if (bc.emailAddress && params.customer) params.customer.email = bc.emailAddress
      if (bc.phoneNumber) {
        var apDialCode = C.COUNTRY_DIAL_MAP[bc.countryCode] || '1'
        if (params.customer) {
          params.customer.internationalPhone = {
            countryCode: apDialCode,
            nationalNumber: bc.phoneNumber.replace(/\D/g, ''),
          }
        }
      }
    }

    console.log('[dropin-vault-with-purchase] buildTransaction params:', JSON.stringify(params, null, 2))
    return params
  },
})
```

> 实现前先核对 `bt-constants.js` 中 `C.*` 字段名是否与 `dropin-ui.js` 用的一致（dropin-ui 已用同名，应一致）；若有差异以 `bt-constants.js` 实际导出为准。

- [ ] **Step 2: 在 app.js 挂载**

在 `apps/demo-hub/src/app.js` 现有 `app.use(btSdk, require('./routes/braintree/server-sdk/hosted-fields'))` 下一行新增：

```js
app.use(btSdk, require('./routes/braintree/server-sdk/dropin-vault-with-purchase'))
```

- [ ] **Step 3: 启动并验证 GET 返回 clientToken 注入页面**

Run:
```bash
npm run dev:demo-hub
# 另开终端
curl -s 'http://localhost:3000/braintree/server-sdk/dropin-vault-with-purchase?currency=USD&amount=10.00' | grep -c 'clientToken'
```
Expected: 输出 `>=1`。若 500，检查 `.env` 的 `BRAINTREE_US_*` 与 `BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID`。

> 注：此时 EJS 尚未创建，GET 会因找不到 view 报错。**建议顺序：Task 1 Step1–2 → Task 2 → 回到 Task 1 Step3。**

- [ ] **Step 4: Commit**

```bash
git add apps/demo-hub/src/routes/braintree/server-sdk/dropin-vault-with-purchase.js apps/demo-hub/src/app.js
git commit -m "feat(braintree): add dropin-vault-with-purchase route + mount"
```

---

## Task 2: EJS 视图（Drop-in 容器 + Customer ID 输入框）

**Files:**
- Create: `apps/demo-hub/src/views/braintree/server-sdk/dropin-vault-with-purchase.ejs`

- [ ] **Step 1: 写 EJS（复制 `dropin-ui.ejs` 全文，仅新增 Customer ID 输入框 + 调整标题/urls/script src）**

参照 FE 设计文档第 3 节的完整结构：header include → `amount-row`（照搬）→ **新增** `.customer-id-group`（固定前缀 `demo-cust-` + 可编辑后缀输入框，后缀默认值 `00001`）→ `threeds-row`（照搬）→ `#dropin-container` + 按钮 + result/response-data（照搬）→ `<style>` 中 `.threeds-*` 整段照搬 `dropin-ui.ejs`，另加 `.customer-id-input-wrapper` / `.customer-id-prefix` / `.customer-id-suffix-input` → `window.DEMO.urls.transaction` 指向 `/braintree/server-sdk/api/dropin-vault-with-purchase/transaction` → `<script src="/js/braintree/server-sdk/dropin-vault-with-purchase.js">`。

- [ ] **Step 2: 验证页面渲染**

Run:
```bash
curl -s 'http://localhost:3000/braintree/server-sdk/dropin-vault-with-purchase' | grep -c 'demo-customer-id-suffix'
```
Expected: `>=1`。浏览器打开该 URL，应看到 Customer ID 输入框，前缀 `demo-cust-` 固定显示，后缀默认值 `00001`（由 EJS `value` 属性直接渲染，无需等待 JS 加载）。

- [ ] **Step 3: Commit**

```bash
git add apps/demo-hub/src/views/braintree/server-sdk/dropin-vault-with-purchase.ejs
git commit -m "feat(braintree): add dropin-vault-with-purchase EJS view"
```

---

## Task 3: 前端 JS（Drop-in 初始化 + Customer ID + fetch sale）

**Files:**
- Create: `apps/demo-hub/src/public/js/braintree/server-sdk/dropin-vault-with-purchase.js`

- [ ] **Step 1: 复制 `dropin-ui.js` 全文为基底**

逐段核对：常量块（`MERCHANT_NAME`/billing/shipping/PayPal/Apple Pay/Google Pay 全部常量）、`inspect`/`showResult`/`showResponseData`/`clearResponseData`、`buildDropInOptions`、`recreateDropIn`/`teardownAndRecreate`/`wireDropIn` **原样保留，不修改**。

- [ ] **Step 2: 新增 `getCustomerId` + 常量 + 在 `wireControls` 中同步默认后缀**

```js
var CUSTOMER_ID_PREFIX = 'demo-cust-';
var DEFAULT_CUSTOMER_ID_SUFFIX = '00001';

function getCustomerId() {
  var suffix = document.getElementById('demo-customer-id-suffix').value.trim();
  return CUSTOMER_ID_PREFIX + suffix;
}
```

在 `wireControls()` 末尾（`reset-btn` 事件绑定之前）新增：

```js
document.getElementById('demo-customer-id-suffix').value = DEFAULT_CUSTOMER_ID_SUFFIX;
```

`reset-btn` 的 click handler 中，在 `clearResponseData()` 之后新增：

```js
document.getElementById('demo-customer-id-suffix').value = DEFAULT_CUSTOMER_ID_SUFFIX;
```

- [ ] **Step 3: 修改 `onPayClick` 的 fetch body**

在 `instance.requestPaymentMethod` 回调内、`apBillingContact` 提取之后，新增读取并打印：

```js
var customerId = getCustomerId();
console.log('[dropin-vault-with-purchase] customerId:', customerId);
```

fetch body 新增一个字段 `customerId: customerId`；成功分支的 `showResult` 文案追加 `' · customer: ' + customerId`（详见 FE 设计文档第 5 节完整代码）。

- [ ] **Step 4: 浏览器验证基础流程（先不测多支付方式，只测卡）**

Run: `npm run dev:demo-hub`，浏览器打开 `http://localhost:3000/braintree/server-sdk/dropin-vault-with-purchase`，DevTools Console 打开。
Expected:
- Console 出现 `[dropin-ui] dropin-ui.js loaded` 类似的 loaded 日志（注意此文件应打印 `[dropin-vault-with-purchase] ... loaded`，实现时统一日志前缀）。
- Customer ID 输入框加载即显示固定前缀 `demo-cust-` + 默认后缀 `00001`。
- 用测试卡 `4111 1111 1111 1111` 支付 → Console 见 `[dropin-vault-with-purchase] customerId: ...`、`inspect('transaction', ...)`；页面显示 `✓ <status> · TX: <id> · customer: demo-cust-00001 · CreditCard`。
- sandbox Control Panel 可查到该笔交易，且关联的 Customer ID 与页面一致。

- [ ] **Step 5: Commit**

```bash
git add apps/demo-hub/src/public/js/braintree/server-sdk/dropin-vault-with-purchase.js
git commit -m "feat(braintree): dropin-vault-with-purchase Drop-in flow + customer id vaulting"
```

---

## Task 4: 多支付方式回归 + Vault 结果核对

**Files:** 无新增文件，仅验证 + 视需要修复 Task 1/3 的代码

- [ ] **Step 1: PayPal / Venmo 各测一次**

Run: 浏览器选择 PayPal（sandbox buyer 账号登录）完成一次支付；再选 Venmo（若 sandbox 环境支持）完成一次。
Expected: 两者均返回 `✓ ...`；`response-data` 面板中的 `transaction` 含 `paymentMethodToken` 或等价 vault 成功字段；PayPal 分支下 `customer.email` 被 `payerEmail` 覆盖（若 sandbox buyer 有 email）。

- [ ] **Step 2: 核对 vault 是否真正生效**

在 Braintree sandbox Control Panel → Customers，搜索本次使用的 Customer ID，确认：
- 新建了一个 Customer，ID 与前端传入一致
- 该 Customer 下有一个 Payment Method（对应本次交易的支付方式）

若未生效（如报错或找不到 Customer），对照 BE 设计文档第 10 节"待确认"排查，结论记入 `docs/debug-log.md`。

> **2026-07-24 实测发现并已确认根因（已修复）**：PayPal 走普通 `flow: 'checkout'` 时不会真正建立 vault，需要在前端 `paypalConfig` 补充 `requestBillingAgreement: true`（Checkout with Vault 模式，详见 FE 设计文档 §5a 与参考文档 `braintree-paypal-checkout-with-vault-flow-v3.md`）。已在 `src/public/js/braintree/server-sdk/dropin-vault-with-purchase.js` 的 `buildDropInOptions()` 里给 `paypalConfig` 加上 `requestBillingAgreement: true`，并确认响应 `transaction.paypal.implicitlyVaultedPaymentMethodToken` 存在。
>
> **2026-07-24 追加发现并已修复**：验证过程中触发了另一个 bug——重复提交同一 Customer ID 后缀报 `Customer ID has already been taken`。根因是 `buildTransaction` 无条件用 `customer:{id}` 新建模式。已改为 `async` + `gateway.customer.find` 探测 + 已存在则走顶层 `customerId` 字符串，详见 BE 设计文档 §10、`docs/debug-log.md`（本文档 Task 1 Step 1 的代码样例已同步更新为修复后版本）。

- [ ] **Step 3: 空 Customer ID 兜底测试**

清空后缀输入框后提交。
Expected: 后端 `fallbackCustomerId()` 生成新值，交易仍成功（可从后端日志 `buildTransaction params` 确认实际使用的 customer.id）。

- [ ] **Step 4: 币种切换回归**

切换 currency 为 EUR（触发 reload），用测试卡完成一次支付。
Expected: 成功，且 `merchantAccountId` 与 clientToken 生成时一致（规则 BT-2，无 3DS eligibility 报错）。

---

## Task 5: Supabase 数据 + 首页验证 + 文档落地

**Files:**
- Modify: `apps/demo-hub/docs/test-cases.md`、`apps/demo-hub/docs/progress.md`、`apps/demo-hub/docs/debug-log.md`
- Modify: `apps/demo-hub/docs/design/braintree/2026-06-11-design-be-braintree.md`

- [ ] **Step 1: 插入 Supabase 产品行**

在 Supabase SQL Editor 执行：

```sql
INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES ('braintree', 'server-sdk', 'dropin-vault-with-purchase', 'Drop-in Vault (w/ Purchase)', 'Vault a new customer''s payment method while completing a purchase', true, 3);
```

插入后重启 demo-hub（启动时读一次缓存）。

- [ ] **Step 2: 首页卡片验证**

Run: 浏览器打开 `http://localhost:3000/`。
Expected: Braintree → server-sdk 分组下出现 "Drop-in Vault (w/ Purchase)" 卡片，点击进入 demo 页。

- [ ] **Step 3: 更新母架构设计文档**

编辑 `docs/design/braintree/2026-06-11-design-be-braintree.md` 第 161-191 行的 Supabase SQL 示例块：
- 删除 `vault-card-setup-only` / `vault-card-with-purchase` / `vault-paypal-setup-only` / `vault-paypal-with-purchase`（server-sdk 与 graphql 共 8 行）
- 更新为实际已实现的三个 product_key：`dropin-ui`、`hosted-fields`、`dropin-vault-with-purchase`
- 第 146-157 行的"Vault 设计"表格同步更新，说明当前只有 `dropin-vault-with-purchase` 一种 vault demo（Drop-in 层面通用），废弃按支付方式拆分品牌专属 key 的规划

- [ ] **Step 4: 全量回归（记录到 test-cases.md）**

逐项对照需求文档第 4 节"完成标准"勾选。

- [ ] **Step 5: 记录实测结论 + 进度**

- `docs/debug-log.md`：记录 vault 成功后 `transaction` 响应中的实际字段路径（`paymentMethodToken` 等）。
- `docs/progress.md`：追加本次完成条目（日期、产品、文件）。

- [ ] **Step 6: Commit**

```bash
git add apps/demo-hub/docs/test-cases.md apps/demo-hub/docs/progress.md apps/demo-hub/docs/debug-log.md apps/demo-hub/docs/design/braintree/2026-06-11-design-be-braintree.md
git commit -m "docs(braintree): dropin-vault-with-purchase test cases + progress + roadmap update"
```

---

## Self-Review（计划对照 spec）

- **Spec 覆盖：** clientToken（Task1）✓ / Drop-in 全支付方式（Task3，复用 dropin-ui 配置）✓ / customer.id 默认值+可编辑（Task2 EJS + Task3 JS）✓ / storeInVaultOnSuccess（Task1）✓ / 新建 Customer 验证（Task4）✓ / 币种 BT-2（Task1+Task4）✓ / Supabase（Task5）✓ / 旧文档更新（Task5 Step3）✓。
- **Placeholder：** 无遗留 TODO；`C.*` 字段以 `bt-constants.js` 实际导出为准（Task1 Step1 注明先核对）。
- **类型/命名一致：** `customerId`/`getCustomerId`/`fallbackCustomerId`/`demo-customer-id-suffix`/`CUSTOMER_ID_PREFIX`/`DEFAULT_CUSTOMER_ID_SUFFIX` 在 EJS/前端 JS/后端路由三处保持一致命名。
- **风险点：** PayPal/Venmo 走 `storeInVaultOnSuccess` 时是否需要额外参数（如 `options.paypal.payeeEmail`）未经实测确认，Task4 Step2 明确要求核对，若报错再按实测调整（记入 debug-log）。

---

## Execution Handoff

⚠️ **实现需切换到非 Opus 模型。** 切换后建议用 **Inline Execution**（`superpowers:executing-plans`）：本计划任务间有顺序依赖（Task1↔2 交叉验证、Task3 依赖 Task1/2 完成），且验证大量靠浏览器/控制台/sandbox 后台人工观察，逐任务在同一会话执行 + 检查点更顺手。
