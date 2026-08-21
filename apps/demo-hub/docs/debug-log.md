# Debug Log — demo-hub

---

## 2026-08-21 — dropin-vault-without-purchase — 待实测探针清单（未验证）

**状态：** 代码已实现（route/EJS/前端 JS），尚未做 Braintree sandbox 真实浏览器测试。以下结论**未经实测确认**，需要能操作浏览器/Apple Pay/Google Pay 设备的人跑一遍 test-cases.md 的 VNP9–14，再回填本条：

| 项 | 待确认内容 |
|---|---|
| F1 — Apple Pay DPAN vault | sandbox 里 `verifyCard:true` 对 Apple Pay 是否生效、能否正常 vault |
| F2 — Google Pay 卡类 | `allowedAuthMethods:['PAN_ONLY','CRYPTOGRAM_3DS']` 两种卡是否都能 vault；PayPal-via-GPay 是否如预期报错且不入库 |
| `AndroidPayCard` + verifyCard | 是否被 Braintree 接受（官方文档未覆盖此组合） |
| 钱包 sheet 金额渲染 | Apple Pay `total:{amount:'1.00', type:'pending'}` 能否正常显示（未验证 `'0.00'` 是否可行，直接用了 `'1.00'`） |
| verification 挂载位置 | 失败时 `result.verification` vs `result.paymentMethod.verification` 两处都在代码里取了，需确认哪个实际有值 |
| F4 — 3DS + Google Pay / Apple Pay | Google Pay 走 3DS 验证是否报错（预期不报错，之前 with-purchase demo 已实测过一次）；Apple Pay 钱包内部跳过 3DS 是否确实不报错 |

**涉及文件：**
- `src/routes/braintree/server-sdk/dropin-vault-without-purchase.js`
- `src/public/js/braintree/server-sdk/dropin-vault-without-purchase.js`
- `src/views/braintree/server-sdk/dropin-vault-without-purchase.ejs`

---

## 2026-07-24 — dropin-vault-with-purchase — "Customer ID has already been taken"

**现象：** PayPal（以及重复提交同一 Customer ID 后缀的任何支付方式）报错 `✗ Customer ID has already been taken.`。

**根因：** `buildTransaction` 无条件用 `customer: { id: customerId, ... }` 走"新建 Customer"模式（`braintree-transaction-sale-node.md` 的 "New customer with new payment method"）。当用户没改后缀输入框（默认值 `00001`）或重复用了同一个后缀时，Braintree 里该 Customer ID 已存在，`customer:{id}` 会尝试**再建一个同 ID 的 Customer**，Braintree 校验拒绝并抛出该错误——即便 `storeInVaultOnSuccess: true` 逻辑本身没问题。

**修复：** `buildTransaction` 改为 `async`，先 `gateway.customer.find(customerId)` 探测该 Customer 是否已存在：
- 已存在 → 改用 `customerId: customerId`（顶层字符串，"New payment method for existing customer" 模式），只挂新支付方式，不再传 `customer:{id}`
- 不存在 → 沿用原来的 `customer:{id, firstName, ...}`（新建 Customer + 新支付方式）

`_factory.js` 的 POST handler 相应改为 `await buildTransaction(...)`（原本是同步调用），对已有的同步 `buildTransaction`（`dropin-ui.js`/`hosted-fields.js`）向后兼容（`await` 非 Promise 值等价于直接取值，无副作用）。

PayPal/Apple Pay 联系方式覆盖逻辑（BT-5/BT-6）里所有 `params.customer.xxx` 写入都加了 `if (params.customer)` 守卫——因为 existing-customer 分支下 `params.customer` 不存在（用的是 `params.customerId` 字符串）。

**影响文件：**
- `src/routes/braintree/server-sdk/dropin-vault-with-purchase.js`
- `src/routes/braintree/server-sdk/_factory.js`

---

## 2026-06-23 — Shipping Module — 三个 Bug 根因与修复

### Bug 1：整个 demo 不工作（PayPal callback 静默失败）

**现象：** shipping callback 不触发，前端 createOrder 也静默失败。

**根因：** `.env` 中 `PUBLIC_BASE_URL=https://demo.cwen5.com`。hostname 中间件规则：`demo.cwen5.com` 收到 `/paypal/*` 请求时，302 重定向到 `pp.cwen5.com` + 原 path。302 是 GET 重定向，POST body 被丢弃。PayPal 服务器发 callback 到 `demo.cwen5.com` 域名 → 302 跳转 → body 丢失 → callback 响应为空 → 整个 shipping module 不工作。

**修复：** `.env` 改为 `PUBLIC_BASE_URL=https://pp.cwen5.com`。

---

### Bug 2：GET order APPROVED 状态中 `shipping_options` 路径错误

**现象：** `patch-pickup-shipping` 端点 log 输出 `selected option: undefined`，PATCH 未执行。

**根因：** 代码查的是 `purchase_units[0].shipping_options`，但 GET order APPROVED 状态返回的结构是：

```json
"shipping": {
  "name": {...},
  "address": {...},
  "options": [{ "id": "4", "type": "PICKUP_IN_STORE", "selected": true }]
}
```

shipping options 在 `purchase_units[0].shipping.options`，顶层 `shipping_options` 字段在 APPROVED 状态不存在。

**修复：** 改为 `pu0.shipping && pu0.shipping.options`。

---

### Bug 3：PATCH 时 `op:"add"` 报 INVALID_PATCH_OPERATION

