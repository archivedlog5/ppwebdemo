# PayPal JSSDK v5 Standalone Buttons — ACDC (CardFields) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/paypal/jssdk-v5/buttons` 页面在现有 4 个独立按钮下方增加一块 ACDC（CardFields 托管表单 + 3DS），走 CN 账户，交互照搬现有 `/paypal/jssdk-v5/acdc` demo，并同步所有 Standalone Buttons 相关 markdown 文档。

**Architecture:** 3 个代码文件改动（路由 / EJS 视图 / 静态 JS），不新增路由挂载与产品行。CN SDK URL 的 `components` 合并 `card-fields`，复用 `paypalCN.CardFields(...)`。后端在 `buttons.js` 路由新增 `POST /api/buttons/create-order-card` 与 `GET /api/buttons/order/:orderID`，capture 复用现有 `/api/buttons/capture-order`（`account: 'cn'`）。随后同步 req / design / plan / todos / progress / test-cases / CLAUDE.md。

**Tech Stack:** Node.js + Express + EJS + Vanilla JS（IIFE），PayPal JS SDK v5（`paypalCN` namespace），CardFields。

**Spec:** `docs/superpowers/specs/2026-12-21-paypal-jssdk-v5-buttons-acdc-design.md`

## Global Constraints

- **禁止任何 git 操作**（commit / push / branch 等）——根 CLAUDE.md「Git 规则」，版本控制由用户自行管理。
- 凭证只从 `.env` 读：`PAYPAL_CN_CLIENT_ID` / `PAYPAL_CN_CLIENT_SECRET`，服务端统一经 `getCNToken()`，不 hardcode。
- Capture 成功判断（规则 13）：`purchase_units[0].payments.captures[0].status === 'COMPLETED'` 才算成功。
- 3DS 决策逻辑逐字照搬 `src/public/js/paypal/jssdk-v5/acdc.js` 的 `onApprove`（含 GET order 解析与服务端字段判断）。
- EJS/JS 分离：EJS 只写 HTML + `window.DEMO` 注入；SDK 逻辑放 `src/public/js/paypal/jssdk-v5/buttons.js`。
- 浏览器 JS 保持 IIFE + `'use strict'` + `var` / `function`，不用 ES6 模块语法。
- 不新增路由挂载（`app.js` 不动）、不新增 Supabase 产品行、不新增 npm 依赖 / 测试框架。
- 不改 `routes/paypal/jssdk-v5/acdc.js`、`views/paypal/jssdk-v5/acdc.ejs`、`public/js/paypal/jssdk-v5/acdc.js`（参考源保持不动）。
- 不改现有 4 个按钮的渲染逻辑与 body；Currency 下拉保持 `disabled`。
- Supabase `demohub.products` 的 `buttons` 行 display_name / description 不动。

## Review Focus

- `paypalCN.CardFields` 不存在（组件未合并成功时）→ 页面不崩、卡号容器显示不可用提示，其余 4 个按钮不受影响。
- CardFields `submit()` 失败 / 3DS 取消（`onCancel`）→ `#acdc-pay-btn` 必须重新启用并显示错误文案，不能卡死。
- ACDC capture 必须带 `account: 'cn'` 调 `/api/buttons/capture-order`，否则误走 US token。
- 服务端 `scaMethod` 非法值 / `billingAddress` 字段缺失 → 白名单 fallback `SCA_WHEN_REQUIRED`、缺失字段转空串，不 500。
- 金额非法（空 / 非数字 / 超范围）→ `createOrder` 在 `validateAmount()` 处 reject，不建单。
- 共用 `#result`：ACDC 区块与 4 个按钮都通过 `showResult()` 写同一消息区，互不覆盖 DOM。

---

### Task 1: 后端路由 — 合并 card-fields SDK 参数 + 新增 ACDC 端点

**Files:**
- Modify: `src/routes/paypal/jssdk-v5/buttons.js`

