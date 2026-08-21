# Handover → Sonnet：实现 `dropin-vault-return-buyer`

- **日期**：2026-08-21
- **交接人**：Opus（本会话只写 markdown，代码需 Sonnet 实现）
- **任务**：实现 Braintree Drop-in Vault 回头买家 demo（`braintree/server-sdk/dropin-vault-return-buyer`）
- **状态**：需求 / 设计（be+fe）/ 计划 / SQL **已全部写好**，未写任何代码。你从 Step 1 开始。

---

## 0. 先读这些（按顺序）

1. 需求：`docs/req/braintree/2026-08-21-req-dropin-vault-return-buyer.md`
2. 后端设计：`docs/design/braintree/2026-08-21-design-be-dropin-vault-return-buyer.md`
3. 前端设计：`docs/design/braintree/2026-08-21-design-fe-dropin-vault-return-buyer.md`
4. 实现计划（照它执行）：`docs/plans/braintree/2026-08-21-plan-dropin-vault-return-buyer-v1.md`
5. Braintree 专属规则：`apps/demo-hub/src/routes/braintree/CLAUDE.md`（BT-1~BT-8）
6. 基线代码（直接复制裁剪）：
   - `src/routes/braintree/server-sdk/dropin-vault-with-purchase.js`
   - `src/views/braintree/server-sdk/dropin-vault-with-purchase.ejs`
   - `src/public/js/braintree/server-sdk/dropin-vault-with-purchase.js`
   - `src/routes/braintree/server-sdk/dropin-vault-without-purchase.js`（自定义路由 GET+POST 的结构范本）

---

## 1. 一句话理解任务

回头买家 = **client token 带 `customerId`** → Drop-in 显示已存支付方式 → 选中/新增 → 真实 `transaction.sale`。
唯一新逻辑是 **GET 的 find-first + 降级**（避免 customerId 不存在时整页 500）。POST 的 `transaction.sale` 与 with-purchase 几乎一样。

---

## 2. 决策已定（不要再问用户，除非探针推翻）

| 项 | 决定 |
|---|---|
| 核心动作 | `transaction.sale`（真实扣款） |
| 客户来源 | 可编辑 Customer ID（默认 `demo-cust-00001`）+ find-first 降级 |
| 新增方式 | `storeInVaultOnSuccess: true`（下次回访可复用） |
| 支付方式 | 全 5 种（card / PayPal / Venmo / Apple Pay / Google Pay） |
| 3DS | **不做**（v1 延后） |
| Vault Manager | **不做**（v1 延后） |
| 废弃横幅 | 保留 |
| 空状态提示条 | `savedMethodsAvailable=false` 时显示 |

---

## 3. 三处最容易做错的地方（重点）

1. **Customer ID / 币种变更必须 reload 页面**（不是只在 POST 用）。
   token 需带新 customerId / mid 重生成。reload URL 要同时带 `currency`、`amount`、`customerId`。
   —— 这是与 with-purchase 的**最大差异**，with-purchase 里 Customer ID 只在 POST 起作用。

2. **GET 必须 find-first 再 generate token**：
   ```js
   let savedMethodsAvailable = false
   try { await getGateway().customer.find(customerId); savedMethodsAvailable = true } catch (e) {}
   const tokenOpts = mid ? { merchantAccountId: mid } : {}
   if (savedMethodsAvailable) tokenOpts.customerId = customerId
   const { clientToken } = await getGateway().clientToken.generate(tokenOpts)
   ```
   直接 `generate({ customerId })` 而 customerId 不存在 → 抛错 → 页面 500。

3. **不要用 `_factory.js`**：工厂的 `clientTokenOptions` 是同步的，做不了 async find-first + 降级。写自定义路由（GET+POST 都手写在一个文件），参照 `dropin-vault-without-purchase.js` 的结构。

---

## 4. 实测前必须探针确认（Step 7，未定项）

| 待确认 | 影响 | 兜底方案 |
|---|---|---|
| `payload.vaulted` 字段是否存在 | 结果区「used saved method / new method」文案 | 无此字段则去掉文案区分，或用别的信号 |
| 客户端自动 vault + 服务端 `storeInVaultOnSuccess` 是否**重复入库** | 同一卡出现两次 | 重复则设 `card.vaultCard:false`（服务端单一 vault） |
| Apple Pay / Venmo 已存方式能否在 Drop-in 回显复用 | 可能仅卡 / PayPal 支持回显 | 记 debug-log，说明限制 |

结论一律记入 `apps/demo-hub/docs/debug-log.md`，探针代码保留（项目规则第 14 条 / Inspect-Probe 章节）。

---

## 5. 验收（跑通即完成）

1. 先用 `dropin-vault-with-purchase` 给 `demo-cust-00001` vault 一张卡（`4111 1111 1111 1111`）。
2. 进 `dropin-vault-return-buyer` → Drop-in 顶部显示该卡，Pay 按钮初始可点。
3. 选已存卡 → Pay → ✓ 扣款成功，文案「used saved method」。
4. 改 Customer ID 后缀为一个新值（如 `99999`）→ 页面 reload → 显示空状态提示条 + 全新录入。
5. 新增一张卡 → Pay → ✓ 扣款成功，文案「new method (now saved)」。
6. 用 `demo-cust-99999` reload → 新卡出现在已存列表（**自举闭环**）。
7. PayPal / Venmo / Apple Pay / Google Pay 各跑一遍。
8. 执行 SQL（下方）+ 重启 → 首页出现卡片。

---

## 6. SQL（Step 5，Supabase SQL Editor 执行后重启 demo-hub）

```sql
INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES ('braintree', 'server-sdk', 'dropin-vault-return-buyer', 'Drop-in Vault (Return Buyer)', 'Returning customer pays again using a saved payment method (client token with customerId)', true, 5);
```

`sort_order=5`（with-purchase=3、without-purchase=4）。`server-sdk` 已在 DESIGN.md 登记颜色，无需新增。

---

## 7. 收尾（Step 8）

- `docs/test-cases.md`：加 return-buyer 用例（已存/新增/空状态/自举/各支付方式）。
- `docs/progress.md` / `docs/debug-log.md` / `docs/todos.md`：更新。
- 回复用户时按项目规则列出所有改动文件。

---

## 8. 项目硬规则提醒

- **不做任何 git 操作**（commit/push 由用户管理）。
- 凭证从 `.env` 读，不 hardcode。
- 每个产品一个路由文件，不跨产品共用。
- EJS/JS 分离：EJS 只注入 `window.DEMO`，逻辑放 `public/js/...`。
- 完成后列出改动文件清单。
