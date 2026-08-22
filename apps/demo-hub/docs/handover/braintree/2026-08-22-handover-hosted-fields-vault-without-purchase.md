# Handover → Sonnet：实现 `hosted-fields-vault-without-purchase`

- **日期**：2026-08-22
- **交接人**：Opus（本会话只写 markdown，代码需 Sonnet 实现）
- **任务**：实现 Braintree Hosted Fields Vault **without** Purchase demo（`braintree/server-sdk/hosted-fields-vault-without-purchase`）
- **状态**：需求 / 设计（be+fe）/ 计划 / SQL **已全部写好**，未写任何代码。你从 Step 1 开始。

---

## 0. 先读这些（按顺序）

1. 需求：`docs/req/braintree/2026-08-22-req-hosted-fields-vault-without-purchase.md`
2. 后端设计：`docs/design/braintree/2026-08-22-design-be-hosted-fields-vault-without-purchase.md`
3. 前端设计：`docs/design/braintree/2026-08-22-design-fe-hosted-fields-vault-without-purchase.md`
4. 实现计划（照它执行）：`docs/plans/braintree/2026-08-22-plan-hosted-fields-vault-without-purchase-v1.md`
5. Braintree 专属规则：`apps/demo-hub/src/routes/braintree/CLAUDE.md`（BT-1~BT-8）
6. 基线代码（直接复制裁剪）：
   - **前端主模板**（三件套）：`src/routes/braintree/server-sdk/hosted-fields.js` / `src/views/braintree/server-sdk/hosted-fields.ejs` / `src/public/js/braintree/server-sdk/hosted-fields.js`
   - **后端 vault 段（no-sale）+ Customer ID 输入框 + 卡验证**：`src/routes/braintree/server-sdk/dropin-vault-without-purchase.js`（自定义 Router、find-first、`paymentMethod.create` + `verifyCard`）+ `src/views/braintree/server-sdk/dropin-vault-without-purchase.ejs`（`.customer-id-*` 结构与 CSS、no-amount 布局）+ `src/public/js/braintree/server-sdk/dropin-vault-without-purchase.js`（`getCustomerId()`、`VERIFICATION_AMOUNT`、fetch `/vault`）
   - **Customer ID + 3DS toggle 在 Hosted Fields 上的写法**：`hosted-fields-vault-with-purchase`（刚做完的兄弟 demo，三件套可直接参考控件搬运方式）

---

## 1. 一句话理解任务

= **前端** `hosted-fields` 三件套复制后**删金额 UI**、**加 Customer ID 输入框**、**主按钮 "Pay Now"→"Save Card"**（**无 Save card 复选框**）；**后端**照 `dropin-vault-without-purchase.js` 的自定义 Router，砍掉所有钱包分支，只留信用卡：`POST /vault` 走 find-first + `paymentMethod.create({ options:{ verifyCard:true, ... } })`，**不下单**。3DS toggle 保留，与卡验证正交。

---

## 2. 决策已定（brainstorm 已确认，不要再问用户，除非探针推翻）

| 项 | 决定 |
|---|---|
| 前端基线 | `hosted-fields` 三件套复制 |
| 金额 UI | **删除**（因 without-purchase）；保留 currency 选择器（仅决定 MID） |
| Save card 复选框 | **没有**（存卡是唯一目的，无需开关）——这是与 with-purchase 最大区别 |
| 主按钮文案 | `Pay Now` → **`Save Card`**；reset → `Save Another` |
| Customer ID 输入框 | `demo-cust-` + 后缀，默认 **`00005`**，**始终启用**（无复选框联动置灰） |
| 后端 | **自定义 Router，不用 `_factory.js`**（工厂只做 `transaction.sale`）；照 `dropin-vault-without-purchase.js` |
| 入库方式 | `paymentMethod.create`（**不是** `storeInVaultOnSuccess`——那是 with-purchase 靠 sale 的方式） |
| 卡验证 | `options.verifyCard:true` + `verificationMerchantAccountId`（按币种）+ `makeDefault:true`；**不显式指定 `verificationAmount`**（gateway 自动 $0/$1） |
| 3DS toggle | **保留**，与卡验证正交（3DS nonce 再交给 `paymentMethod.create` 做 verifyCard） |
| 支付方式 | **仅信用卡**（`paymentType` 恒 `'CreditCard'`），无 PayPal / Apple Pay / Venmo / Google Pay 分支 |
| 新客户 | find-first（`customer.find` 不存在 → `customer.create`；存在 → 直接挂卡） |

---

## 3. 五处最容易做错的地方（重点）

1. **别用工厂**：`_factory.js` 的 `createBraintreeRoute` POST handler 硬编码 `transaction.sale`，本 demo 不下单。**照 `dropin-vault-without-purchase.js` 手写 Router**（GET + `POST /vault`）。这跟刚做的 with-purchase（用工厂）**相反**，别搞混。

2. **入库用 `paymentMethod.create`，不是 `storeInVaultOnSuccess`**：with-purchase 靠 `transaction.sale` + `storeInVaultOnSuccess`；本 demo 无 sale，卡验证靠 `paymentMethod.create` 的顶层 `options.verifyCard:true`（**不是** `creditCard.options` 嵌套——那是 `customer.create` 带 nonce 的写法）。customer 与 paymentMethod 分两步建。

3. **verifyCard 失败卡不入库 = 正常行为，要展示出来**：`verifyCard:true` 时验证失败的卡不会进 Vault，`result.success=false` 且 `result.verification` 带原因（`status` / `processorResponseCode` / `gatewayRejectionReason`）。前端失败分支也要 `showResponseData(data)` 把 verification 结构显示出来——这是本 demo 的核心卖点。

