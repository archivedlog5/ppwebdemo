# Handover → Sonnet：实现 `dropin-auto-vs-manual`

- **日期**：2026-08-22
- **交接人**：Opus（本会话只写 markdown，代码需 Sonnet 实现）
- **任务**：实现 Braintree Drop-in「自动提交 vs 手动提交」对比 demo（`braintree/server-sdk/dropin-auto-vs-manual`）
- **状态**：需求 / 设计（fe+be）/ 计划 / SQL **已全部写好**，未写任何代码。你从 Step 1 开始。

---

## 0. 先读这些（按顺序）

1. 需求：`docs/req/braintree/2026-08-22-req-dropin-auto-vs-manual.md`
2. 前端设计（**本 demo 核心复杂度所在，重点读**）：`docs/design/braintree/2026-08-22-design-fe-dropin-auto-vs-manual.md`
3. 后端设计：`docs/design/braintree/2026-08-22-design-be-dropin-auto-vs-manual.md`
4. 实现计划（照它执行）：`docs/plans/braintree/2026-08-22-plan-dropin-auto-vs-manual-v1.md`
5. Braintree 专属规则：`apps/demo-hub/src/routes/braintree/CLAUDE.md`（BT-1~BT-8）
6. 参考文档 Events 章节：`docs/reference/braintree/braintree-web-drop-in-customization-v3.md`（§137–265，尤其 paymentMethodRequestable / paymentMethodIsSelected / paymentOptionSelected + Callback/Promise 自动提交示例）
7. **基线代码（直接复制裁剪）**：
   - `src/routes/braintree/server-sdk/dropin-ui.js`（后端 `buildTransaction` 逐字复制）
   - `src/views/braintree/server-sdk/dropin-ui.ejs`（EJS 基线）
   - `src/public/js/braintree/server-sdk/dropin-ui.js`（前端基线，单实例 → 改双实例）

---

## 1. 一句话理解任务

同一页左右两栏放**两个 live Drop-in**，支付方式完全一样，唯一变量是**提交策略**：

- **左栏 Manual**：Pay 按钮常显，永不自动送——PayPal/Venmo 外部流程完成后**仍要**点 Pay。
- **右栏 Auto**：监听两个事件——`paymentOptionSelected` 控 Pay 按钮**显隐**（卡显示/其余隐藏），`paymentMethodRequestable` 的 `event.paymentMethodIsSelected` 控**是否自动送**（true→自动扣款；false→卡类，亮按钮等手动点）。

后端两栏共用一个 `transaction.sale` 端点，逻辑与 dropin-ui 完全一致 → **直接用工厂 `createBraintreeRoute`**，几乎零新增。难点全在前端。

---

## 2. 决策已定（不要再问用户，除非探针推翻）

| 项 | 决定 |
|---|---|
| 页面形态 | 双 Drop-in 并排（左右两栏），顶部共享控件 |
| 右栏按钮策略 | `paymentOptionSelected` 控显隐（卡显示、其余隐藏） |
| 右栏自动送 | `paymentMethodRequestable` 的 `paymentMethodIsSelected` 为 true 才自动送 |
| 左栏 | 不接自动提交，按钮常显 |
| 控件 | 顶部**共享**一套金额/币种/3DS，作用两栏（不做每栏独立） |
| 支付方式 | **全量 6 种**（card / PayPal / Venmo / PayPal Credit / Apple Pay / Google Pay），与 dropin-ui 一致；**冲突再减**（见探针2） |
| 后端 | 工厂 `createBraintreeRoute`，`buildTransaction` 复制 dropin-ui |
| 风险横幅 | 保留醒目 ⚠️（自动提交少一次确认、易误触发；卡不适用） |

---

## 3. 四处最容易做错的地方（重点）

1. **🔴 自动提交必须防重复扣款**：右栏外部流程完成时 `paymentMethodRequestable` 可能**多次 fire**。`onPayClick` 入口必须用 `submitting[mode]` 防抖标志，否则同一笔重复 `transaction.sale`（真扣款）。这是最高风险点（探针4）。

2. **单实例 → 双实例的参数化**：dropin-ui 是单实例写死。要把它改成：
   - `buildDropInOptions(containerSelector)` —— options 只差 `container`。
   - `instances = { manual:null, auto:null }`；`createOne(mode, container, wireFn)`。
   - `showResult(mode,…)` / `showResponseData(mode,…)` / `onPayClick(mode, instance)` 全部**加 mode 参数**，用 `'result-'+mode` 等 DOM id 定位。
   - manual 按钮初始常显；auto 按钮初始 `display:none`（等 `paymentOptionSelected` 决定）。

