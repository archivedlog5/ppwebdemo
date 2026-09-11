# Handover → 下一会话:实现 `websdk-jsv5-paypal-vault-without-purchase`

- **日期**:2026-09-04
- **交接人**:本会话(brainstorm + 文档已完成;模型无 Opus 限制,可直接写代码)
- **任务**:实现 Braintree PayPal JS v5 **Vaulted Payments(纯 Vault,无扣款)** demo(`braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase`)
- **状态**:req / design(fe+be)/ plan / SQL **已全部写好并交付用户**;官方指南已抓取。**代码一行未写,你从 plan Step 1 开始。**
- **测试**:用户明确**不要自动化测试,代码写完即可交,用户人手测**(验收步骤见 §5)

---

## 0. 先读这些(按顺序)

1. 需求:`apps/demo-hub/docs/req/braintree/2026-09-04-req-braintree-websdk-jsv5-paypal-vault-without-purchase.md`
2. 后端设计:`apps/demo-hub/docs/design/braintree/2026-09-04-design-be-braintree-websdk-jsv5-paypal-vault-without-purchase.md`
3. 前端设计:`apps/demo-hub/docs/design/braintree/2026-09-04-design-fe-braintree-websdk-jsv5-paypal-vault-without-purchase.md`
4. 实现计划(照它执行):`apps/demo-hub/docs/plans/braintree/2026-09-04-plan-braintree-websdk-jsv5-paypal-vault-without-purchase-v1.md`
5. Braintree 专属规则:`apps/demo-hub/src/routes/braintree/CLAUDE.md`(BT-1~BT-8)+ `apps/demo-hub/CLAUDE.md`
6. 官方指南(已抓取):`docs/reference/braintree/braintree-paypal-vaulted-payments-v3.md`(含 v3 代码原样示例)

**基线代码(直接参考/裁剪,缺一不可):**

| 用途 | 文件 |
|------|------|
| **前端 UI/命名基线**(onetime 系列:header/badge/sandbox-card/脚本顺序/常量块/探针风格) | `src/views/braintree/server-sdk/websdk-jsv5-paypal-onetime.ejs` + `src/public/js/braintree/server-sdk/websdk-jsv5-paypal-onetime.js` |
| **后端 vault 骨架 + Customer ID 输入框 + fetch /vault**(自定义 Router、find-first、`paymentMethod.create`) | `src/routes/braintree/server-sdk/dropin-vault-without-purchase.js` + `src/views/braintree/server-sdk/dropin-vault-without-purchase.ejs`(`.customer-id-*` 结构与 CSS、无金额布局)+ `src/public/js/braintree/server-sdk/dropin-vault-without-purchase.js`(`getCustomerId()`、POST body 结构) |

> ⚠️ 注意:`hosted-fields-vault-*` 里有 **3DS toggle / Save Card 按钮 / verifyCard**,本 demo(PayPal)一概不需要,别搬。

---

## 1. 一句话理解任务

= **前端**:onetime 三件套复制后**删掉金额/币种控件**(vault flow 无金额)、**加 Customer ID 输入框**(前缀 `demo-cust-` + 后缀默认 `00002`)、按钮回调从 `createOrder` 换成 **`createBillingAgreement`**、只渲染 **PayPal 主按钮**(`fundingSource: FUNDING.PAYPAL`);**后端**:**不用工厂**,手写 Router 照 `dropin-vault-without-purchase.js`:GET 生成 clientToken(纯默认,无 MID)→ `POST /api/<key>/vault` 走 find-first customer + `paymentMethod.create({ options: { makeDefault: true } })` 存 Vault,**不下单不扣款**。

---

## 2. 决策已定(brainstorm 已确认,不要再问用户,除非探针推翻)

