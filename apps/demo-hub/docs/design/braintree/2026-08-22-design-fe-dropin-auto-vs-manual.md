# 前端设计：Braintree Drop-in「自动提交 vs 手动提交」对比 demo

- **日期**：2026-08-22
- **product_key**：`dropin-auto-vs-manual`
- **文件**：
  - `apps/demo-hub/src/views/braintree/server-sdk/dropin-auto-vs-manual.ejs`
  - `apps/demo-hub/src/public/js/braintree/server-sdk/dropin-auto-vs-manual.js`

基线：复制 `dropin-ui` 的 EJS + JS，按下述改造成"共享控件 + 两栏两实例"。前端是本 demo 的核心复杂度所在。

---

## 1. 页面布局（EJS）

```
┌──────────────────────────────────────────────────────────────┐
│ ⚠️ 风险横幅（.warn-banner）                                     │
│   自动提交在外部流程完成后立即扣款，比手动少一次用户确认，       │
│   易误触发。卡类不受影响（校验通过≠想付款，仍需手动点 Pay）。   │
├──────────────────────────────────────────────────────────────┤
│ 共享控件行（.controls-row）                                     │
│   [金额 #demo-amount] [币种 #demo-currency ▾] [3DS #threeds-toggle □] │
├───────────────────────────────┬──────────────────────────────┤
│  左栏 .col-manual              │  右栏 .col-auto               │
│  <h3>Manual submit</h3>        │  <h3>Auto submit</h3>         │
│  <p>永远需要点 Pay</p>          │  <p>外部流程完成即自动送</p>   │
│  #dropin-manual                │  #dropin-auto                 │
│  #pay-btn-manual (常显)        │  #pay-btn-auto (仅卡显示)     │
│  #reset-btn-manual             │  #reset-btn-auto              │
│  #result-manual                │  #result-auto                │
│  #response-data-manual         │  #response-data-auto         │
└───────────────────────────────┴──────────────────────────────┘
```

### 1.1 结构要点

- `partials/header`（含 vars）+ 内容 + `partials/footer`（沿用项目 EJS 结构）。
- **风险横幅**：置顶，红/橙色系（`.warn-banner`），文案见上。
- **共享控件行**：只有**一套** amount/currency/3DS，作用于两栏。
- **两栏**：`.compare-grid`（CSS grid 2 列，窄屏 stack 成上下）。每栏一个卡片容器，内含独立的 dropin 容器、pay 按钮、reset 按钮、result banner、response pre。
- **DOM id 命名**：所有两栏元素以 `-manual` / `-auto` 后缀区分，前端 JS 用后缀定位。
- 保留 `dropin-ui` 的**测试卡提示**（No 3DS / 3DS 卡号），放在共享区或页脚。
- 保留 Drop-in 废弃横幅（若 dropin-ui 有）。

### 1.2 `window.DEMO` 注入

```html
<script>
  window.DEMO = {
    clientToken: '<%- clientToken %>',
    amount:      '<%= defaultAmount %>',
    currency:    '<%= currency %>',
    urls: { transaction: '/braintree/server-sdk/api/dropin-auto-vs-manual/transaction' },
  }
</script>
<script src="https://js.braintreegateway.com/web/dropin/1.46.1/js/dropin.min.js"></script>
<script src="/js/braintree/server-sdk/dropin-auto-vs-manual.js"></script>
```
（SDK 版本与现有 Braintree demo 保持一致——实现时对照 dropin-ui 的实际版本号。）

---

## 2. 前端 JS 结构（核心）

基线复制 `dropin-ui.js`，但把"单实例"重构为"可创建两个实例、每个带 mode"。

### 2.1 常量块

- 沿用 dropin-ui 全部常量（MERCHANT_NAME / BILLING_* / SHIPPING_* / PAYPAL_* / AP_* / GP_* / PP_ITEM_*）。
- `var currentAmount = DEMO.amount; var currentCurrency = DEMO.currency;`
- **新增**：`var instances = { manual: null, auto: null };`
- **新增**：`var submitting = { manual: false, auto: false };`（探针项 4 防重复提交防抖标志）。

### 2.2 `buildDropInOptions()`

- **与 dropin-ui 完全一致**（全量 6 种支付方式、`card.vaultCard:false`、paypal+paypalCredit 共享配置、venmo、applePay v4、googlePay、`paymentOptionPriority`、3DS toggle）。
- **两栏共用同一份 options**（唯一区别是 `container` 不同）——把 container 作为参数传入：