**Interfaces:**
- Consumes: `config/constants` 的 `buildOrderBody(amount, { currency, topLevel })`、`ACDC_EXPERIENCE_CONTEXT`、`SANDBOX_BILLING`、`SANDBOX_BUYER`；`getCNToken()`、`API`、`getHeaders(token)`。
- Produces:
  - `GET /buttons` 渲染上下文新增 `sandboxCardholderName: string`、`sandboxBilling: { addressLine1, adminArea2, adminArea1, postalCode, countryCode }`；`cnSdkUrl` 的 `components` 为 `buttons,card-fields,funding-eligibility`。
  - `POST /api/buttons/create-order-card`：body `{ amount, currency, scaMethod, cardholderName, billingAddress }` → 成功 `{ id }`，失败 `{ error, details? }`。
  - `GET /api/buttons/order/:orderID` → 完整 order JSON（或 `{ error, details }`）。
  - 现有 `POST /api/buttons/capture-order` 不变（`{ orderID, account: 'cn' }`）。

- [ ] **Step 1: 改 imports 与 `GET /buttons`**

在 `src/routes/paypal/jssdk-v5/buttons.js` 顶部解构中补 4 个常量：

```js
const {
  DEFAULT_AMOUNT,
  DEFAULT_CURRENCY,
  SUPPORTED_CURRENCIES,
  validateAmount,
  buildOrderBody,
  ACDC_EXPERIENCE_CONTEXT,
  SANDBOX_BILLING,
  SANDBOX_BUYER,
} = demoParams;
```

`router.get("/buttons", ...)` 中：
- `cnSdkUrl` 的 `components=buttons,funding-eligibility` 改为 `components=buttons,card-fields,funding-eligibility`（其余 query 参数不变；`usSdkUrl` 不动）。
- `res.render(...)` 在 `currency,` 之后新增（照搬 `src/routes/paypal/jssdk-v5/acdc.js:28-35`）：

```js
sandboxCardholderName: `${SANDBOX_BUYER.name.given_name} ${SANDBOX_BUYER.name.surname}`,
sandboxBilling: {
  addressLine1: SANDBOX_BILLING.address_line_1,
  adminArea2:   SANDBOX_BILLING.admin_area_2,
  adminArea1:   SANDBOX_BILLING.admin_area_1,
  postalCode:   SANDBOX_BILLING.postal_code,
  countryCode:  SANDBOX_BILLING.country_code,
},
```

- [ ] **Step 2: 新增 `POST /api/buttons/create-order-card`**

在 `create-order` handler 之后新增 `const SCA_METHODS = ['SCA_WHEN_REQUIRED', 'SCA_ALWAYS']`，并把 `src/routes/paypal/jssdk-v5/acdc.js:39-80` 的 handler 逐行照搬过来，仅路由路径改为 `/api/buttons/create-order-card`。要求：
- 读 `amount / currency / scaMethod / cardholderName / billingAddress`；`scaMethod` 白名单校验，非法 fallback `'SCA_WHEN_REQUIRED'`。
- `billingAddress` camelCase → snake_case：`addressLine1→address_line_1`、`addressLine2→address_line_2`、`adminArea1→admin_area_1`、`adminArea2→admin_area_2`、`postalCode→postal_code`、`countryCode→country_code`，缺失转 `''`。
- `validateAmount(amount, currency)` 失败返回 400 `{ error }`；`getCNToken()`；`POST ${API}/v2/checkout/orders`，body 为 `buildOrderBody(amount, { currency, topLevel: { payment_source: { card: { name: cardholderName, billing_address: billingAddress, experience_context: ACDC_EXPERIENCE_CONTEXT, attributes: { verification: { method: scaMethod } } } } } })`；非 2xx 返回 `res.status(r.status).json({ error: order.message, details: order })`；成功 `res.json({ id: order.id })`；catch 返回 500 `{ error: err.message }`。

- [ ] **Step 3: 新增 `GET /api/buttons/order/:orderID`**

