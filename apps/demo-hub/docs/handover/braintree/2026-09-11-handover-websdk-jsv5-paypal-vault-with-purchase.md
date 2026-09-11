# Handover → 下一会话:实现 `websdk-jsv5-paypal-vault-with-purchase`

- **日期**:2026-09-11
- **交接人**:本会话(brainstorm + 5 份文档 + 3 个代码文件已完成;模型无 Opus 限制)
- **任务**:实现 Braintree PayPal JS v5 **Checkout with Vault**(首次购买 + 同时入库)`braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase`
- **状态**:req / design(fe+be)/ plan / handover **已写完**;3 个代码文件 + `app.js` 一行挂载**本会话内一并完成**。**代码未执行、未测试**。
- **测试**:**用户明确不要自动化测试,用户人手测**(验收步骤见 §5)。代码只做 `node --check` 语法解析。

---

## 0. 先读这些(按顺序)

1. 需求:`apps/demo-hub/docs/req/braintree/2026-09-11-req-braintree-websdk-jsv5-paypal-vault-with-purchase.md`
2. 后端设计:`apps/demo-hub/docs/design/braintree/2026-09-11-design-be-braintree-websdk-jsv5-paypal-vault-with-purchase.md`
3. 前端设计:`apps/demo-hub/docs/design/braintree/2026-09-11-design-fe-braintree-websdk-jsv5-paypal-vault-with-purchase.md`
4. 实现计划:`apps/demo-hub/docs/plans/braintree/2026-09-11-plan-braintree-websdk-jsv5-paypal-vault-with-purchase-v1.md`
5. Braintree 专属规则:`apps/demo-hub/src/routes/braintree/CLAUDE.md`(BT-1~BT-8)+ `apps/demo-hub/CLAUDE.md`
6. 官方指南:`docs/reference/braintree/braintree-paypal-checkout-with-vault-flow-v3.md`(主)、`braintree-paypal-client-side-javascript-v3.md`、`braintree-web-PayPalCheckout.md`(createPayment options 表)、`braintree-paypal-vaulted-payments-v3.md`

**基线代码(本 demo 直接从这三个文件派生):**

| 用途 | 文件 |
|------|------|
| **前端主基线**(UI 结构 / 常量块 / `loadPayPalSDK` / `createOrder` / 探针风格 / 金额币种控件) | `src/views/.../websdk-jsv5-paypal-onetime.ejs` + `src/public/js/.../websdk-jsv5-paypal-onetime.js` |
| **后端主基线**(工厂用法 / `buildTransaction` / BT-2 / PayPal 分支) | `src/routes/.../websdk-jsv5-paypal-onetime.js` |
| **Checkout with Vault 服务端先例**(find-first customer + `storeInVaultOnSuccess`) | `src/routes/.../dropin-vault-with-purchase.js` |
| **Customer ID 控件**(HTML + CSS + `getCustomerId()`) | `websdk-jsv5-paypal-vault-without-purchase.ejs` / `.js` |

> ⚠️ 别搬的东西:`hosted-fields-vault-*` 的 3DS toggle / `verifyCard`;`vault-without-purchase` 的 `flow: 'vault'` 与 `createBillingAgreement`;`onetime-direct-load` 的手动 script tag。

---

## 1. 一句话理解任务

= **前端**:onetime 三件套复制后,**加 Customer ID 输入框**(前缀 `demo-cust-` + 后缀默认 `00003`),`createPayment` **加两个参数**(`requestBillingAgreement: true` + `billingAgreementDetails: { description }`),`flow` 保持 `'checkout'`;POST body **加 `customerId`**;**后端**:工厂不变,`buildTransaction` 改 async + **find-first customer** 分流 + `options.storeInVaultOnSuccess: true`。**一次 PayPal 流程同时完成扣款与入库。**

---

## 2. 决策已定(brainstorm 已确认,不要再问用户,除非探针推翻)

| 项 | 决定 |
|---|---|
| product_key / URL | `websdk-jsv5-paypal-vault-with-purchase`(用户指定)/ `/braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase` |
| 集成路径 | **v3 组件**:`paypal-checkout.min.js` 3.144.0 + `flow: 'checkout'` + `requestBillingAgreement: true`(**不是** v6,不是 `flow: 'vault'`) |
| SDK 加载 | `loadPayPalSDK({ currency, intent: 'capture', components: 'buttons,messages', 'buyer-country': 'US', commit: true, 'disable-funding': 'venmo,paylater,card,bancontact,blik,eps,giropay,ideal,mercadopago,mybank,p24,sepa,sofort' })`——**不带 `vault: true`**(R5);**不传 `enable-funding`**(与 disable 对同一资金源互斥) |
| 后端结构 | **复用 `_factory.js`**(同 onetime);POST 端点为 `/api/<key>/transaction` |
| 入库 | find-first:新客户 `params.customer.id = customerId` / 老客户 `params.customerId = customerId` + `options.storeInVaultOnSuccess: true` |
| 金额/币种 | ✅ 保留:USD/EUR + Amount(对齐 onetime);切币种 **reload** |
| Customer ID | 固定前缀 + 后缀默认 `00003`;**变更不 reload**(clientToken 不带 customerId) |
| reset 按钮 | `New Payment`(本 demo 有扣款) |
| BA 描述 | 前端常量块 `BA_DESCRIPTION = "CWEN5 PayPal Vault Demo"`(与 `vault-without-purchase` 同值);写法用**嵌套对象** `billingAgreementDetails: { description }` |
| orderId 前缀 | `DEMO-BT-VAULTPUR-` + `Date.now()` |
| 成功展示 | `✓ <status> · TX: <id> · customer: <customerId> · PayPalAccount` |
| 探针前缀 | `[websdk-jsv5-paypal-vault-with-purchase]` / `-PROBE` |
| 买家联系方式回传 | BT-6:payerEmail/payerPhone/payerCountry;电话**必须剥非数字**(否则 91626) |
| deviceData | **不采集不传**(本 demo 精简,无 dataCollector) |