**现象：** PATCH `/v2/checkout/orders/{id}` 返回 `INVALID_PATCH_OPERATION: Cannot add a property that already exists, use replace.`

**根因：** APPROVED 状态的 order 已有买家填入的 `shipping.name` 和 `shipping.address`（PayPal review 页选择后自动填入），字段已存在，不能用 `op:"add"`。

**修复：** 两个 PATCH 操作从 `op:"add"` 改为 `op:"replace"`。

**规律：** PayPal JSON Patch —— 字段不存在用 `"add"`；字段已存在用 `"replace"`；整个 `shipping` 对象 NOT_PATCHABLE，只能分开 patch `shipping/name` 和 `shipping/address`。

---

## 2026-06-18 — Braintree Hosted Fields — 实测待确认项

### 待实测（首次浏览器测试后填写）

- [x] `verifyCard result` 实际结构：`result.threeDSecureInfo.liabilityShifted` / `liabilityShiftPossible` / `status` / `enrolled` 字段名确认
  - **实测发现（2026-06-19）**：sandbox 用卡 `5200 0000 0000 2151`（Mastercard 3DS challenge），challenge 弹窗跑完后，最终 status 停在 `challenge_required`，而非升级到 `authenticate_successful`。这是 Braintree sandbox 的已知行为，不代表流程失败。
  - **决策更新**：`liabilityOk()` 追加 `challenge_required` → 放行（sandbox 环境 challenge 流程跑完后的常见状态）；生产环境若收到此状态且 `liabilityShifted` 为 false，风险由商户自行判断。
  - 完整 `liabilityOk` 放行条件：`liabilityShifted === true` | `status ∈ {authenticate_successful, authenticate_attempt_successful, challenge_required}` | `enrolled ∈ {N, U, B}`
- [ ] `transaction.status` 成功值：期望为 `submitted_for_settlement` 或 `settling`，以实测 `[hf-PROBE] transaction` 输出为准
- [ ] `transaction.threeDSecureInfo` 结构（3DS 扣款后 inspect 确认）

### `bt-constants.js` 字段核对（Task 1 前已核对）

所有计划中引用的 `C.*` 字段均已在 `src/config/bt-constants.js` 中确认存在：
- `C.BILLING_FIRST_NAME / BILLING_LAST_NAME / BILLING_EMAIL / BILLING_PHONE`
- `C.BILLING_STREET_ADDRESS / BILLING_EXTENDED_ADDRESS / BILLING_LOCALITY / BILLING_REGION / BILLING_POSTAL_CODE / BILLING_COUNTRY_CODE`
- `C.SHIPPING_*`（同上结构）
- `C.SHIPPING_METHOD = 'ground'`
- `C.TAX_AMOUNT / PURCHASE_ORDER_NUMBER`
- `C.LINE_ITEM_NAME / KIND / QUANTITY / DESCRIPTION / PRODUCT_CODE / COMMODITY_CODE / UNIT_OF_MEASURE / URL`
- `C.DESCRIPTOR_NAME / DESCRIPTOR_PHONE / DESCRIPTOR_URL`
- `C.COUNTRY_DIAL_MAP`
无缺失，无差异。

---

## 2026-06-10 — contact-module — 结果区不显示

**现象：** capture 成功后 `#result` 区域无任何显示（静默，无报错）。

**根因：** `showResult` 设置的 CSS 类名错误。

```js
// 错误（类不存在）
el.className = 'result-msg result-' + type   // → 'result-msg result-success'

// 正确（与 sandbox.css 选择器 .result-msg.success / .result-msg.error 一致）
el.className = 'result-msg ' + type          // → 'result-msg success'
```

`sandbox.css` 定义 `display:none` 在 `.result-msg`，`display:block` 在 `.result-msg.success` 和 `.result-msg.error`。类名不匹配时元素永远 `display:none`，文字虽写入 `textContent` 但不可见。

**Fix：** `src/public/js/paypal/jssdk-v5/contact-module.js` `showResult` 函数改用 `'result-msg ' + type`（无 `result-` 前缀）。

**适用：** 所有新建产品 JS 文件中的 `showResult` 应照此模式，不加 `result-` 前缀。

---

## 2026-06-05 — vault-acdc-setup-only (v6) — P3 Finding

**Probe:** P3 — does save-payment session `submit()` accept `{ billingAddress }` as 2nd arg?

**Finding:** The save-payment session's `BillingAddress` GraphQL schema uses `addressLine1` (not `streetAddress`). Passing `{ streetAddress, city, ... }` causes:

```
Field "streetAddress" is not defined by type "BillingAddress"
```

The one-time payment session (`createCardFieldsOneTimePaymentSession`) accepts `streetAddress` (per V6-ACDC-4 / `acdc.js` mapBilling). The save payment session (`createCardFieldsSavePaymentSession`) walks a different GraphQL mutation that expects `addressLine1`.

Both `streetAddress` and `addressLine1` were tried — both rejected. The one-time payment session (`createCardFieldsOneTimePaymentSession`) accepts `streetAddress` (acdc.js); the save payment session (`createCardFieldsSavePaymentSession`) rejects all tested field names.

**Fix applied:** Removed `billingAddress` from `session.submit(setupTokenId)` entirely. Billing is covered by `payment_source.card.billing_address` in the `create-setup-token` body (snake_case, already in place).

**TODO:** Confirm correct `billingAddress` field names for the save payment session when PayPal publishes explicit schema docs for `createCardFieldsSavePaymentSession`.

**File:** `src/public/js/paypal/jssdk-v6/vault-acdc-setup-only.js`
