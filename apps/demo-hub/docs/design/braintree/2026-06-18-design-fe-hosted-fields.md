# 设计文档（前端/UI）— Braintree server-sdk / Hosted Fields

**日期：** 2026-06-18
**状态：** 设计完成，待实现（实现需切换到非 Opus 模型）
**路由：** `/braintree/server-sdk/hosted-fields`
**关联：**
- 后端设计：`docs/design/braintree/2026-06-18-design-be-hosted-fields.md`
- 参考：`docs/reference/braintree/braintree-hosted-fields-setup-integration-v3.md`、`braintree-hosted-fields-styling.md`、`braintree-hosted-fields-events.md`、`braintree-web-HostedFields.md`、`braintree-web-hosted-fields-module.md`
- 设计系统：`apps/demo-hub/DESIGN.md`，token 见 `src/public/css/base.css`，复用样式 `src/public/css/sandbox.css`

---

## 1. 设计目标

在现有极简沙盒深色主题下，把卡片字段做得**精致、状态清晰、可访问**：
- 字段是 Braintree 注入的 iframe（内部 input），外层是我们的 `<div>` 容器——**容器样式归我们，input 内文字样式经 JS `styles` 配置**（styling.md）。
- 用 Braintree 自动切换的容器 class（`braintree-hosted-fields-focused/valid/invalid`）驱动视觉状态。
- 卡号字段右侧显示**卡种品牌图标**（随 `cardTypeChange` 事件切换）。
- 所有 8 个事件 + 关键对象 inspect 打印到控制台（用户硬性要求）。

---

## 2. 复用现有 CSS（关键：几乎零新增样式）

`sandbox.css` 已为 PayPal ACDC/CardFields 准备了一套 hosted-field 容器样式，**直接复用**：

| 现有 class | 用途 | 是否复用 |
|---|---|---|
| `.sandbox-page` / `.sandbox-card` | 页面 + 卡片容器 | ✅ |
| `.field-group` / `.field-label` | 字段块 + 标签（9px 大写 mono 标签） | ✅ |
| `.field-host` | 字段容器（深底 + border + radius + padding） | ✅ |
| `.field-host.focused` | 聚焦态（accent 边框 + glow ring） | ✅ |
| `.field-host--valid` | 有效态（绿色边框） | ✅ |
| `.field-host--invalid` | 无效态（红色边框 + 红 glow） | ✅ |
| `.field-row` | 两列网格（有效期 + CVV 并排，窄屏单列） | ✅ |
| `.amount-row` / `.currency-select` / `.amount-input` | 币种 + 金额 | ✅ |
| `.threeds-row` / `.threeds-switch`（dropin.ejs 内） | 3DS 开关（搬到本页 `<style>`） | ✅ 复制 |
| `.pay-btn` / `.pay-btn-braintree` | 主按钮（紫色品牌渐变） | ✅ |
| `.result-msg` / `.test-hint` | 结果区 + 测试卡提示 | ✅ |

**class 映射约定（重要）：** Braintree 切换的是 `braintree-hosted-fields-focused/valid/invalid`，现有 CSS 用的是 `.focused` / `--valid` / `--invalid`。两条路任选其一（实现时定）：
- **方案 A（推荐，零 JS）**：在本页 `<style>` 里加 3 行别名，把 Braintree 的 class 直接挂到现有视觉规则上：
  ```css
  #hf-number.braintree-hosted-fields-focused,
  #hf-expiration.braintree-hosted-fields-focused,
  #hf-cvv.braintree-hosted-fields-focused { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent-glow); }
  /* valid / invalid 同理映射到 --valid / --invalid 的颜色 */
  ```
- 方案 B：监听 `validityChange`/`focus`/`blur` 事件，用 JS toggle 现有 `.focused/--valid/--invalid`。

> 推荐 A：Braintree 已自动管理 class，无需 JS 介入，更稳。新增样式仅几行别名 + 卡种图标定位。

---

## 3. 页面结构（EJS）