---

## 3. 最容易做错的地方(重点)

1. **`flow` 保持 `'checkout'`,不要改成 `'vault'`**。这是本 demo 与 `websdk-jsv5-paypal-vault-without-purchase` 的**唯一本质区别**:`flow: 'vault'` 是纯签约不扣款;Checkout with Vault 是 `flow: 'checkout'` + `requestBillingAgreement: true`,**先扣款再入库**。

2. **`loadPayPalSDK` 不要加 `vault: true`**。API reference 明确 `vault: true` 只服务 `flow: 'vault'`。加了可能反而让 SDK 走错路径(R5 待实测;若 `requestBillingAgreement` 无效再回退尝试,结论记 debug-log)。

3. **`requestBillingAgreement` 放 `createPayment`,不放 `loadPayPalSDK`**。且 `billingAgreementDetails` 用**嵌套对象**写法(API reference 形式),不用指南里的顶层 `billingAgreementDescription` 别名——后者是 `vault-without-purchase` 曾经的参数名坑。

4. **`buildTransaction` 必须 `async`**。要 `await getGateway().customer.find(customerId)`;工厂第 62 行是 `await buildTransaction(...)`,天然支持。`customer.find` 在客户不存在时**抛异常**(不是返回 `success:false`),必须 try/catch 视为"不存在"。

5. **customer 归属分流别写错**(debug-log 2026-07-24):无条件用 `customer: { id }` 会报 `"Customer ID has already been taken"`。已有客户必须用顶层 `params.customerId`,新建客户才用 `params.customer.id`。

6. **电话必须剥非数字**(BT-6)。PayPal `payload.details.phone` 是带格式的(`"408-904-7016"`),直接传报 91626。后端用 `String(extra.payerPhone).replace(/\D/g, '')`。

7. **UI 结构**:onetime.ejs + vault-without-purchase.ejs 的 Customer ID 块,CSS 三组都要搬(`.integration-note` / `.customer-id-*` / `.result-msg.info`)。badge 文案 `Braintree · server-sdk · PayPal Vault (With Purchase)`。

8. **常量分工**:后端 `const C = require('../../../config/bt-constants')`;前端在 IIFE 顶部自维护常量块(BT-1 / 规则 8)。`C.PAYPAL_DESC` 是交易 `options.paypal.description`,与前端 `BA_DESCRIPTION`(Billing Agreement 协议描述)**不是同一个东西**,不要混用。

---

## 4. 探针确认项(R1–R5,代码内已埋,用户人手测时打开 console 核对)

> ⚠️ **Checkout with Vault 这条 PayPal 路径在本 repo 中从未被实测过**。`docs/test-cases.md` 中**没有 `dropin-vault-with-purchase` 的测试章节**;其设计文档 §5a 的结论是从官方文档推导的,`implicitlyVaultedPaymentMethodToken` 探针虽已埋但 debug-log 中无实测结论。**本 demo 是 repo 内第一次真正验证 Checkout with Vault 的地方。** 以下 5 项**留白**,不预填结论。

| # | 待确认 | 影响 | 兜底 |
|---|--------|------|------|
| R1 | `transaction.paypal.implicitlyVaultedPaymentMethodToken` 是否出现 | Checkout with Vault 是否生效的**判定字段** | 无值 → 说明隐式 vault 未触发,记 debug-log 并检查 `requestBillingAgreement` 是否被接受 |
| R2 | `requestBillingAgreement` + `billingAgreementDetails` 同传是否被拒 | 弹窗能否打开 | 探针打印完整 opts;若 `createPayment` reject → 试只传 `requestBillingAgreement` 或改用顶层 `billingAgreementDescription`,结论记 debug-log |
| R3 | `storeInVaultOnSuccess` 与隐式 vault 是否产生**重复**条目 | 后台会否出现两个支付方式 | 卡路径已确认不重复;PayPal 路径未知 → Control Panel 人工核对 |
| R4 | 老客户二次支付 → Vault 里追加一条还是复用同一条 | 验收标准措辞 | Control Panel 人工核对 |
| R5 | `loadPayPalSDK` 是否需要额外 `vault: true` | `requestBillingAgreement` 是否生效 | 理论上不需要;若 R1/R2 失败可回退尝试,结论记 debug-log |

