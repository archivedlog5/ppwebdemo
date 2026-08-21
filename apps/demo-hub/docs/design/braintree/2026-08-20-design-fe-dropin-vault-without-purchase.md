# 前端设计：Braintree Drop-in Vault（不下单）+ 卡验证

- **日期**：2026-08-20
- **product_key**：`dropin-vault-without-purchase`
- **文件**：
  - `apps/demo-hub/src/views/braintree/server-sdk/dropin-vault-without-purchase.ejs`
  - `apps/demo-hub/src/public/js/braintree/server-sdk/dropin-vault-without-purchase.js`

基线：复制 `dropin-vault-with-purchase` 的 EJS + JS，按下述改动裁剪。

---

## 1. EJS（视图）改动

相对 with-purchase：

| 区块 | 改动 |
|---|---|
| 页头副标题 | 改为 "Drop-in UI — vault a payment method with card verification (no purchase)" |
| **金额行 `.amount-row`** | **移除整块**（`#demo-amount` 及 wrapper）；**保留币种选择器**（拆出单独一行或保留在原行左侧） |
| Customer ID 组 | 不变（前缀 `demo-cust-` + 后缀输入，默认 `00001`），label 文案改 "Customer ID (new or existing)" |
| 3DS toggle | 不变（保留） |
| 废弃横幅 | 不变（保留，含 Hosted Fields / PayPal 链接） |
| 按钮 | 主按钮文案 "Vault Payment Method"；`#reset-btn` 文案 "Vault Another" |
| 结果区 | `#result` banner + `#response-data` pre 不变，用于展示 vault token + 验证结果 |
| 测试卡提示 | 保留（No 3DS / 3DS 卡号） |
| `window.DEMO` | 去掉 `amount` 字段；`urls.vault = '/braintree/server-sdk/api/dropin-vault-without-purchase/vault'`（改名，不叫 transaction） |
| SDK 脚本 | Drop-in `1.46.1` + `/js/braintree/server-sdk/dropin-vault-without-purchase.js` |

`window.DEMO` 注入：
```html
<script>
  window.DEMO = {
    clientToken: '<%- clientToken %>',
    currency: '<%= currency %>',
    urls: { vault: '/braintree/server-sdk/api/dropin-vault-without-purchase/vault' },
  }
</script>
```

---

## 2. JS（Drop-in 逻辑）改动

### 2.1 常量块

- **新增** `VERIFICATION_AMOUNT = '1.00'`：用于 3DS `requestPaymentMethod` 的 `amount`（那里需正数），以及作为 Apple Pay `paymentRequest.total` / Google Pay `transactionInfo.totalPrice` 的兜底金额。**不展示给用户。**
  - **F3**：Apple Pay `total` 用 `type:'pending'`（非 final），先探针 `'0.00'`；不行回退 `'1.00'`。
  - **F1 提示**：Apple/Google Pay 的无购买 vault 受商户 recurring/network-tokenization 开通限制（详见 req §4.0），本 demo 视为探针实测项。
- **移除** `currentAmount`（无金额输入）；保留 `currentCurrency = DEMO.currency`。

### 2.2 `buildDropInOptions()`