把 `src/routes/paypal/jssdk-v5/acdc.js:83-95` 的 handler 逐行照搬，路由路径改为 `/api/buttons/order/:orderID`（`getCNToken()` GET `${API}/v2/checkout/orders/${orderID}`，返回完整 order JSON）。

- [ ] **Step 4: 校验**

Run（在 `apps/demo-hub/` 下）：
```bash
node --check src/routes/paypal/jssdk-v5/buttons.js
node -r dotenv/config -e "const r=require('./src/routes/paypal/jssdk-v5/buttons.js'); console.log(r.stack.filter(l=>l.route).map(l=>Object.keys(l.route.methods)[0].toUpperCase()+' '+l.route.path).join('\n'))"
```
Expected：`node --check` 退出码 0；路由列表为 6 条：`GET /buttons`、`POST /api/buttons/create-order`、`POST /api/buttons/create-order-us`、`POST /api/buttons/create-order-card`、`GET /api/buttons/order/:orderID`、`POST /api/buttons/capture-order`。

---

### Task 2: EJS 视图 — ACDC 第 5 区块 + `window.DEMO` 新字段

**Files:**
- Modify: `src/views/paypal/jssdk-v5/buttons.ejs`

**Interfaces:**
- Consumes: 路由注入的 `sandboxCardholderName`、`sandboxBilling`（Task 1）。
- Produces: DOM id `#demo-sca`、`#card-name`、`#card-number-container`、`#card-expiry-container`、`#card-cvv-container`、`#acdc-pay-btn`；`window.DEMO.urls.createOrderCard`、`window.DEMO.urls.getOrder`、`window.DEMO.billing`。

- [ ] **Step 1: 插入 ACDC 区块**

在 `<div class="btn-slot"><div class="btn-slot-label">BCDC (Basic Card)</div><div id="btn-bcdc"></div></div>` 之后、`<div class="result-msg" id="result"...>` 之前插入一个新 `.btn-slot` 区块，字段结构逐字照搬 `src/views/paypal/jssdk-v5/acdc.ejs:42-67`（Name on Card 输入框、Card Number 容器含 `sdk-loading` spinner、Expiry/CVV `field-row`、Pay Now 按钮、测试卡提示），3DS 下拉照搬 `acdc.ejs:31-37` 放在该区块最上方；区块外层加分隔线样式 `border-top:1px solid var(--border);padding-top:var(--sp-4)`，标题 `<div class="btn-slot-label">ACDC (Advanced Card · CardFields)</div>`。注意 id 与 acdc.ejs 完全一致（`demo-sca` / `card-name` / `card-number-container` / `card-expiry-container` / `card-cvv-container` / `acdc-pay-btn`）。

- [ ] **Step 2: 扩展 `window.DEMO`**

```js
window.DEMO = {
  urls: {
    createOrder:     '/paypal/jssdk-v5/api/buttons/create-order',
    createOrderUs:   '/paypal/jssdk-v5/api/buttons/create-order-us',
    createOrderCard: '/paypal/jssdk-v5/api/buttons/create-order-card',
    getOrder:        '/paypal/jssdk-v5/api/buttons/order/:orderID',
    captureOrder:    '/paypal/jssdk-v5/api/buttons/capture-order',
  },
  billing: <%- JSON.stringify(sandboxBilling) %>,
}
```

- [ ] **Step 3: 校验 EJS 可编译渲染**

Run（在 `apps/demo-hub/` 下）：
```bash
node -e "const ejs=require('ejs');ejs.renderFile('src/views/paypal/jssdk-v5/buttons.ejs',{title:'t',provider:'paypal',sdkVersion:'jssdk-v5',currentProductKey:'buttons',currentSdkVersion:'jssdk-v5',sidebarProducts:{},showSidebar:true,currency:'USD',defaultAmount:'100.00',cnSdkUrl:'cn',usSdkUrl:'us',sandboxCardholderName:'Cross Wen',sandboxBilling:{addressLine1:'123 Townsend St',adminArea2:'San Francisco',adminArea1:'CA',postalCode:'94107',countryCode:'US'}},{},(e,h)=>{if(e){console.error(e);process.exit(1)}console.log('EJS OK','acdc-pay-btn:',h.includes('acdc-pay-btn'),'createOrderCard:',h.includes('create-order-card'))})"
```
Expected：`EJS OK acdc-pay-btn: true createOrderCard: true`，退出码 0。