其它探针(常规核对):

| 待确认 | 影响 |
|---|---|
| `loadPayPalSDK` 后 `window.paypal.version`(v5 还是 v6) | 按钮渲染 |
| `createPayment` opts 是否被接受(完整回显) | R2 |
| `onApprove` 的 `data` 字段(orderID / payerID) | 前端展示 |
| `tokenizePayload` 结构(nonce / details.email / phone / countryCode) | POST body |
| `transaction` 完整对象(status / paymentInstrumentType / paypal 子对象 / customer.email 是否被买家覆盖) | 结果面板 + BT-6 验证 |

结论一律记入 `apps/demo-hub/docs/debug-log.md`;**探针代码保留**(项目规则 14 / Inspect-Probe 章节)。

---

## 5. 验收(用户人手测,不需要自动化测试)

1. `node --check` 两个新 JS 文件无语法错误;`npm run dev:demo-hub` 启动无报错;GET 页面 200。
2. 页面:Currency(USD/EUR) + Amount + Customer ID(前缀 `demo-cust-` + 后缀 `00003`)三组控件齐全;加载后 PayPal 按钮自动渲染。
3. **完整 Checkout with Vault**:点按钮 → PayPal 弹窗登录沙盒买家 → **弹窗内出现 Billing Agreement 授权文案** → 同意 → 回跳 → ✓ + transactionId + status + customerId;response-data 显示完整 transaction。
4. **R1 核对**:console 看 `paypal.implicitlyVaultedPaymentMethodToken` 是否有值;Control Panel → Vault → Customers → 搜 `demo-cust-00003` → 确认挂着 PayPal 支付方式。
5. **弹窗内取消** → 「PayPal payment cancelled」info 提示(非错误)。
6. **修改金额后再次支付** → `transaction.amount` 与 `lineItems.unitAmount` 为新金额。
7. **USD ↔ EUR 切换** → reload → 按钮重新渲染 → 按对应 merchantAccountId 结算。
8. **老客户二次支付**(不改后缀)→ 不报 `"Customer ID has already been taken"`。
9. **Console 探针**:核对 §4 各待确认项,结论回填 debug-log。
10. SQL 已执行的话重启后首页出现卡片「PayPal Vault (With Purchase)」。

---

## 6. SQL(交用户执行,新会话不碰数据库)

```sql
-- 1) 查当前最大 sort_order
SELECT COALESCE(MAX(sort_order), 0) AS max_sort_order
FROM demohub.products
WHERE provider = 'braintree' AND sdk_version = 'server-sdk';

-- 2) 插入(<max+1> 替换为上一步结果 + 1)
INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES ('braintree', 'server-sdk', 'websdk-jsv5-paypal-vault-with-purchase',
        'PayPal Vault (With Purchase)',
        'PayPal JS v5 checkout that charges the buyer and stores the PayPal account in the Vault in one flow (Checkout with Vault)',
        true, <max+1>);
```

`server-sdk` 已在 `DESIGN.md` 登记颜色,无需新增。**SQL 由用户手动执行。**

---

## 7. 收尾(用户人手测后)

- `docs/test-cases.md`:加用例(完整 Checkout with Vault / 取消 / 金额变更 / 币种切换 / 老客户二次 / 新客户 / 探针字段实测结论),结果由用户填写。
- `docs/debug-log.md`:记录 R1–R5 探针结论 + 任何报错与解决方案。
- `docs/progress.md` / `docs/todos.md`:更新状态。
- 回复用户时按项目规则列出所有改动文件。

---

## 8. 待建/待改文件清单

- `apps/demo-hub/src/routes/braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase.js`(新,工厂)
- `apps/demo-hub/src/views/braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase.ejs`(新)
- `apps/demo-hub/src/public/js/braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase.js`(新)
- `apps/demo-hub/src/app.js`(server-sdk 块加 1 行,紧跟 `websdk-jsv5-paypal-vault-without-purchase` 那行之后)

---

## 9. 项目硬规则提醒

- **不做任何 git 操作**(commit/push 由用户管理)。
- 凭证从 `.env` 读,不 hardcode;本 demo 无需新增 env。
- 每个产品一个路由文件,不跨产品共用。
- EJS/JS 分离:EJS 只注入 `window.DEMO`,逻辑放 `public/js/...`。
- 常量:路由 `const C = require('../../../config/bt-constants')`;前端 JS 顶部常量块自维护一份(BT-1 / 规则 8)。
- CDN 版本:client.min.js + paypal-checkout.min.js 均 **3.144.0**(与 onetime 一致)。
- **不做任何自动测试**;完成后列出改动文件清单(回复规范)。