| 支付方式 | 配置 |
|---|---|
| **card** | `vaultCard: false`（BT-3，服务端 vault）；`overrides.fields.cvv.placeholder` 保留 |
| **paypal** | **`flow: 'vault'`**；保留 `displayName`；可加 `billingAgreementDescription`。**移除** checkout 相关（amount / currency / lineItems / amountBreakdown / shippingAddressOverride / requestBillingAgreement / intent / userAction） |
| **paypalCredit** | **删除**（Credit 仅 checkout） |
| **venmo** | `allowNewBrowserTab: false`（不变） |
| **applePay** | `applePaySessionVersion: 4`（BT-4）；**F3**：`paymentRequest.total = { label: '<商户> · card verification', amount: VERIFICATION_AMOUNT, type: 'pending' }`（无购买不用 `type:'final'`，避免向买家显示「$1.00 final」误导；探针确认 `'0.00'+pending` 能否渲染，不行回退 `'1.00'+pending`）；`requiredBillingContactFields: ['name','phone','email','postalAddress']`（AVS 用）；**移除** lineItems |
| **googlePay** | `transactionInfo.totalPrice = VERIFICATION_AMOUNT`，`totalPriceStatus:'FINAL'`，currency 不变；**F2**：显式 `allowedPaymentMethods:[{ type:'CARD', parameters:{ allowedAuthMethods:['PAN_ONLY','CRYPTOGRAM_3DS'], billingAddressRequired:true, billingAddressParameters:{ format:'FULL' } } }]` —— 两类都请求让两类买家都能进 vault 流程。**两类卡都能 vault**（官方 `payment-methods-google-pay.md`）：Google 账户卡（PAN_ONLY）可用于未来交易 + recurring；设备卡（CRYPTOGRAM_3DS）**仅**能用于 recurring/MIT。**⚠️ PayPal-via-Google-Pay（Google Pay account）不能 vault**，买家选它会失败 → 探针覆盖 |
| `paymentOptionPriority` | `['card','paypal','venmo','applePay','googlePay']`（去掉 paypalCredit） |
| `threeDSecure` | 若 `#threeds-toggle` 勾选，`opts.threeDSecure = true`（不变）。**F4**：3DS 对 `card` **和 Google Pay** 都生效（Google Pay 3DS 在之前 drop-in demo 已实测可行）；**Apple Pay** 钱包内部跳过 3DS。无需代码特判，但 test-cases 需覆盖「3DS 开着选 Google Pay 走验证、选 Apple Pay 不报错」 |

### 2.3 事件绑定 `wireControls()`

- **移除**金额变更监听及所有 `updateConfiguration('...','amount'/'lineItems'/...)` 同步逻辑（无金额）。
- **保留**币种切换：`window.location.href = '?currency=' + newCurrency`（reload 重新生成 clientToken，BT-2）。
- **保留** 3DS toggle → `teardownAndRecreate`。
- **保留** Customer ID 默认后缀填充 + reset 逻辑。

### 2.4 `onPayClick()` → 提交 vault

- 3DS 分支：`requestOpts.threeDSecure.amount = VERIFICATION_AMOUNT`（其余 billingAddress / additionalInformation 不变）。
- `requestPaymentMethod` 回调后：
  - 探针打印 `payload.type` / `nonce` / `deviceData`(截断) / `threeDSecureInfo`。
  - 提取 `apBillingContact`（BT-5）与 PayPal `payerEmail/Phone/Country`（BT-6）。
  - `fetch(DEMO.urls.vault, { POST, body: { nonce, deviceData, paymentType, currency, customerId, payerEmail, payerPhone, payerCountry, apBillingContact } })`。
    - **注意**：body 无 `amount` 字段。
- 响应处理：
  - `data.error` → 显示错误；若 `data.verification` 存在，附带展示 status / processorResponseText（说明卡验证被拒未入库）；`instance.clearSelectedPaymentMethod()`；重新启用按钮。
  - 成功 → banner：`✓ Vaulted · token: <token> · <status> · customer: <id> · <type>`；`showResponseData(data.paymentMethod)`；隐藏主按钮、显示 "Vault Another"。

### 2.5 探针（Inspect/Probe 规则）

沿用 `inspect()` 函数（前缀 `[dropin-vault-noP-PROBE]`）：
- `inspect('instance', instance)`（create 后）
- `requestPaymentMethod payload` 分组打印
- `inspect('vault result', data.paymentMethod || data)`
- 打印 `data.verification`（status / processorResponseCode / cvvResponseCode / avs*）

---

## 3. 结果区展示重点（教学价值）

`#response-data` 展示完整 `paymentMethod`；banner 精简展示：

```
✓ Vaulted · token: xxxxx · verified · CVV: M · AVS: M · customer: demo-cust-00001 · CreditCard
✗ Card verification failed · processor_declined · 2000 Do Not Honor（未入库）
```

- 卡类：突出 `verification.status` + `processorResponseCode/Text` + `cvvResponseCode` + AVS。
- 非卡类（PayPal/Venmo）：无 verification，展示 token + type 即可。

---

## 4. 与 with-purchase 的差异清单（实现时对照）

1. EJS 去金额行；`window.DEMO` 去 amount，url 改 `vault`。
2. JS 去 `currentAmount` / 金额同步；加 `VERIFICATION_AMOUNT`。
3. PayPal → `flow:'vault'`；删 paypalCredit。
4. Apple/Google Pay 金额用 `VERIFICATION_AMOUNT`。
5. fetch 端点 `vault`，body 无 amount。
6. 结果展示改为 token + 验证结果。