---

### Task 3: 前端 JS — CardFields 初始化 + 3DS 逻辑

**Files:**
- Modify: `src/public/js/paypal/jssdk-v5/buttons.js`

**Interfaces:**
- Consumes: `window.DEMO.urls.createOrderCard / getOrder / captureOrder`、`window.DEMO.billing`；`window.paypalCN.CardFields`（Task 1 合并 SDK 后可得）；本文件已有的 `getCurrency()`、`getAmount()`、`isZeroDecimal()`、`validateAmount()`、`showResult()`。
- Produces: 页面 load 后初始化 CardFields 并渲染 3 个托管字段；点击 `#acdc-pay-btn` → `cardFields.submit({ billingAddress })` → `onApprove` 3DS 决策 → capture。

- [ ] **Step 1: 新增 CardFields 辅助函数/常量（IIFE 顶部，照搬 acdc.js）**

照搬 `src/public/js/paypal/jssdk-v5/acdc.js` 的顶层辅助：`CONTAINER_BY_EMITTED`（17-22 行）、`CONTAINER_BY_FIELD`（24-28 行）、`getSCA()`（35-38 行）、`getName()`（40-43 行）、`clearLoading(id)`（105-111 行）、`updateFieldStates(fields)`（113-129 行）。`getCurrency / isZeroDecimal / getAmount / validateAmount / showResult` 直接复用本文件已有实现，不重复定义。

- [ ] **Step 2: load 回调内追加 CardFields 初始化**

在 `window.addEventListener("load", function () { ... })` 内、US Venmo 块之后追加：

1. 守卫：
```js
if (typeof paypalCN === "undefined" || !paypalCN.CardFields) {
  clearLoading("card-number-container");
  var numEl = document.getElementById("card-number-container");
  if (numEl) numEl.innerHTML = '<p style="color:var(--fg-muted);font-size:12px;text-align:center">Card Fields not available for this account.</p>';
  return;
}
```
2. `clearLoading("card-number-container")`；定义 `doCapture(orderID)`（照搬 `acdc.js:150-167`，但 fetch body 改为 `JSON.stringify({ orderID: orderID, account: "cn" })`）。
3. `var cardFields = paypalCN.CardFields({ createOrder, onApprove, onError, onCancel, style, inputEvents })`：逐字照搬 `acdc.js:172-277`，只做 3 处替换：
   - `paypalSDK.CardFields` → `paypalCN.CardFields`
   - `createOrder` 里 `urls.createOrder` → `urls.createOrderCard`（body 保持 `{ amount, currency, scaMethod: getSCA(), cardholderName: getName(), billingAddress: (window.DEMO && window.DEMO.billing) || {} }`）
   - `onApprove` 内的 `doCapture(data.orderID)` 使用本任务第 2 步定义的 `doCapture`（走 `/api/buttons/capture-order` + `account: "cn"`）；GET order 仍用 `urls.getOrder.replace(':orderID', data.orderID)`，3DS 决策表/提示文案与 acdc.js 完全一致。
