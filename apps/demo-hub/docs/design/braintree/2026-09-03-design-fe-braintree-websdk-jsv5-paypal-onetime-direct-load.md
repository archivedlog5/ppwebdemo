# 前端设计 — Braintree Web SDK + PayPal JS v5 一次性支付（Direct Script Tag Load）

> 日期：2026-09-03 · 文件：`src/views/braintree/server-sdk/websdk-jsv5-paypal-onetime-direct-load.ejs` + `src/public/js/braintree/server-sdk/websdk-jsv5-paypal-onetime-direct-load.js`
> 参考：`apps/demo-hub/docs/design/braintree/2026-06-11-design-fe-braintree-dropin-ui.md`（模板）、`apps/demo-hub/docs/design/braintree/2026-08-25-design-fe-braintree-websdk-jsv5-paypal-onetime.md`（兄弟 demo；除 SDK 加载方式外本设计与之逐项一致）

## 1. UI 结构

```
sandbox-page
└── sandbox-card
    ├── amount-row                          ← 复用 dropin-ui 样式类（与兄弟 demo 相同）
    │   ├── currency-group
    │   │   └── label "Currency" + select#demo-currency (USD / EUR)
    │   └── amount-group
    │       └── label "Amount" + input#demo-amount (inputmode=decimal)
    ├── ⚡ Sandbox Mode badge
    ├── 集成说明段（静态文案：v3 组件 + 手动 script tag 加载 PayPal JS v5，区别点讲清楚）
    ├── #paypal-button-container            ← paypal.Buttons 自动渲染区
    ├── button#reset-btn "New Payment"      ← 默认隐藏，支付成功后显示
    ├── div#result.result-msg               ← 状态区（role=alert, aria-live=polite）
    ├── pre#response-data                   ← 结果 JSON（默认隐藏）
    └── div.test-hint
        └── "PayPal 沙盒测试：点击按钮 → 用 PayPal 沙盒买家账号登录授权 → 返回后查看结果"
```

页面头（`sandbox-header`；EJS 结构照搬兄弟 demo）：

```
badge: Braintree · server-sdk · PayPal One-Time              ← 硬编码文案，与兄弟 demo 相同
h1:    PayPal One-Time (Direct Script Tag Load)              ← <%= title %> = Supabase display_name
p:     One-time checkout with Braintree PayPalCheckout component + PayPal JS SDK v5   ← 与兄弟 demo 相同
```

> **页间区分靠 display_name，不靠 EJS 内追加标识**：兄弟行已命名为 `PayPal One-Time (BT SDK Load)`、本行为 `PayPal One-Time (Direct Script Tag Load)`（用户已执行 UPDATE，DB 为准）→ 两页 h1 / 首页卡片即形成「Braintree 托管加载 vs 手动 script tag 加载」对照；「加载方式差异」的说明由集成说明段与 script tag 源码呈现（见 §3）。

集成说明段文案要点（教学对照）：说明「本页与 `websdk-jsv5-paypal-onetime` 的差异仅是 PayPal JS SDK 的加载方式 —— 本页由商户用 script tag 直接加载并显式提供 client-id（env 注入），后者由 Braintree `loadPayPalSDK()` 动态加载」；附上两 demo 互链（侧边栏已列出，无需额外死链处理）。

**与 dropin-ui 的差异点**（与兄弟 demo 相同）：无 3DS toggle、无 Pay Now 手触按钮（按钮即 PayPal 自渲染）、无测试卡提示（改为 PayPal 沙盒账号提示）；币种/金额控件与 New Payment 完全复用。

## 2. `window.DEMO` 注入（EJS）

与兄弟 demo 相同（SDK URL 不进 window.DEMO，由服务端直接渲染进 script tag）：

```html
<script>
  window.DEMO = {
    clientToken: '<%- clientToken %>',
    amount: '<%= defaultAmount %>',
    currency: '<%= currency %>',
    urls: {
      transaction: '/braintree/server-sdk/api/websdk-jsv5-paypal-onetime-direct-load/transaction',
    },
  }
</script>
```

## 3. 脚本加载顺序（EJS 底部）—— 与兄弟 demo 的核心差异

