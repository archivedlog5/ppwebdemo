# 前端设计：Braintree Drop-in Vault（回头买家 / Return Buyer）

- **日期**：2026-08-21
- **product_key**：`dropin-vault-return-buyer`
- **关联后端设计**：`docs/design/braintree/2026-08-21-design-be-dropin-vault-return-buyer.md`
- **基线**：`dropin-vault-with-purchase`（EJS + JS 直接复制后裁剪）
- **UI 参考**：`dropin-vault-with-purchase`（第 6 条）

---

## 1. 页面目标

回头买家进入 → Drop-in 显示他**已存的支付方式** → 选一个（或新增） → 输入金额 → Pay → 真实扣款。整体沙盒极简风，与 with-purchase 一致。

---

## 2. 与 with-purchase 的 UI 差异

| 元素 | with-purchase | return-buyer（本 demo） |
|---|---|---|
| 副标题 | "vault a new customer's payment method while completing a purchase" | "returning customer pays again using a **saved** payment method" |
| Customer ID label | "Customer ID (new customer)" | "Customer ID (**existing** customer)" |
| Customer ID 变更 | 仅影响 POST，不 reload | **变更即 reload**（token 需带新 customerId 重生成） |
| 提示条 | 无 | `savedMethodsAvailable=false` 时显示空状态提示条 |
| 3DS toggle | 有 | **移除**（v1 延后） |
| Vault Manager | 无 | **不加**（v1 延后） |
| 已存/新增标识 | 无 | 结果区显示 `used saved method` / `new method (now saved)`（据 `payload.vaulted`） |
| 废弃横幅 | 有 | **保留**（一致性，已确认） |

---

## 3. 页面结构（EJS：`dropin-vault-return-buyer.ejs`）

复制 with-purchase EJS，改动：

1. `sandbox-header`：badge 文案 `Braintree · server-sdk · Drop-in Vault (Return Buyer)`；副标题改「returning customer…」。
2. **废弃横幅**：保留原样（链接 Hosted Fields / PayPal 组件 demo）。
3. `amount-row`：保留币种选择器 + 金额输入（下单需要金额）。
4. Customer ID 组：label 改 "Customer ID (existing customer)"，保留 `demo-cust-` 前缀 + 可编辑后缀（默认 `00001`）。
5. **空状态提示条**（新增，仅 `savedMethodsAvailable=false` 时渲染）：
   > ℹ️ No saved payment methods for `demo-cust-00001`. Add one below (it'll be saved for next time), or vault via the with-purchase demo first.
   （用 EJS `<% if (!savedMethodsAvailable) { %>` 条件渲染）
6. **移除** 3DS toggle 整块（`.threeds-row` + 相关样式）。
7. `#dropin-container` + `#pay-btn`（"Pay Now"）+ `#reset-btn`（"New Payment"）+ `#result` + `#response-data` 保留。
8. 测试卡提示保留（仅无 3DS 卡：`4111 1111 1111 1111`）。
9. `window.DEMO` 注入：
   ```js
   window.DEMO = {
     clientToken: '<%- clientToken %>',
     amount: '<%= defaultAmount %>',
     currency: '<%= currency %>',
     customerId: '<%= customerId %>',
     savedMethodsAvailable: <%= savedMethodsAvailable %>,
     urls: { transaction: '/braintree/server-sdk/api/dropin-vault-return-buyer/transaction' },
   }
   ```
10. 脚本引用：`dropin.min.js` + `/js/braintree/server-sdk/dropin-vault-return-buyer.js`。

---

## 4. 前端交互流程（`public/js/braintree/server-sdk/dropin-vault-return-buyer.js`）

复制 with-purchase JS，改动：

1. **常量块**：沿用 with-purchase 全部常量（MERCHANT_NAME / BILLING_* / SHIPPING_* / PAYPAL_* / AP_* / GP_*）。
2. **移除 3DS**：删除 `threeds-toggle` 读取、`requestOpts.threeDSecure` 组装、`opts.threeDSecure` 分支。`requestPaymentMethod` 直接空 opts 调用。
3. `buildDropInOptions`：
   - 保留 5 种支付方式配置（card / paypal / paypalCredit / venmo / applePay / googlePay），paymentOptionPriority 不变。
   - **`card.vaultCard`**：v1 无 3DS，**恢复默认**（不设 `false`），允许客户端自动 vault 新卡；服务端 `storeInVaultOnSuccess` 兜底。→ **探针确认是否重复入库**（见 be §4），如重复则改回 `vaultCard:false`。
4. **Customer ID 变更 → reload**（关键差异）：
   ```js
   document.getElementById('demo-customer-id-suffix').addEventListener('change', function () {
     var id = CUSTOMER_ID_PREFIX + this.value.trim()
     window.location.href = '?currency=' + currentCurrency + '&amount=' + currentAmount + '&customerId=' + encodeURIComponent(id)
   })
   ```
   币种变更 reload 时也带上 `customerId`（保持已选客户）。
5. **金额变更**：沿用 with-purchase 的 `updateConfiguration` 同步（无需重建 Drop-in）。
6. `wireDropIn`：沿用 `isPaymentMethodRequestable` + `paymentMethodRequestable` / `noPaymentMethodRequestable` 事件启用/禁用 Pay 按钮。
   - **要点**：token 带 customerId 且有已存方式时，`isPaymentMethodRequestable()` 初始即 `true`（默认选中一个已存方式），Pay 按钮应初始可点。
7. `onPayClick`：
   - 提取 `payload.vaulted`（探针确认字段名）用于结果文案。
   - 提取 PayPal（BT-6）/ Apple Pay（BT-5）联系方式，同 with-purchase。
   - fetch `DEMO.urls.transaction`，body：`{ nonce, deviceData, paymentType, amount, currency, customerId, payerEmail, payerPhone, payerCountry, apBillingContact }`（无 3DS 字段）。
   - 成功：`showResult('✓ ' + status + ' · TX: ' + id + ' · ' + (vaulted ? 'used saved method' : 'new method (now saved)') + ' · ' + type, 'success')` + `showResponseData(transaction)`；切换到 New Payment 按钮。
   - 失败：`showResult('✗ ' + error)` + `clearSelectedPaymentMethod()`（customization 文档推荐）+ 重新启用 Pay。
8. **探针**：`inspect()` 前缀 `dropin-vault-return`；埋点 JS 加载、instance 创建、`requestPaymentMethod` payload（含 vaulted）、transaction 响应。

---

## 5. 完成标准（DoD，前端）

- 已存客户进入 → Drop-in 顶部显示已 vault 卡/PayPal，Pay 按钮初始可点。
- 选已存方式 → Pay → ✓ 扣款成功、文案标「used saved method」。
- 新增方式 → Pay → ✓ 扣款成功、文案标「new method (now saved)」，下次回访出现在已存列表。
- 空状态（客户不存在）→ 显示提示条 + 全新录入，不报错。
- Customer ID / 币种变更 → 正确 reload。
