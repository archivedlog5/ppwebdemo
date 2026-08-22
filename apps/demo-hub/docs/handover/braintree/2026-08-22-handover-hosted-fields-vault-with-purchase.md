# Handover → Sonnet：实现 `hosted-fields-vault-with-purchase`

- **日期**：2026-08-22
- **交接人**：Opus（本会话只写 markdown，代码需 Sonnet 实现）
- **任务**：实现 Braintree Hosted Fields Vault with Purchase demo（`braintree/server-sdk/hosted-fields-vault-with-purchase`）
- **状态**：需求 / 设计（be+fe）/ 计划 / SQL **已全部写好**，未写任何代码。你从 Step 1 开始。

---

## 0. 先读这些（按顺序）

1. 需求：`docs/req/braintree/2026-08-22-req-hosted-fields-vault-with-purchase.md`
2. 后端设计：`docs/design/braintree/2026-08-22-design-be-hosted-fields-vault-with-purchase.md`
3. 前端设计：`docs/design/braintree/2026-08-22-design-fe-hosted-fields-vault-with-purchase.md`
4. 实现计划（照它执行）：`docs/plans/braintree/2026-08-22-plan-hosted-fields-vault-with-purchase-v1.md`
5. Braintree 专属规则：`apps/demo-hub/src/routes/braintree/CLAUDE.md`（BT-1~BT-8）
6. 基线代码（直接复制裁剪）：
   - **前端主模板**（三件套）：`src/routes/braintree/server-sdk/hosted-fields.js` / `src/views/braintree/server-sdk/hosted-fields.ejs` / `src/public/js/braintree/server-sdk/hosted-fields.js`
   - **后端 vault 段 + Customer ID 输入框**：`src/routes/braintree/server-sdk/dropin-vault-with-purchase.js`（`customerExists` 先查后分流）+ `src/views/braintree/server-sdk/dropin-vault-with-purchase.ejs`（`.customer-id-*` 结构与 CSS）+ `src/public/js/braintree/server-sdk/dropin-vault-with-purchase.js`（`getCustomerId()`）
   - **Save card 复选框文案**：`src/views/paypal/jssdk-v6/vault-acdc-with-purchase.ejs`（`#save-card` 默认勾选）

---

## 1. 一句话理解任务

= `hosted-fields` demo **原样复制**，只加两个控件（Save card 复选框 + Customer ID 输入框），并把它们的值随支付 POST 给后端；后端 `buildTransaction` 按 `saveCard` 分流：勾选就走 vault（`storeInVaultOnSuccess` + Customer 先查后分流），不勾选就是现有 hosted-fields 的普通扣款。仅信用卡，无钱包/PayPal 分支。**用 `_factory.js` 工厂**（与 hosted-fields 一样）。

---

## 2. 决策已定（brainstorm 已确认，不要再问用户，除非探针推翻）

| 项 | 决定 |
|---|---|
| 前端基线 | `hosted-fields` 三件套逐字复制 |
| 新增控件 | ①Save card 复选框（**默认勾选**）②Customer ID 输入框（`demo-cust-` + 后缀，默认 `00001`） |
| Save card **未勾选** | 普通扣款：**不加** `storeInVaultOnSuccess`、**不传** `customer.id` / `customerId`；前端把 Customer ID 输入框**置灰禁用**（brainstorm Q1） |
| Save card **勾选** | `options.storeInVaultOnSuccess:true` + 先查后分流建档/挂卡（brainstorm Q1） |
| 3DS toggle | **保留**（与 vault 正交，brainstorm Q2） |
| 支付方式 | **仅信用卡**（Hosted Fields），无 PayPal / Apple Pay / Venmo / Google Pay 分支 |
| 工厂 | 用 `_factory.js` 的 `createBraintreeRoute`（`buildTransaction` 支持 async，工厂已 `await`） |
| 废弃横幅 | **不加**（hosted-fields 本身没有；这是组件类 demo，不是 Drop-in） |

---

## 3. 四处最容易做错的地方（重点）

1. **`buildTransaction` 必须改成 `async`**：因为勾选分支要 `await getGateway().customer.find(customerId)`。工厂 `_factory.js` 第 59 行已 `await buildTransaction(...)`，改 async 安全。

2. **先查后分流，别直接 `customer:{id}`**：默认后缀 `00001` 很可能已被前次运行占用。撞已存在 ID 用 `customer:{id}` 会报 `Customer ID has already been taken`。逻辑（照抄 dropin-vault-with-purchase.js 第 32–111 行的模式）：
   ```js
   var customerExists = false
   try { await getGateway().customer.find(customerId); customerExists = true } catch (e) {}
   if (customerExists) params.customerId = customerId          // 挂到已有客户
   else params.customer = { id: customerId, firstName, ... }   // 新建客户
   ```
   这不是回头买家 demo——**GET 不带 customerId、clientToken 不需要 customerId**，find 只在 POST 勾选分支里做。Customer ID / Save card 变更**不需要 reload**（不影响 clientToken）。**只有币种切换才 reload**（BT-2，MID 变）。