```js
function buildDropInOptions(containerSelector) {
  var opts = { /* …与 dropin-ui 相同… */ };
  opts.container = containerSelector;   // '#dropin-manual' 或 '#dropin-auto'
  return opts;
}
```

### 2.3 创建两个实例

```js
function recreateBoth() {
  createOne('manual', '#dropin-manual', wireManual);
  createOne('auto',   '#dropin-auto',   wireAuto);
}

function createOne(mode, container, wireFn) {
  var payBtn = document.getElementById('pay-btn-' + mode);
  payBtn.disabled = true;
  // manual 按钮常显；auto 按钮默认隐藏（等 paymentOptionSelected 决定）
  payBtn.style.display = (mode === 'manual') ? '' : 'none';
  document.getElementById('reset-btn-' + mode).style.display = 'none';
  document.getElementById(container.slice(1)).innerHTML = '';
  braintree.dropin.create(buildDropInOptions(container), function (err, instance) {
    if (err) { showResult(mode, '✗ Drop-in init failed: ' + err.message, 'error'); return; }
    inspect(mode + ' instance', instance);
    instances[mode] = instance;
    wireFn(instance);
  });
}
```
> **探针项 5**：确认同一 clientToken 连续 create 两个实例不报错。**探针项 2**：确认两套 Apple Pay / Google Pay 按钮同页初始化不冲突；冲突则降级支付方式集。

### 2.4 左栏接线 `wireManual(instance)`（手动，不自动送）

```js
function wireManual(instance) {
  var payBtn = document.getElementById('pay-btn-manual');
  if (instance.isPaymentMethodRequestable()) payBtn.disabled = false;
  instance.on('paymentMethodRequestable', function () { payBtn.disabled = false; });
  instance.on('noPaymentMethodRequestable', function () { payBtn.disabled = true; });
  instance.on('paymentOptionSelected', function (e) { inspect('manual paymentOptionSelected', e); });
  payBtn.onclick = function () { onPayClick('manual', instance); };
  // ⚠️ 关键：manual 不监听自动提交，PayPal/Venmo 完成后仍需点 Pay（探针项 3）。
}
```

### 2.5 右栏接线 `wireAuto(instance)`（你确认的方案）

```js
function wireAuto(instance) {
  var payBtn = document.getElementById('pay-btn-auto');

  // ① paymentOptionSelected：控按钮显隐（视觉层）
  instance.on('paymentOptionSelected', function (e) {
    inspect('auto paymentOptionSelected', e);   // 探针项 1：确认字段名与取值
    var isCard = isCardOption(e);               // 实测后定型（见下）
    payBtn.style.display = isCard ? '' : 'none';
  });

  // ② paymentMethodRequestable：控是否自动送（行为层）
  instance.on('paymentMethodRequestable', function (event) {
    inspect('auto paymentMethodRequestable', event);
    if (event.paymentMethodIsSelected) {
      onPayClick('auto', instance);             // 外部流程完成 → 自动提交
    } else {
      payBtn.disabled = false;                  // 卡校验通过 → 亮按钮，等手动点
    }
  });
  instance.on('noPaymentMethodRequestable', function () { payBtn.disabled = true; });

  payBtn.onclick = function () { onPayClick('auto', instance); };
}

// 探针实测后定型：paymentOptionSelected 事件里卡的判断
function isCardOption(e) {
  // 占位：实测 dropin-ui 探针后确定字段名/取值
  // 预期形如 e.paymentOption === 'card'（若为 'CreditCard' 则改此处）
  return e && e.paymentOption === 'card';
}
```

> **探针项 4**：`paymentMethodRequestable` 对外部流程可能触发多次；`onPayClick` 内用 `submitting[mode]` 防抖，避免重复扣款。

### 2.6 提交 `onPayClick(mode, instance)`

- 与 dropin-ui 的 `onPayClick` 基本一致，但**参数化 mode**，结果写入对应栏。