4. 渲染：
```js
if (cardFields.isEligible()) {
  cardFields.NumberField({ placeholder: '4032030176760800' }).render('#card-number-container');
  cardFields.ExpiryField({ placeholder: 'MM / YY' }).render('#card-expiry-container');
  cardFields.CVVField({ placeholder: '•••' }).render('#card-cvv-container');
} else {
  document.getElementById('card-number-container').innerHTML =
    '<p style="color:var(--fg-muted);font-size:12px;text-align:center">Card Fields not available for this account.</p>';
}
```
5. `#acdc-pay-btn` 点击处理照搬 `acdc.js:287-320`：`validateAmount()` → `payBtn.disabled = true` → `cardFields.submit({ billingAddress: { addressLine1, addressLine2, adminArea1, adminArea2, countryCode, postalCode } })`（从 `window.DEMO.billing` 取，缺失 `''`）→ `.catch` 里 `showResult('✗ ' + (err.message || String(err)), 'error')` 并 `payBtn.disabled = false`。

- [ ] **Step 3: 校验**

Run（在 `apps/demo-hub/` 下）：
```bash
node --check src/public/js/paypal/jssdk-v5/buttons.js
```
Expected：退出码 0。并 `grep -n "CardFields\|createOrderCard\|account: \"cn\"" src/public/js/paypal/jssdk-v5/buttons.js` 确认关键字存在。

---

### Task 4: 主文档同步（req / design / plan）

**Files:**
- Modify: `docs/req/paypal/2026-05-15-req-jssdk-v5.md`
- Modify: `docs/design/paypal/2026-05-18-design-be-jssdk-v5-file-map.md`
- Modify: `docs/plans/paypal/2026-05-15-plan-jssdk-v5-v1.md`

- [ ] **Step 1: 更新 req 文档**

`docs/req/paypal/2026-05-15-req-jssdk-v5.md`：
- 产品列表第 3 行 `buttons` 说明改为 `PayPal/PayLater/BCDC/Venmo Standalone 按钮 + ACDC CardFields（一页全部）`。
- 「`buttons` 页面 — 同页多 SDK 实例加载」章节：CN script `components=buttons` → `components=buttons,card-fields,funding-eligibility`（并注明 ACDC 走 CN 账户）；代码块补 `paypalCN.CardFields({...}).render('#card-number-container')` 一行/说明（可加 `GET order` 与 capture 走 CN 的注记）。
- 不改 seed SQL 文本。

- [ ] **Step 2: 更新 design（file-map）文档**

`docs/design/paypal/2026-05-18-design-be-jssdk-v5-file-map.md` 的 `Standalone Buttons` 小节：
- 标题/引言：`buttons — PayPal/PayLater/BCDC/Venmo Standalone 渲染` → 补 `+ ACDC CardFields`；引言注明「4 个按钮 + ACDC CardFields 第 5 区块」。
- 路由行补充：`cnSdkUrl` `components=buttons,card-fields,funding-eligibility`；新增 `POST /api/buttons/create-order-card`（照搬 acdc create-order：`payment_source.card` + `ACDC_EXPERIENCE_CONTEXT` + `verification.method`）；新增 `GET /api/buttons/order/:orderID`；capture 复用 `/api/buttons/capture-order`（`account: 'cn'`）。
- EJS 行补充：第 5 区块（BCDC 之后、`#result` 之前：3DS select、Name、Number/Expiry/CVV、Pay Now、测试卡提示）；`window.DEMO` 新增 `createOrderCard` / `getOrder` / `billing`。
- SDK JS 行补充：`paypalCN.CardFields` 初始化、3DS onApprove 决策、doCapture、字段状态/卡类型探针照搬 acdc.js。
- 「常用微调点」补：ACDC 样式 / 测试卡指向同文件 ACDC 段落。
- 底部路由迁移状态表 `buttons.js` 行补 `+ CardFields ACDC 端点`；「Capture 成功判断规则」表 `buttons.js` 行说明改为 `capture() 共享函数 + CardFields doCapture()`。`acdc.js` 相关段落不动。

- [ ] **Step 3: 更新 plan 文档**