3. **BT-3 的 `vaultCard:false` 不适用**：那是 Drop-in 专属。Hosted Fields 的 vault 完全靠服务端 `storeInVaultOnSuccess`，前端 `hostedFields.create` 没有 `vaultCard` 概念，别去加。

4. **未勾选时 Customer ID 输入框置灰但仍可提交**：`syncCustomerIdEnabled()` 只 disable 输入框、降透明度，不阻止 Pay。未勾选时 `sendSale` body 的 `customerId` 传 `undefined`、`saveCard:false`。

---

## 4. 实测前必须探针确认（Step 7，未定项）

| 待确认 | 影响 | 兜底方案 |
|---|---|---|
| 勾选 + 3DS 卡：challenge 后 nonce 仍能 vault？ | 3DS 与 vault 是否真正正交 | 若 3DS nonce 无法 vault，记 debug-log，说明限制 |
| `transaction.creditCard.token` 是否为「已 vault」判据 | 结果确认 / console 探针 | 若字段不同，改用 `transaction.customer.paymentMethods` 或后台核对 |
| 未勾选仍传 `customer`（无 id）是否被 sandbox 正常接受 | be §4 未勾选分支 | 异常则退化为完全不传 `customer` |

结论一律记入 `apps/demo-hub/docs/debug-log.md`，探针代码保留（项目规则第 14 条 / Inspect-Probe 章节，前缀 `hf`）。

---

## 5. 验收（跑通即完成）

1. `/braintree/server-sdk/hosted-fields-vault-with-purchase` 渲染：三字段就绪，Save card 默认勾选，Customer ID 前缀 `demo-cust-` + 后缀 `00001`。
2. **勾选 + 新后缀**（如 `abc01`）→ `4111 1111 1111 1111` 支付 → ✓，响应 `transaction.customer.id = demo-cust-abc01`，`transaction.creditCard.token` 存在。
3. **勾选 + 同一后缀再支付一次** → 不报 "Customer ID has already been taken"（走 `customerId` 分支）。
4. **取消勾选** → Customer ID 输入框置灰 → 支付 → ✓，响应无 `customer.id`、无 vault token。
5. **3DS 开 + 3DS 卡**（MC `5200000000002151` / Amex `340000000002534`）→ challenge 完成后 ✓；勾选时确认仍存卡。
6. **空后缀** 勾选提交 → 后端 `fallbackCustomerId()` 兜底，✓。
7. 切 USD → EUR（reload）→ ✓（MID 一致）。
8. 执行 SQL（下方）+ 重启 → 首页 Braintree/server-sdk 出现 "Hosted Fields Vault (With Purchase)" 卡片。

---

## 6. SQL（Step 5，Supabase SQL Editor 执行后重启 demo-hub）

```sql
INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES ('braintree', 'server-sdk', 'hosted-fields-vault-with-purchase', 'Hosted Fields Vault (With Purchase)', 'Custom card fields (PCI SAQ A) that vault a new customer''s card while charging — server-side storeInVaultOnSuccess', true, 7);
```

`sort_order=7`（1..6 已被占用；执行前确认现有行避免撞号）。`server-sdk` 已在 `DESIGN.md` 登记颜色，无需新增。**SQL 待用户手动执行。**

---

## 7. 收尾（Step 8）

- `docs/test-cases.md`：加用例（勾选新 / 勾选已存 / 未勾选 / 3DS / 空后缀 / 币种）。
- `docs/progress.md` / `docs/debug-log.md` / `docs/todos.md`：更新。
- 回复用户时按项目规则列出所有改动文件。

---

## 8. 待建文件清单

- `src/routes/braintree/server-sdk/hosted-fields-vault-with-purchase.js`（新）
- `src/views/braintree/server-sdk/hosted-fields-vault-with-purchase.ejs`（新）
- `src/public/js/braintree/server-sdk/hosted-fields-vault-with-purchase.js`（新）
- `src/app.js`（加 1 行挂载，紧跟现 106 行之后）

---

## 9. 项目硬规则提醒

- **不做任何 git 操作**（commit/push 由用户管理）。
- 凭证从 `.env` 读，不 hardcode。
- 每个产品一个路由文件，不跨产品共用。
- EJS/JS 分离：EJS 只注入 `window.DEMO`，逻辑放 `public/js/...`。
- 常量：路由文件 `const C = require('../../../config/bt-constants')`；前端 JS 顶部常量块自维护一份（BT-1）。
- 完成后列出改动文件清单。