```js
function onPayClick(mode, instance) {
  if (submitting[mode]) return;      // 防重复（探针项 4）
  submitting[mode] = true;
  var payBtn = document.getElementById('pay-btn-' + mode);
  payBtn.disabled = true;

  var requestOpts = build3DSRequestOpts();   // 与 dropin-ui 相同（3DS billing/shipping）
  instance.requestPaymentMethod(requestOpts, function (err, payload) {
    if (err) {
      showResult(mode, '✗ ' + err.message, 'error');
      submitting[mode] = false; payBtn.disabled = false; return;
    }
    // 探针：payload.type / nonce / deviceData(截断) / threeDSecureInfo
    var apBillingContact = extractApBillingContact(payload);   // BT-5
    fetch(DEMO.urls.transaction, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nonce:        payload.nonce,
        deviceData:   payload.deviceData,       // 各实例各自的 deviceData（探针项 6）
        paymentType:  payload.type,
        amount:       currentAmount,
        currency:     currentCurrency,
        payerEmail:   payload.details && payload.details.email || undefined,        // BT-6
        payerPhone:   payload.details && payload.details.phone || undefined,
        payerCountry: payload.details && payload.details.countryCode || undefined,
        apBillingContact: apBillingContact,
      }),
    })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        submitting[mode] = false;
        if (data.error) {
          showResult(mode, '✗ ' + data.error, 'error');
          instance.clearSelectedPaymentMethod();
          payBtn.disabled = false;
        } else {
          showResult(mode, '✓ ' + data.status + ' · TX: ' + data.transactionId + ' · ' + payload.type, 'success');
          showResponseData(mode, data.transaction || data);
          payBtn.style.display = 'none';
          document.getElementById('reset-btn-' + mode).style.display = 'block';
        }
      })
      .catch(function (e) {
        submitting[mode] = false;
        showResult(mode, '✗ Network error: ' + e.message, 'error');
        payBtn.disabled = false;
      });
  });
}
```

- `showResult(mode, msg, type)` / `showResponseData(mode, data)` / `clearResponseData(mode)`：把 dropin-ui 的对应函数**加 mode 参数**，用 `document.getElementById('result-' + mode)` 等定位。

### 2.7 共享控件 `wireControls()`

- **金额变更**：`currentAmount = value`；对 **两个** 实例都执行 dropin-ui 的 `updateConfiguration` 同步（paypal/paypalCredit 的 amount+lineItems+amountBreakdown、applePay paymentRequest、googlePay transactionInfo）。抽成 `syncAmount(instance)`，对 manual/auto 各调一次。
- **币种变更**：`window.location.href = '?currency=' + newCurrency + '&amount=' + newAmount;`（reload 重新生成 clientToken，BT-2）。
- **3DS toggle**：`teardownBoth()` 后 `recreateBoth()`。
- **两个 reset 按钮**：各自清空本栏 result/response，然后**只重建本栏实例**（`teardownOne(mode)` + `createOne(mode,…)`），不影响另一栏。

### 2.8 探针（Inspect/Probe 规则，前缀 `[dropin-avm-PROBE]`）

- `inspect('manual instance' / 'auto instance', instance)`（各 create 后）。
- `inspect('auto paymentOptionSelected', e)` / `inspect('manual paymentOptionSelected', e)`（**探针项 1** 定型 isCardOption）。
- `inspect('auto paymentMethodRequestable', event)`（确认 `paymentMethodIsSelected` 值）。
- `requestPaymentMethod payload` 分组打印（type/nonce/deviceData 截断/3DS）。
- `inspect('transaction', data.transaction || data)`。

---

## 3. 教学呈现重点

- 页面用左右两栏的**行为差异**讲清"同一份 Drop-in 配置、同一批支付方式，仅提交策略不同"：
  - 选 PayPal/Venmo：左栏完成后按钮仍亮、要再点；右栏完成即自动扣、按钮已隐。
  - 选卡：左右两栏都要点 Pay（右栏按钮此时才出现），演示"自动提交不适用于卡"。
- 风险横幅贯穿：自动提交 = 少一次用户确认，误触发即扣款。

---

## 4. 与 dropin-ui 的差异清单（实现时对照）

1. EJS：加风险横幅 + 共享控件行 + 两栏（`-manual`/`-auto` 后缀 DOM）；`window.DEMO.urls.transaction` 指向本 demo 端点。
2. JS：单实例 → 双实例（`instances.manual/auto`）；`buildDropInOptions(container)` 参数化；`showResult/showResponseData/onPayClick` 加 `mode` 参数。
3. 左栏 `wireManual`：不接自动提交。
4. 右栏 `wireAuto`：`paymentOptionSelected` 控按钮显隐 + `paymentMethodIsSelected` 控自动送。
5. 新增 `submitting[mode]` 防抖（防外部流程重复自动提交）。
6. 控件同步 `updateConfiguration` 对两实例各做一次；reset 按栏隔离。