```
sandbox-page
└── sandbox-card
    ├── sandbox-header（provider-badge "Braintree · server-sdk · Hosted Fields" + h1 + 副标题）
    ├── amount-row（currency-select + amount-input）           ← 同 dropin
    ├── threeds-row（3DS 开关，默认关）                          ← 同 dropin
    ├── sandbox-mode-badge "⚡ Sandbox Mode"
    ├── 表单 #hf-form
    │   ├── field-group：Card Number
    │   │   └── field-host #hf-number（含右侧 .hf-card-icon 卡种图标位）
    │   ├── field-row
    │   │   ├── field-group：Expiration (MM/YY)  → field-host #hf-expiration
    │   │   └── field-group：CVV                 → field-host #hf-cvv
    │   └── pay-btn pay-btn-braintree #pay-btn（初始 disabled）
    ├── reset-btn（成功后显示 "New Payment"）
    ├── result-msg #result
    ├── <pre> #response-data（隐藏，成功后显示完整 transaction）
    └── test-hint（测试卡号）
```

字段 id 用 `hf-` 前缀，避免与 PayPal ACDC 容器 id 冲突。

**EJS 只注入配置（EJS/JS 分离原则）：**
```html
<script>
  window.DEMO = {
    clientToken: '<%- clientToken %>',
    amount:   '<%= defaultAmount %>',
    currency: '<%= currency %>',
    urls: { transaction: '/braintree/server-sdk/api/hosted-fields/transaction' },
  }
</script>
<script src="https://js.braintreegateway.com/web/3.143.0/js/client.min.js"></script>
<script src="https://js.braintreegateway.com/web/3.143.0/js/hosted-fields.min.js"></script>
<script src="https://js.braintreegateway.com/web/3.143.0/js/three-d-secure.min.js"></script>
<script src="https://js.braintreegateway.com/web/3.143.0/js/data-collector.min.js"></script>
<script src="/js/braintree/server-sdk/hosted-fields.js"></script>
```

> SDK 版本 `3.143.0` 与参考文档一致。

---

## 4. 字段内部文字样式（JS `styles` 配置）

按 styling.md，`hostedFields.create` 传 `styles`（控制 iframe 内 input 文字，**只能用系统字体**，自定义 web 字体不支持，故用 monospace 贴近 Space Mono 观感）：

```js
styles: {
  'input': {
    'font-size': '14px',
    'font-family': 'Space Mono, Menlo, Consolas, monospace',  // 系统等宽兜底
    'color': '#F8FAFC',                                        // --fg
    'transition': 'color 160ms',
  },
  'input::placeholder': { 'color': '#64748B' },                // --fg-subtle
  ':focus':   { 'color': '#F8FAFC' },
  '.valid':   { 'color': '#22C55E' },                          // --accent 绿
  '.invalid': { 'color': '#EF4444' },                          // --error 红
}
```

> 注意：iframe 内**无法**用 CSS 变量（跨 frame），故此处写死与 token 对应的十六进制值，并在注释标明对应变量。容器（外层 div）样式仍走 CSS 变量。

---

## 5. 字段配置（fields）

只渲染 3 个字段（按确认范围）：

```js
fields: {
  number:         { container: '#hf-number',     placeholder: '4111 1111 1111 1111' },
  expirationDate: { container: '#hf-expiration', placeholder: 'MM/YY' },
  cvv:            { container: '#hf-cvv',         placeholder: '•••' },
}
```

持卡人姓名 / 邮编不作为字段，作为常量放入 `tokenize()` 的 `billingAddress`（见第 7 节）。

---

## 6. 卡种品牌图标（cardTypeChange 驱动）

卡号容器 `#hf-number` 内右侧绝对定位一个 `.hf-card-icon`，随 `cardTypeChange` 事件更新：

- 事件 `event.cards`：长度为 1 时取 `event.cards[0].type`（如 `visa`/`master-card`/`american-express`），映射到内联 SVG 图标（**不用 emoji**，符合 no-emoji-icons 规则）。
- 多于 1 种（输入前缀不明）→ 显示中性「卡片」轮廓图标。
- 同时按 `event.cards[0].code`（CVV/CID + size 3/4）更新 CVV 字段 placeholder（`•••` / `••••`）与 label 文案（events.md 示例做法）。

```
新增样式（本页 <style>，约 6 行）：
.field-host { position: relative; }
.hf-card-icon { position:absolute; right:12px; top:50%; transform:translateY(-50%);
                width:28px; height:18px; opacity:.9; pointer-events:none; }
#hf-number { padding-right: 48px; }   /* 给图标让位 */
```

图标资源：内联 SVG（visa/mastercard/amex/discover + 中性卡），放在 JS 的常量 Map 里，按 type 切换 `innerHTML`。

---

## 7. 前端交互流程（`public/js/braintree/server-sdk/hosted-fields.js`）

IIFE 包裹，从 `window.DEMO` 读配置。流程：