3. **`paymentOptionSelected` 取值必须实测定型**：`isCardOption(e)` 里到底是 `e.paymentOption === 'card'` 还是 `'CreditCard'`——**不要凭文档假设**。dropin-ui.js 已埋 `inspect("paymentOptionSelected", event)`，跑一次看 console 定型（探针1）。

4. **控件同步要对两个实例各做一次**：金额变更时，dropin-ui 的 `updateConfiguration`（paypal/paypalCredit amount+lineItems+amountBreakdown、applePay paymentRequest、googlePay transactionInfo）要抽成 `syncAmount(instance)`，对 `instances.manual` 和 `instances.auto` 各调一次。币种切换 reload（BT-2）。3DS toggle 重建两实例。两个 reset 按钮各自只重建本栏。

---

## 4. 实测前必须探针确认（Step 7，未定项）

| 待确认 | 影响 | 兜底方案 |
|---|---|---|
| `paymentOptionSelected` 字段名/取值（探针1） | 右栏 `isCardOption` 判断 | 按实测值改 `isCardOption` |
| **🔴 两套 Apple Pay/Google Pay 同页初始化冲突（探针2）** | 全量方案能否成立 | 冲突则减配为 card+paypal+venmo（右栏或整体），记 debug-log |
| 左栏 PayPal/Venmo 完成后延后点 Pay 能否取回 nonce（探针3） | 手动栏外部流程可用性 | 不行则文档说明限制 |
| 自动提交是否只发一次（探针4） | 防重复扣款 | `submitting[mode]` 防抖（设计已含） |
| 同一 clientToken create 两实例（探针5） | 页面能否起两栏 | 报错则各取一个 token（GET 生成两个） |
| 两实例各自 deviceData 正确随各自 payload（探针6） | 风控数据准确 | 提交时取 `payload.deviceData`，不混用 |

结论一律记入 `apps/demo-hub/docs/debug-log.md`，探针代码保留（项目规则第 14 条 / Inspect-Probe 章节，前缀 `dropin-avm`）。

---

## 5. 验收（跑通即完成）

1. 进 `dropin-auto-vs-manual` → 页面顶部风险横幅 + 共享控件 + 左右两栏各一个 Drop-in。
2. **右栏选卡** → Pay 按钮出现；填卡校验通过后**不自动送**；点 Pay → ✓ 扣款。
3. **右栏选 PayPal**（或 Venmo）→ Pay 按钮隐藏；外部流程完成 → **自动扣款** ✓（且只扣一次）。
4. **左栏选 PayPal** → 外部流程完成后按钮仍亮、**不自动送**；点 Pay → ✓ 扣款。
5. **左栏选卡** → 校验通过 → 点 Pay → ✓ 扣款。
6. 改金额 → 两栏钱包/PayPal 金额同步更新。
7. 切币种（USD↔EUR）→ 页面 reload，两栏都用对的 mid。
8. 开 3DS → 选卡走验证不报错；两实例都重建。
9. 一栏成功后隐藏该栏按钮显 reset，另一栏仍可用（隔离）。
10. 执行 SQL（下方）+ 重启 → 首页出现卡片。

---

## 6. SQL（Step 5，Supabase SQL Editor 执行后重启 demo-hub）

```sql
INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES ('braintree', 'server-sdk', 'dropin-auto-vs-manual', 'Drop-in Auto-submit vs Manual-submit', 'Side-by-side Drop-in: external flows auto-submit vs manual Pay click', true, 6);
```

`sort_order=6`（with-purchase=3、without-purchase=4、return-buyer=5）。**执行前确认现有行不撞号。** `server-sdk` 已在 DESIGN.md 登记颜色，无需新增。

---

## 7. 收尾（Step 8）

- `docs/test-cases.md`：加 auto-vs-manual 用例（左右两栏 × 各支付方式 × 手动/自动行为）。
- `docs/progress.md` / `docs/debug-log.md` / `docs/todos.md`：更新（todos.md 已有本 demo 条目，勾选完成项即可）。
- 回复用户时按项目规则列出所有改动文件。

---

## 8. 项目硬规则提醒

- **不做任何 git 操作**（commit/push 由用户管理）。
- 凭证从 `.env` 读，不 hardcode。
- 每个产品一个路由文件，不跨产品共用。
- EJS/JS 分离：EJS 只注入 `window.DEMO`，逻辑放 `public/js/...`。
- 完成后列出改动文件清单。