4. **find-first，别直接 `customer:{id}`**：默认后缀 `00005` 很可能被前次运行占用。逻辑照抄 `dropin-vault-without-purchase.js`：
   ```js
   let customerExists = false
   try { await getGateway().customer.find(custId); customerExists = true } catch (e) {}
   if (!customerExists) { const cr = await getGateway().customer.create({ id: custId, ... }); if (!cr.success) return 400 }
   // 之后统一 paymentMethod.create({ customerId: custId, paymentMethodNonce: nonce, options:{ verifyCard:true, ... } })
   ```
   **GET 不带 customerId、clientToken 不需要 customerId**（全新录入界面）；find 只在 POST 里做。Customer ID 变更**不 reload**；**只有币种切换才 reload**（BT-2，MID 变）。

5. **3DS 与卡验证正交、都要跑**：3DS toggle 开时前端 `verifyWith3DS(VERIFICATION_AMOUNT)` 产出 3DS nonce，再 `sendVault(nonce)`；后端对该 nonce 仍做 `verifyCard`（$0/$1 + AVS/CVV）。`VERIFICATION_AMOUNT`（`"1.00"`）只喂 3DS，**不展示、不扣款**（现无金额 UI，原来用的 `currentAmount` 要换成这个常量）。

---

## 4. 实测前必须探针确认（Step 7，未定项）

| 待确认 | 影响 | 兜底方案 |
|---|---|---|
| `paymentMethod.create` 成功对象里 `verification` 的确切字段名 | 结果面板渲染 | 用 `inspect('vault', data)` 打全对象，按实测字段名调整 |
| 验证失败卡：`result.verification` vs `result.paymentMethod.verification` 哪个有值 | 失败分支取值 | be 设计已 `result.verification || result.paymentMethod?.verification`，实测确认 |
| 验证失败卡是否 100% 不入库 | 核心卖点 | Control Panel 核对该 customer 下无此卡；若入库了记 debug-log |
| 3DS 卡 challenge 后 nonce 仍能 `verifyCard` + vault | 3DS 是否真正正交 | 若冲突/报错，记 debug-log 说明限制 |

结论一律记入 `apps/demo-hub/docs/debug-log.md`，探针代码保留（项目规则第 14 条 / Inspect-Probe 章节，前缀 `hf`）。

---

## 5. 验收（跑通即完成）

1. `/braintree/server-sdk/hosted-fields-vault-without-purchase` 渲染：三字段就绪，**无金额输入框、无 Save card 复选框**，Customer ID 前缀 `demo-cust-` + 后缀 `00005`，主按钮 "Save Card"。
2. **新后缀**（如 `hfv01`）+ `4111 1111 1111 1111` → ✓，响应含 vault `token`、`verification.status='verified'`、`customer: demo-cust-hfv01`，**Control Panel 无任何 transaction**。
3. **同一后缀再提交** → 不报 "Customer ID has already been taken"（走 find-first 已存分支挂新卡）。
4. **验证失败卡**（sandbox processor-decline / CVV/AVS 失败卡）→ ✗，显示 `verification.status`（processor_declined / gateway_rejected）+ 原因码，Vault 中**无该卡**。
5. **3DS 开 + 3DS 卡**（MC `5200000000002151` / Amex `340000000002534`）→ challenge 完成后 ✓ 入库。
6. **空后缀** 提交 → 后端兜底生成 id，✓。
7. 切 USD → EUR（reload）→ ✓（`verificationMerchantAccountId` 与 clientToken MID 一致）。
8. 执行 SQL（下方）+ 重启 → 首页 Braintree/server-sdk 出现 "Hosted Fields Vault (No Purchase)" 卡片。

---

## 6. SQL（Step 5，Supabase SQL Editor 执行后重启 demo-hub）

```sql
-- 先查现有 sort_order 避免撞号
SELECT product_key, sort_order FROM demohub.products
WHERE provider='braintree' AND sdk_version='server-sdk' ORDER BY sort_order;

INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES ('braintree', 'server-sdk', 'hosted-fields-vault-without-purchase', 'Hosted Fields Vault (No Purchase)', 'Custom card fields (PCI SAQ A) that vault a new customer''s card with card verification — no purchase', true, 8);
```

`sort_order=8`（执行前确认现有行避免撞号；hosted-fields-vault-with-purchase 用的是 7）。`server-sdk` 已在 `DESIGN.md` 登记颜色，无需新增。**SQL 待用户手动执行。**

---

## 7. 收尾（Step 8）

- `docs/test-cases.md`：加用例（新 id / 已存 id / 验证失败 / 3DS / 空后缀 / 币种）。
- `docs/progress.md` / `docs/debug-log.md` / `docs/todos.md`：更新。
- 回复用户时按项目规则列出所有改动文件。

---

## 8. 待建/待改文件清单

- `src/routes/braintree/server-sdk/hosted-fields-vault-without-purchase.js`（新，自定义 Router）
- `src/views/braintree/server-sdk/hosted-fields-vault-without-purchase.ejs`（新）
- `src/public/js/braintree/server-sdk/hosted-fields-vault-without-purchase.js`（新）
- `src/app.js`（加 1 行挂载，紧跟现有 braintree server-sdk 块最后一行之后）

---

## 9. 项目硬规则提醒

- **不做任何 git 操作**（commit/push 由用户管理）。
- 凭证从 `.env` 读，不 hardcode。
- 每个产品一个路由文件，不跨产品共用。
- EJS/JS 分离：EJS 只注入 `window.DEMO`，逻辑放 `public/js/...`。
- 常量：路由文件 `const C = require('../../../config/bt-constants')`；前端 JS 顶部常量块自维护一份（BT-1）。
- 完成后列出改动文件清单。