```
1. console.log('[hosted-fields] hosted-fields.js loaded')
2. client.create({ authorization: DEMO.clientToken }, cb)
   → inspect('client', clientInstance)
3. hostedFields.create({ client, styles, fields }, cb)
   → inspect('hostedFields', hfInstance)
   → 绑定全部 8 个事件（见第 8 节）
   → 初始 pay-btn 保持 disabled，由 validityChange/getState 控制
4. dataCollector.create({ client }, cb) → deviceData（inspect）
5. 若 3DS 开关开启时点支付：threeDSecure.create({ version: 2, client }) → inspect('threeDSecure')
6. 点击 Pay：
   a. state = hfInstance.getState(); inspect('state', state)
      所有字段 isValid 才继续，否则 showResult 提示 + 高亮无效字段
   b. hfInstance.tokenize({
        cardholderName: HF_CARDHOLDER_NAME,        // 常量
        billingAddress: { postalCode: HF_POSTAL_CODE, /* 其余 C 同步常量 */ },
      }, cb)
      → inspect('tokenizePayload', payload)；rawNonce = payload.nonce
   c. 若 3DS 开关开：
        threeDSecure.verifyCard({
          nonce: rawNonce,
          amount: currentAmount,
          bin: payload.details.bin,
          email: HF_BILLING_EMAIL,
          billingAddress: { /* givenName/surname/streetAddress/... 常量 */ },
          onLookupComplete: function (data, next) { console.log('[hf] 3DS lookup:', data); next() },
        }, cb)
        → inspect('verifyCard result', result)
        → liabilityShift 决策（见下）；finalNonce = result.nonce
      否则 finalNonce = rawNonce
   d. fetch POST DEMO.urls.transaction
        body: { nonce: finalNonce, deviceData, amount, currency, threeDSecure: result?.threeDSecureInfo }
      → inspect('transaction', data.transaction || data)
      → 成功：showResult('✓ ' + status + ' · TX: ' + id) + showResponseData(transaction)
              pay-btn 隐藏，reset-btn 显示
      → 失败：showResult('✗ ' + error)，pay-btn 复位
```

**liabilityShift 决策（复用 ACDC 规则，与母文档一致）：**

```
result.threeDSecureInfo.liabilityShifted / liabilityShiftPossible / status:
- liabilityShifted === true                      → 继续扣款
- status 'authenticate_successful'               → 继续
- 'authenticate_attempt_successful'              → 继续（attempted）
- enrollment N/U/B（未入会/不可用/绕过）          → 继续（无法 3DS，按未入会处理）
- 其他（failed / rejected）                       → 拒绝，showResult 错误
- unknown                                         → 提示重试
```
> 实际字段名以 inspect 输出为准（用户记忆：v6 新集成需先 inspect 再定逻辑——此处同样先实测 `verifyCard result` 结构再固定决策分支），结论记入 `debug-log.md`。

---

## 8. 事件全打印 + inspect（用户硬性要求）

**全部 8 个事件**用统一处理器绑定，逐个打印到控制台：

```js
var HF_EVENTS = ['focus','blur','empty','notEmpty','cardTypeChange','validityChange','inputSubmitRequest','binAvailable']
HF_EVENTS.forEach(function (name) {
  hfInstance.on(name, function (event) {
    console.log('[hf-EVENT] ' + name + ' · emittedBy=' + (event && event.emittedBy), event)
    if (name === 'cardTypeChange' || name === 'binAvailable') inspect('event:' + name, event)
  })
})
```

- `inputSubmitRequest` 额外触发一次「尝试提交」（等价用户按回车）。
- `validityChange` 里调用 `getState()` 计算整体表单是否有效 → 控制 `pay-btn.disabled`。
- `cardTypeChange` 里更新卡种图标 + CVV placeholder/label。

**`inspect()` 函数**（项目统一规范，前缀 `hf`）：

```js
function inspect(label, obj) {
  try {
    console.group('[hf-PROBE] ' + label)
    console.log('value:', obj); console.dir(obj)
    if (obj && typeof obj === 'object') {
      console.log('own keys     :', Object.keys(obj))
      console.log('own props    :', Object.getOwnPropertyNames(obj))
      var proto = Object.getPrototypeOf(obj)
      console.log('proto        :', proto)
      if (proto) console.log('proto methods:', Object.getOwnPropertyNames(proto))
    }
  } finally { console.groupEnd() }
}
```