```html
<!-- 1. PayPal JS SDK：商户手动直接加载（方式二）。URL 由服务端拼接（client-id 来自 env） -->
<script src="<%- paypalSdkUrl %>"></script>

<!-- 2. Braintree 组件 -->
<script src="https://js.braintreegateway.com/web/3.144.0/js/client.min.js"></script>
<script src="https://js.braintreegateway.com/web/3.144.0/js/paypal-checkout.min.js"></script>

<!-- 3. 本地业务 JS -->
<script src="/js/braintree/server-sdk/websdk-jsv5-paypal-onetime-direct-load.js"></script>
```

说明：

- 兄弟 demo：**不**引 PayPal SDK，由 `loadPayPalSDK()` 在 `paypalCheckout` 组件创建后动态插入 script（client-id 取自 client token 配置，开发省心但黑盒）
- 本 demo：script tag **显式、可审查**，`client-id` / `currency` / `components` / `commit` 等参数全部落在 URL 上 —— 教学价值所在
- 顺序注意：PayPal SDK tag 放最前；它内部是**异步引导加载**（先返回 bootstrap，再加载真实 SDK），故业务 JS 不能假设 tag 解析完 `window.paypal.Buttons` 即可用 → §4 `waitForPayPal()` 轮询
- `paypalSdkUrl` 用 `<%-` 非 `<%=`（URL 含 `&`，须原样输出不转义；`paypalSdkUrl` 是服务端白名单拼接产物，无注入风险）

### script URL 参数（原 loadPayPalSDK options 全量迁移）

`https://www.paypal.com/sdk/js?client-id=<env>&currency=<USD|EUR>&intent=capture&components=buttons,messages&buyer-country=US&commit=true&disable-funding=bancontact,…&enable-funding=paylater,venmo`

| 参数 | 值 | 作用（与兄弟 demo loadPayPalSDK options 一一对应） |
|------|-----|------|
| `client-id` | env `BRAINTREE_US_PAYPAL_CLIENT_ID` | Braintree 关联 PayPal 沙盒账户 client-id |
| `currency` | `USD`/`EUR` | 须与 `createPayment` 的 currency 一致（reload 切换） |
| `intent` | `capture` | 须与 `createPayment` 的 intent 一致 |
| `components` | `buttons,messages` | buttons + messages（Pay Later 消息组件） |
| `buyer-country` | `US` | 限定买家国家 |
| `commit` | `true` | 按钮文案 "Pay Now" |
| `disable-funding` | `bancontact,blik,…` | 排除欧陆本地 APM |
| `enable-funding` | `paylater,venmo` | 显式启用 Pay Later / Venmo |

## 4. 组件初始化与 SDK 就绪等待（`websdk-jsv5-paypal-onetime-direct-load.js`）

IIFE + `"use strict"`，常量块与兄弟 demo 相同（PAYPAL_DISPLAY_NAME / PP_ITEM_* / SHIPPING_* / BILLING_PHONE），变量 `currentAmount / currentCurrency / paypalCheckoutInstance` 相同。

```js
// ── PayPal SDK 就绪等待：script tag 引导脚本异步加载真实 SDK ──
// （loadPayPalSDK 有 loadSDKErr 回调；手动 script tag 没有 → 用轮询 + 超时模拟同等守卫）
function waitForPayPal(callback, attempts) {
  if (window.paypal && window.paypal.Buttons) {
    console.log('[websdk-jsv5-paypal-onetime-direct-load] PayPal JS SDK ready, window.paypal =', window.paypal);
    callback();
    return;
  }
  if (!attempts) {
    console.error('[websdk-jsv5-paypal-onetime-direct-load] PayPal JS SDK 加载超时 —— 检查 paypalSdkUrl（env client-id 是否正确、网络可达 paypal.com）');
    showResult('✗ PayPal JS SDK failed to load (timeout). Check console / env BRAINTREE_US_PAYPAL_CLIENT_ID.', 'error');
    return;
  }
  setTimeout(function () { waitForPayPal(callback, attempts - 1); }, 100);
}

function init() {
  braintree.client.create({ authorization: DEMO.clientToken }, function (clientErr, clientInstance) {
    if (clientErr) { showResult('✗ Error creating client: ' + clientErr.message, 'error'); return; }

    braintree.paypalCheckout.create({ client: clientInstance }, function (ppErr, ppInstance) {
      if (ppErr) { showResult('✗ Error creating PayPal Checkout: ' + ppErr.message, 'error'); return; }

      console.log('[websdk-jsv5-paypal-onetime-direct-load] paypalCheckout instance created');
      inspect('paypalCheckoutInstance', ppInstance);
      paypalCheckoutInstance = ppInstance;

      // 兄弟 demo 在此调 loadPayPalSDK({...}, cb)；本 demo script tag 已在 EJS 输出 → 直接等 window.paypal
      waitForPayPal(renderButtons, 150);   // 100ms × 150 = 15s 超时
    });
  });
}
```