| 项 | 决定 |
|---|---|
| product_key / URL | `websdk-jsv5-paypal-vault-without-purchase`(用户指定)/ `/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase` |
| 集成路径 | **v3 组件**:`paypal-checkout.min.js` + `flow: 'vault'`(不是 v6 组件、不是 Checkout-with-Vault) |
| SDK 加载 | `loadPayPalSDK({ vault: true })` 动态加载(client-id 自动注入,**无需新增 env**;不做 direct-load 变体) |
| 范围 | **纯 Vault 存储**:服务端只 `paymentMethod.create`,无 transaction 端点、无 amount/currency 逻辑 |
| 后端结构 | **自定义 Router,不用 `_factory.js`**(工厂 POST 硬编码 `/transaction` + 强制 amount);照 `dropin-vault-without-purchase.js` |
| 入库 | find-first customer → `paymentMethod.create({ customerId, paymentMethodNonce, options: { makeDefault: true } })`;**PayPal 无 verifyCard / 无 3DS / 不传 billingAddress / verificationMerchantAccountId** |
| 金额/币种 | **彻底去掉**:UI 无控件;EJS 无 `defaultAmount`/`currency` 变量;clientToken `generate({})` |
| 按钮回调 | `paypal.Buttons` 用 **`createBillingAgreement`**(非 createOrder);`fundingSource: paypal.FUNDING.PAYPAL`(只渲染 PayPal 主按钮;vault 不支持 Pay Later,Venmo 不参与) |
| BA 描述 | `createPayment({ flow: 'vault', billingAgreementDetails: { description: BA_DESCRIPTION }, enableShippingAddress: true, shippingAddressEditable: false, shippingAddressOverride: {...} })`(写法见易错点 3) |
| shipping 地址 | 常量与 bt-constants 同值,前端常量块自维护一份(规则 8) |
| Customer ID | 输入框固定前缀 + 后缀默认 `00002`;**变更不 reload**(值提交时读取;无币种切换所以本 demo 根本没有 reload) |
| 主按钮/reset 文案 | reset 为 "New Vault"(非 New Payment) |
| 成功展示 | `✓ Vaulted · token: <pm.token> · customer: <customerId>`,response-data 显示完整 `paymentMethod` |
| 探针前缀 | `[websdk-jsv5-paypal-vault-without-purchase]` / `-PROBE` |
| 买家联系方式回传 | BT-6:payerEmail/payerPhone(区号用 `C.COUNTRY_DIAL_MAP[payerCountry]`)仅在**新建 customer** 时覆盖 |
| deviceData | **不采集不传**(官方仅要求"从 Vault 发起非定期交易"时;本 demo 纯存储) |

---

## 3. 六处最容易做错的地方(重点)

1. **别用 `_factory.js`**。工厂 POST handler 硬编码 `transaction.sale` + 金额回落逻辑,本 demo 要的是 `paymentMethod.create`。**照 `dropin-vault-without-purchase.js` 手写 Router**(GET + `POST /api/<key>/vault`)。同家族的 with-purchase/onetime 用工厂——那是扣款 demo,别混淆。

2. **别把 onetime 客户端 JS 的参数照抄**。三处 v5→vault 差异:
   - `loadPayPalSDK({ currency, intent, components, buyer-country, commit, disable-funding, enable-funding })` → **只传 `{ vault: true }`**(vault 无金额语义,currency/intent 一律不带)
   - `createOrder` → **`createBillingAgreement`**
   - `createPayment` 里的 `amount/currency/intent/userAction/lineItems/amountBreakdown` → **全部不要**;vault 弹窗不显示金额,带了反而错

3. **参数名坑(brainstorm 记录,req/design/plan 均标注)**:官方指南示例写 `billingAgreementDescription: '...'`,但 braintree-web **3.144 API reference 是 `billingAgreementDetails: { description: '...' }`**。**先按 API 写法**(嵌套对象),console 探针打印 opts 核对;若报未知参数错误,切回指南写法,结论记 `docs/debug-log.md`。

4. **UI 结构**:从 onetime.ejs 复制时**删除 amount-row**(金额/币种控件 + DEMO.amount/currency + `<%= defaultAmount %>`/`<%= currency %>` 注入);`window.DEMO` 只有 `{ clientToken, urls: { vault: '/braintree/server-sdk/api/websdk-jsv5-paypal-vault-without-purchase/vault' } }`。Customer ID 输入框的 HTML+CSS 从 `dropin-vault-without-purchase.ejs` 的 `.customer-id-*` 类搬运(前缀 `demo-cust-` + input 默认 `00002`)。badge 文案 `Braintree · server-sdk · PayPal Vault (No Purchase)`。

5. **服务端三处细节**:
   - 请求体校验:`nonce` 与 `customerId` **都必填**,缺一 400(`nonce required` / `customerId required`)
   - customer 创建参数照 dropin-vault-without-purchase:默认常量 + BT-6 覆盖;`customer.find` 抛错视为不存在(该 SDK find 不存在时抛异常,不是返回 success:false)
   - PayPal 的 `paymentMethod.create` 不需要 `deviceData` 参数(不采集,省略即可)、不需要 billingAddress、不需要 options.verifyCard——**与 hosted-fields vault(dropin)模板的卡分支不同,PayPalAccount 不进 CARD_BACKED_TYPES**

6. **常量分工**:`PAYPAL_DESC`(bt-constants)是交易 `options.paypal.description` 用,**本 demo 的 paymentMethod.create 用不到**;BA 描述是**前端** `createPayment` 的参数,在前端常量块自声明 `BA_DESCRIPTION`(建议 `"CWEN5 PayPal Vault Demo"`),并记得把后端 cwd 的 `bt-constants.js` 里不需要的字段**不要引用**(见 be 设计 §3)。

---

## 4. 探针确认项(代码内已埋,用户人手测时打开 console 核对)