`docs/plans/paypal/2026-05-15-plan-jssdk-v5-v1.md`：
- 静态 JS 对应表 `buttons.js` 行、目录树注释 `buttons.js # Custom: dual SDK (CN + US), 4 buttons`（及另一处覆盖表）、文件表 `buttons.js` 行 → 补 `+ ACDC CardFields`。
- 在 `## Task 10: Standalone Buttons Demo (CN + US dual SDK)` 区块内（Step 4 之后、`---` 之前）追加 `**2026-12-21 更新 — 增加 ACDC（CardFields）:**` 子节：摘要列出 3 个代码文件改动、SDK 合并 `card-fields`、新增 2 个端点 + capture 复用、EJS 第 5 区块、客户端 CardFields/3DS 逻辑、设计文档路径。**不改写 Task 10 原有步骤代码块与 seed SQL 文案。**

---

### Task 5: 记录类文档同步（todos / progress / test-cases / CLAUDE.md）

**Files:**
- Modify: `docs/todos.md`
- Modify: `docs/progress.md`
- Modify: `docs/test-cases.md`
- Modify: `CLAUDE.md`
- Modify: `src/routes/paypal/jssdk-v5/CLAUDE.md`

- [ ] **Step 1: `docs/todos.md`**

- 顶部「最后更新：2026-11-04（...）」→ `最后更新：2026-12-21（PayPal JSSDK v5 Standalone Buttons 增加 ACDC CardFields）`。
- 顶部（Webhook 清单之前）新增清单：
```md
## PayPal JSSDK v5 Standalone Buttons — ACDC CardFields（2026-12-21）

> 路由：`/paypal/jssdk-v5/buttons`（现有 4 按钮 + 第 5 区块 ACDC）· 设计：`docs/superpowers/specs/2026-12-21-paypal-jssdk-v5-buttons-acdc-design.md` · 计划：`docs/superpowers/plans/2026-12-21-paypal-jssdk-v5-buttons-acdc.md`

- [x] **BA-1** — 路由：`cnSdkUrl` 合并 `card-fields`；`create-order-card` + `order/:orderID`；capture 复用（`account: 'cn'`）
- [x] **BA-2** — EJS：BCDC 下方新增 ACDC 区块（3DS/Name/Number/Expiry/CVV/Pay Now）；`window.DEMO` 扩展
- [x] **BA-3** — 前端 JS：`paypalCN.CardFields` 初始化 + 3DS onApprove 决策（照搬 acdc.js）
- [x] **BA-4** — 文档同步：req / design(file-map) / plan / todos / progress / test-cases / CLAUDE.md
- [ ] **BA-5** — 浏览器实测（test-cases 用例）— ⏳ 待用户实测
```
- 静态 JS 列表 `buttons.js` 条目补 `（含 CardFields ACDC 区块）`；`Task 10 — buttons` 条目补 `+ ACDC CardFields（2026-12-21）`。

- [ ] **Step 2: `docs/progress.md`**

顶部（`# demo-hub — Progress Log` 的 `---` 之后）新增 `## 2026-12-21 — PayPal JSSDK v5 Standalone Buttons 增加 ACDC CardFields 区块` 条目：背景、完成内容（SDK 合并 / 2 新端点 / EJS 第 5 区块 / JS CardFields + 3DS）、验证（`node --check`、EJS render；浏览器实测待用户）、改动文件清单（与最终改动一致）。

- [ ] **Step 3: `docs/test-cases.md`**

顶部（Webhook 用例之前）新增 `## PayPal JSSDK v5 Standalone Buttons + ACDC（2026-12-21）` 表格，用例：
| ID | 用例 | 期望 |
| BA1 | 打开 `/paypal/jssdk-v5/buttons` | 4 个按钮正常渲染 + ACDC 第 5 区块出现；DevTools 无报错 |
| BA2 | CardFields 托管字段加载 | 卡号/有效期/CVV 可输入；卡类型 console 输出 `[ACDC] Card type...` |
| BA3 | 测试卡 `4032030176760800` 支付 | `#result` 显示 `✓ Payment captured · Order: <id>`（captures[0].status COMPLETED） |
| BA4 | 3DS 下拉 `SCA_ALWAYS` 支付 | 3DS 弹窗出现；按 liabilityShift 分支 capture/拒绝提示正确 |
| BA5 | 3DS 弹窗关闭（cancel） | 显示 `3D Secure cancelled — payment not completed.`，Pay Now 按钮恢复可点 |
| BA6 | 非法金额 + Pay Now | `amount-error` 提示，不建单 |
| BA7 | 原 4 个按钮回归（PayPal/PayLater/BCDC/Venmo） | 渲染与支付流程不受影响 |
| BA8 | `/paypal/jssdk-v5/acdc` 回归 | 原 acdc 页面正常 |
状态列全部 `⏳ 待用户实测`（除非执行时已实测）。