探针差异点：**没有** loadPayPalSDK 时机；新增「waitForPayPal 就绪」时机打印 `window.paypal`。

## 5. 按钮渲染（`renderButtons`）

与兄弟 demo **完全一致**（代码直接复制，日志前缀改 `[websdk-jsv5-paypal-onetime-direct-load]`）：

- `paypal.Buttons({ style: { layout: 'vertical', color: 'gold', shape: 'rect' } })`，**不传 fundingSource**
- `createOrder`：每次点击读 `#demo-amount` → `paypalCheckoutInstance.createPayment({ flow: 'checkout', amount, currency, intent: 'capture', userAction: 'COMMIT', displayName, enableShippingAddress, shippingAddressEditable: false, shippingAddressOverride, lineItems, amountBreakdown })`
- `onApprove(data)`：`paypalCheckoutInstance.tokenizePayment(data, cb)` → `submitTransaction(payload)`
- `onCancel` / `onError`：info / error 样式提示

注释仅把「与 loadPayPalSDK 一致」改为「与 script URL 参数一致」。

## 6. 控件事件绑定（`wireControls`）

与兄弟 demo 相同：

| 元素 | 事件 | 行为 |
|------|------|------|
| `#demo-currency` | change | `window.location.href = '?currency=' + newCurrency + '&amount=' + (amountInput.value \|\| currentAmount)`（reload） |
| `#demo-amount` | change | 仅 `currentAmount = this.value`（createOrder 时读取） |
| `#reset-btn` | click | `clearResponseData()` + 清空 result + 隐藏自身 |

**为什么币种切换要 reload**：script URL 的 `currency` 参数页面加载时已固定（对应不同 merchantAccountId 也需新 clientToken），与兄弟 demo 理由相同。

## 7. 支付主流程（`submitTransaction`）

与兄弟 demo **完全一致**：POST `{ nonce, paymentType, amount, currency, payerEmail, payerPhone, payerCountry }` → 成功显示 `✓ <status> · TX: <id> · PayPalAccount` + 完整 transaction JSON + New Payment；失败显示 ✗。

## 8. 辅助函数

`showResult` / `showResponseData` / `clearResponseData` / `inspect`（同兄弟 demo）+ **`waitForPayPal`（本 demo 新增，§4）**。

## 8a. Inspect/Probe 探针（本 demo 专属）

`inspect()` 函数同兄弟 demo，前缀改为 `[websdk-jsv5-paypal-onetime-direct-load-PROBE]`。

### 探针清单

| 时机 | 对象 | 关注点 |
|------|------|--------|
| JS 文件加载 | — | `console.log('[websdk-jsv5-paypal-onetime-direct-load] ….js loaded')` |
| paypalCheckout 创建后 | paypalCheckoutInstance | 方法集（createPayment/tokenizePayment/…，**无 loadPayPalSDK 调用**） |
| waitForPayPal 就绪 | window.paypal | SDK 版本、Buttons 可用性 |
| createOrder 调用时 | createPayment opts | flow/amount/currency/intent 与 script URL 一致 |
| onApprove | data | orderID/payerID |
| tokenizePayment 成功后 | tokenizePayload | nonce、details（email/phone/countryCode/payerId）、type |
| 服务端响应 | transaction | status、paypal 字段、customer.email 是否被买家覆盖 |

### 手动加载 vs loadPayPalSDK 对比探针（本 demo 专属验证）