**inspect 时机：** client 实例、hostedFields 实例、threeDSecure 实例、dataCollector/deviceData、`getState()`、`tokenize` payload、`verifyCard` result、后端 transaction 响应、`cardTypeChange`/`binAvailable` 事件对象。

---

## 9. 状态与可访问性（UX 规则落地）

| UX 规则 | 落地方式 |
|---|---|
| `form-labels` / `input-labels` | 每个 `field-host` 上方有 `.field-label`（非 placeholder 占位） |
| `focus-states` | `braintree-hosted-fields-focused` → accent 边框 + glow（复用 `.field-host.focused`） |
| `inline-validation` | 依赖 `validityChange`/`blur` 事件 + `--valid/--invalid` 容器态（on-blur 而非每次按键） |
| `input-affordance` | `.field-host` 深底 + border + radius，视觉上像 input |
| `submit-feedback` | 点击后 pay-btn disabled → 成功/失败文案（`.result-msg`） |
| `error-feedback` | tokenize 错误按 `tokenizeErr.code` 分类提示（HostedFields.md 错误码表） |
| `touch-target` | `.field-host` min 高度足够；pay-btn ≥44px |
| `color-not-only` | 有效/无效除颜色外，配文案提示 + 卡种图标；result-msg 带 ✓/✗ 符号 |
| `aria-live` | `#result` 加 `role="alert" aria-live="polite"`（同 dropin） |
| `no-emoji-icons` | 卡种用内联 SVG，非 emoji |
| `reduced-motion` | 仅用 border-color/box-shadow 过渡，幅度小；不阻塞输入 |

**tokenize 错误码 → 文案**（HostedFields.md）：
- `HOSTED_FIELDS_FIELDS_EMPTY` → "请填写卡片信息"
- `HOSTED_FIELDS_FIELDS_INVALID` → "以下字段无效：" + `details.invalidFieldKeys`
- `HOSTED_FIELDS_FAILED_TOKENIZATION` → "卡片校验失败，请检查卡号"
- `HOSTED_FIELDS_TOKENIZATION_NETWORK_ERROR` → "网络错误，请重试"
- default → 通用错误 + 打印原始 err

---

## 10. 控件联动

- **币种切换**：`change` → `window.location.href = '?currency=' + v + '&amount=' + amt`（重新生成 clientToken，规则 BT-2）。
- **金额变更**：`change` → 更新 `currentAmount`（Hosted Fields 不像 dropin 需要 updateConfiguration，金额只在 tokenize/verifyCard/sale 时使用，故仅更新变量即可）。
- **3DS 开关**：仅切换一个布尔，不重建（Hosted Fields 的 3DS 是支付时按需 `verifyCard`，与 dropin 的「create 时传 threeDSecure」不同，**无需 teardown 重建**）。
- **New Payment（reset）**：清空 result/response，`hfInstance.clear('number'/'cvv'/'expirationDate')`，pay-btn 复位。

---

## 11. 前端常量块（IIFE 顶部，规则 BT-1）

前端无法 require，复制一份与服务端对应的常量（同 dropin 做法）：

```js
var HF_CARDHOLDER_NAME = 'John Doe'
var HF_BILLING_EMAIL   = 'john.doe@example.com'
var HF_POSTAL_CODE     = '60622'
// 3DS billingAddress：givenName/surname/streetAddress/locality/region/countryCodeAlpha2/phoneNumber
// 取值与 dropin-ui.js 常量块一致
```

---

## 12. 新增样式清单（本页 `<style>`，最小化）

1. Braintree class → 现有视觉规则别名（focused/valid/invalid，方案 A）。
2. `.field-host { position: relative }` + `.hf-card-icon` 定位 + `#hf-number { padding-right:48px }`。
3. 3DS 开关样式（从 dropin.ejs 复制 `.threeds-row/.threeds-switch/.threeds-label`）。

其余全部复用 `sandbox.css`。**不改全局 CSS 文件**，新增样式内联在本页 `<style>`，避免影响其他 demo。

---

## 13. 成功标准（前端可验证）

- 三字段渲染为深色容器，聚焦显示绿色 ring，输错变红、输对变绿。
- 输入卡号时右侧出现对应卡种 SVG；CVV placeholder 随 amex 变 4 位。
- 8 个事件在控制台逐条打印；client/hostedFields/state/payload/transaction 等对象均有 `[hf-PROBE]` inspect 分组。
- 普通卡支付成功显示 TX；3DS 开关开 + 3DS 卡走 challenge 后成功。
- 字段无效时 pay-btn 不可点击，提交被 `getState()` 拦截。