| 待确认 | 影响 | 兜底方案 |
|---|---|---|
| `loadPayPalSDK({ vault: true })` 后 `window.paypal` 是 v5 还是 v6、`Buttons` 是否支持 `createBillingAgreement` 回调 | 按钮能否渲染 | 若报不支持,回退 `createOrder` + `createPayment({ flow: 'vault' })`(等价路径,plan 风险 2),结论记 debug-log |
| `createPayment` opts 用 `billingAgreementDetails: { description }` 是否被接受 | 参数名坑 | 报错 → 切 `billingAgreementDescription` 写法,记 debug-log |
| `onApprove` 的 `data` 字段(vault flow 下是 billingToken 而非 orderID?) | 前端展示/探针 | inspect 打全对象,按实测记录 |
| `tokenizePayload` 结构(nonce / details.email / details.phone / details.countryCode) | POST body | 探针实测 |
| `paymentMethod.create` 成功后 `paymentMethod` 对象字段(email/imageUrl/paypal 子对象的确切结构) | 结果面板渲染 | `showResponseData(data.paymentMethod)` 全量展示即可,无需猜字段名 |
| 新建 customer 的 email 是否被沙盒买家覆盖(BT-6) | 后端正确性 | 探针打印 `customer` 响应 + Control Panel 核对 |
| PayPal 弹窗内 Billing Agreement 同意页是否正常出现 | 流程核心 | 若沙盒商家 PayPal 账户未启用相关能力,换测试账号并记 debug-log |

结论一律记入 `apps/demo-hub/docs/debug-log.md`;**探针代码保留**(项目规则 14 / Inspect-Probe 章节)。

---

## 5. 验收(用户人手测,不需要自动化测试)

1. `node --check` 三个新 JS 文件无语法错误;`npm run dev:demo-hub` 启动无报错;GET 页面 200。
2. 页面:**无金额/币种控件**;Customer ID 前缀 `demo-cust-` + 后缀 `00002`;加载后**只渲染 PayPal 金色主按钮**。
3. **完整 vault**:点按钮 → PayPal 弹窗登录沙盒买家 → **Billing Agreement 同意页** → 同意 → 回跳 → ✓ Vaulted + token + customer + PayPal email;Control Panel 该 customer 下出现 PayPalAccount,**无任何 transaction**。
4. **弹窗内取消** → 「PayPal vault cancelled」info 提示(非错误)。
5. **同 customer 再 vault 一次** → 追加第二个 PayPal 支付方式,不报 "Customer ID already taken"(find-first 生效)。
6. **换新后缀**(如 00003)→ 自动建新 customer 并挂载。
7. **Console 探针**:核对 §4 各待确认项,结论回填 debug-log。
8. SQL 已执行的话重启后首页出现卡片「PayPal Vault (No Purchase)」(若用户还没执行,见 §6)。

---

## 6. SQL(上一会话已交付,状态未知——开工前先问一句用户是否已执行;未执行给这条)

```sql
-- 先查现有 sort_order 避免撞号
SELECT product_key, display_name, sort_order FROM demohub.products
WHERE provider='braintree' AND sdk_version='server-sdk' ORDER BY sort_order;

INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES ('braintree', 'server-sdk', 'websdk-jsv5-paypal-vault-without-purchase',
        'PayPal Vault (No Purchase)',
        'Vault a PayPal account via Braintree PayPalCheckout + PayPal JS SDK v5 (no transaction)',
        true, 30);
```

`sort_order=30` 只是占位,执行前按 SELECT 结果调整(现有 max + 1)。`server-sdk` 已在 `DESIGN.md` 登记颜色,无需新增。**SQL 由用户手动执行,新会话不碰数据库。**

---

## 7. 收尾(用户人手测通过后,如果仍在本会话)

- `docs/test-cases.md`:加用例(完整 vault / 取消 / 同客户追加 / 新客户 / 探针字段实测结论)。
- `docs/debug-log.md`:记录 §4 探针结论 + 任何报错与解决方案。
- `docs/progress.md` / `docs/todos.md`:更新状态。
- 回复用户时按项目规则列出所有改动文件。

---

## 8. 待建/待改文件清单

- `apps/demo-hub/src/routes/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase.js`(新,自定义 Router)
- `apps/demo-hub/src/views/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase.ejs`(新)
- `apps/demo-hub/src/public/js/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase.js`(新)
- `apps/demo-hub/src/app.js`(server-sdk 块加 1 行,紧跟 `websdk-jsv5-paypal-onetime-direct-load` 那行之后)

---

## 9. 项目硬规则提醒

- **不做任何 git 操作**(commit/push 由用户管理)。
- 凭证从 `.env` 读,不 hardcode;本 demo 无需新增 env。
- 每个产品一个路由文件,不跨产品共用。
- EJS/JS 分离:EJS 只注入 `window.DEMO`,逻辑放 `public/js/...`。
- 常量:路由 `const C = require('../../../config/bt-constants')`;前端 JS 顶部常量块自维护一份(BT-1 / 规则 8)。
- CDN 版本:client.min.js + paypal-checkout.min.js 均 **3.144.0**(与 onetime 一致)。
- 完成后列出改动文件清单(回复规范)。