实现后打开兄弟 demo 与本 demo 的 Network 面板，对比 `paypal.com/sdk/js` 请求：

- 两 demo 的 SDK 请求 query params 差异（loadPayPalSDK 是否追加了本 demo 未显式给出的默认参数，如 locale / vault / intent 缺省值等）
- 结论记入 `docs/debug-log.md`（CLAUDE.md 探针规范：结论确认后保留探针、记录结论）

## 9. PayPalCheckout 组件方法速查（本 demo 使用情况）

| 方法 | 用途 | 兄弟 demo | 本 demo |
|------|------|-----------|---------|
| `create({ client })` | 创建组件 | ✅ | ✅ |
| `loadPayPalSDK(opts, cb)` | 加载 PayPal SDK | ✅ | ❌（改为 script tag + waitForPayPal） |
| `createPayment({ flow, amount, currency, intent, … })` | 创建支付 | ✅ | ✅（createOrder 内，参数同） |
| `tokenizePayment(data, cb)` | 授权后拿 nonce | ✅ | ✅（onApprove 内） |
| `getClientId(cb)` | 取 client-id | ❌ | ❌（client-id 显式在 env） |
| `updatePayment(...)` / `teardown(...)` | — | ❌ | ❌ |

## 10. 沙盒测试方法

1. **完整支付**：打开页面 → 确认集成说明与 script tag（URL 含 env client-id）→ 点 PayPal 金色按钮 → 弹窗登录 PayPal 沙盒买家账号 → 同意付款 → 回跳 → ✓ + transactionId + status
2. **取消**：弹窗内取消 → 「PayPal payment cancelled」info 提示
3. **金额变更**：改金额 → 再次支付 → transaction.amount / lineItems.unitAmount 为新金额
4. **币种切换**：USD ↔ EUR → reload → Network 确认 script URL `currency` 已变 → 支付走对应 merchantAccountId
5. **加载方式对照**：兄弟 demo 与本 demo 各开一次 → Network 面板对比两 demo 的 `paypal.com/sdk/js` 请求参数，结论记录
6. **自动渲染检查**：不传 fundingSource，观察按钮区（PayPal 主按钮必须出现；Venmo/Pay Later 视资格）

测试账号：Braintree 沙盒关联的 PayPal 沙盒账户（与兄弟 demo / dropin-ui PayPal 流程共用）。

## 11. 已知限制

| # | 限制 | 说明 |
|---|------|------|
| 1 | 一次性支付不能 vault | flow: 'checkout' 官方语义 |
| 2 | 无 3DS | PayPal 无 3DS 流程 |
| 3 | Contact Module 仅美国可用 | shippingAddressOverride 只用基础地址 |
| 4 | Venmo/PayLater 渲染不确定 | 账户配置 + 买家资格决定 |
| 5 | 不采集 deviceData | 精简 |
| 6 | client-id 手动维护（本 demo 专属） | env 换值需重启 demo-hub；漏配 GET 500（服务端守卫） |
| 7 | window.paypal 就绪需轮询等待（本 demo 专属） | 手动 script tag 无 loadSDKErr 回调 → waitForPayPal 15s 超时兜底 |
| 8 | SDK URL 参数以实测为准（本 demo 专属待验证） | 见 §8a 对比探针，差异结论记录后回填本节 |

## 12. 成功标准（前端）

- [ ] HTML 中出现显式 `<script src="https://www.paypal.com/sdk/js?client-id=…">`（参数齐全、`<%-` 正确输出）
- [ ] 页面加载后 PayPal 按钮自动渲染（waitForPayPal 就绪路径，不传 fundingSource）
- [ ] 点按钮 → 弹窗流程正常（文案 Pay Now、商户名 displayName）
- [ ] 授权回跳 → 自动 tokenize → 自动 POST → ✓ 结果展示
- [ ] 取消 / 错误 / SDK 加载超时均有明确 UI 反馈
- [ ] 金额 / 币种控件交互与兄弟 demo 一致
- [ ] 支付成功 → New Payment 出现 → 点击复位
- [ ] 探针全部存在（`[websdk-jsv5-paypal-onetime-direct-load-PROBE]` 前缀）且输出关键对象