- [ ] **Step 4: `CLAUDE.md`（demo-hub）**

- 目录结构注释 `├── buttons.js   # 自定义（双 SDK：CN + US）` → `# 自定义（双 SDK：CN + US + CardFields ACDC）`。
- 路由列表 `GET /paypal/jssdk-v5/buttons                    # 双 SDK（CN + US）` → 补 `+ ACDC CardFields`。

- [ ] **Step 5: `src/routes/paypal/jssdk-v5/CLAUDE.md`（symlink 自动同步其余两处）**

- SDK Params 速查表 `buttons` 行 → `双 SDK：CN（components=buttons,card-fields,funding-eligibility）+ US（enable-funding=venmo）`，并注明 CN 同时用于第 5 区块 ACDC CardFields。
- 各自定义路由备注 `// buttons.js — 双 SDK（CN + US）` 行扩展：CN SDK 合并 card-fields；新端点 `create-order-card`（`payment_source.card` + `ACDC_EXPERIENCE_CONTEXT` + `verification.method`，照搬 acdc）与 `GET order/:orderID`；capture 复用 `account:'cn'`；EJS 第 5 区块；JS `paypalCN.CardFields` + 3DS 决策照搬 acdc。

---

### Task 6: 最终校验

**Files:** 无新增改动。

- [ ] **Step 1: 语法校验**

Run（在 `apps/demo-hub/` 下）：
```bash
node --check src/routes/paypal/jssdk-v5/buttons.js
node --check src/public/js/paypal/jssdk-v5/buttons.js
```
Expected：两条命令退出码均为 0。

- [ ] **Step 2: 路由 + EJS 渲染校验**

重跑 Task 1 Step 4 的路由列表命令（6 条路由）与 Task 2 Step 3 的 EJS render 命令（`EJS OK ... true true`）。

- [ ] **Step 3: 本地页面冒烟（能启动时）**

```bash
npm run dev   # 或 node src/app.js（需 Supabase 可达）
curl -s http://127.0.0.1:3000/paypal/jssdk-v5/buttons | grep -o "card-fields\|acdc-pay-btn\|create-order-card" | sort -u
```
Expected：输出包含 `acdc-pay-btn`、`card-fields`、`create-order-card`。若 Supabase 不可达导致启动失败，记录并跳过，交由用户浏览器实测。

- [ ] **Step 4: 交接用户实测**

把 `docs/test-cases.md` 的 BA1–BA8 列给用户人工测试（用户此前明确不做自动化测试）。

---

## Self-Review

- Spec coverage：SDK 合并（Task 1）、create-order-card / GET order / capture 复用（Task 1）、EJS 第 5 区块 + `window.DEMO`（Task 2）、CardFields + 3DS 照搬（Task 3）、全部现有 Standalone Buttons markdown 同步（Task 4–5）、验证（Task 6）——逐项有对应任务。
- Review Focus 每个失败模式均有对应实现约束/用例（守卫、onCancel 恢复、account cn、白名单、validateAmount、共享 #result）。
- 类型/命名一致：`createOrderCard` / `getOrder` / `create-order-card` / `order/:orderID` / `demo-sca` / `card-name` / `card-number-container` / `card-expiry-container` / `card-cvv-container` / `acdc-pay-btn` 全计划统一。
- 无 git 操作步骤（遵循项目 Git 规则）。
