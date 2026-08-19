# Plan — Braintree Drop-in 废弃应对（方向 1）v1

> 日期：2026-08-19
> 触发：Braintree 官方通知 Drop-in SDK 将于 2026-09-01 废弃、2027-09-01 不再支持，建议迁移到 Braintree JavaScript SDK v3（`braintree-web`）。
> 参考：https://developer.paypal.com/braintree/docs/guides/client-sdk/setup/javascript/v3/

## 背景与判断

废弃的是 **Drop-in SDK**（`braintree-web-drop-in`，预制 UI，`dropin.min.js`），
**不是** Braintree JavaScript SDK v3（`braintree-web` 底层组件）。

本仓库现状：

| Demo | SDK | 状态 |
|---|---|---|
| `dropin-ui` | `dropin.min.js` 1.46.1 | ⚠️ 受影响（被废弃的 Drop-in SDK） |
| `dropin-vault-with-purchase` | `dropin.min.js` 1.46.1 | ⚠️ 受影响 |
| `hosted-fields` | `braintree-web` 3.143.0 | ✅ 已是目标 SDK，本次不改 |

时间线（今天 2026-08-19）：
- 2026-09-01 废弃：无新功能/修复，**仍可收款**
- 2027-09-01 不支持：收款可能随时停用（真正死线）

## ⚠️ 本轮落地范围（plan-eng-review 后收窄，2026-08-19）

经 `/plan-eng-review` Step 0 scope challenge，用户选择「**提示 + PayPal 先行**」：

- **本轮做**：Part A 废弃横幅（两页）+ Part B1 `braintree-paypal` 组件 demo + Part C 挂载/配置/文档（仅 PayPal 一行）+ Part D 合规微调。
- **本轮不做（各自独立 follow-up）**：B2 Venmo、B3 Apple Pay、B4 Google Pay、B5 Vault 故事。
  - 理由：Apple Pay / Google Pay 依赖真实设备与域名环境，实测成本高；Venmo 需实测按钮/新标签行为。三者拆成独立 issue 逐个做，避免一次性 ~14 文件的大改。

Part B 下 B2/B3/B4/B5 的清单保留在本文件供后续 follow-up 直接取用，**不在本轮执行**。

---

## 方向决定（用户已选）

**方向 1：保留 Drop-in demo + 加废弃横幅；另起独立的 braintree-web v3 组件 demo。**

理由：demo-hub 定位是「每个产品独立展示如何集成」。Drop-in 的卖点就是「预制 UI、快速上手」，
全量手搓迁移会失去该 demo 的展示意义。方向 1 既保留 Drop-in 的历史展示，又新增
「新 SDK 该怎么集成」的组件级 demo，符合 demo-hub 定位，且成本可控。

## 成功标准（Definition of Done）

1. 两个 Drop-in demo 页面顶部出现醒目的废弃横幅（含死线日期 + 迁移链接 + 指向新组件 demo）。
2. 新增 4 个 braintree-web v3 组件 demo（PayPal / Venmo / Apple Pay / Google Pay），
   每个都能在 sandbox 跑通「拿 nonce → 后端 `transaction.sale` → COMPLETED」全流程。
3. 首页自动出现新卡片（Supabase 配置读取），分组正确。
4. Drop-in demo 收款功能不受横幅影响，仍可用。

---

## Part A — Drop-in 废弃横幅（小改动）

**目标**：不破坏现有功能，仅在页面顶部加一条 dismissible/静态废弃提示。

- [x] `views/braintree/server-sdk/dropin-ui.ejs`：在 `.sandbox-header` 下加废弃横幅
- [x] `views/braintree/server-sdk/dropin-vault-with-purchase.ejs`：同上
- [x] 横幅文案（中英均可，跟随现有 demo 语言=英文）：
  - `⚠️ The Braintree Drop-in SDK is deprecated (Sep 1, 2026). Payments work until Sep 1, 2027.`
  - `Migrate to the Braintree JavaScript SDK v3.`（链接官方 setup 页）
  - `See the component demos: Hosted Fields · PayPal`（站内链接；Venmo/Apple Pay/Google Pay 上线后可补）
- [x] 横幅样式：新增 `.deprecation-banner`（琥珀/橙色系），放 EJS 内联 `<style>`，与现有页做法一致

**判定**：两页顶部可见横幅，链接可点，收款流程回归通过。**待人工在 sandbox 验证收款流程未受影响。**

---

## Part B — 新增 braintree-web v3 组件 demo

所有新 demo 沿用现有约定：
- sdk_version = `server-sdk`（与 Hosted Fields 一致；服务端生成 clientToken + 做 transaction.sale）
- 路由用 `createBraintreeRoute`（`_factory.js`），每个 demo 提供 `buildTransaction`
- EJS 只注入 `window.DEMO`，SDK 逻辑放 `public/js/braintree/server-sdk/<key>.js`
- 埋 `inspect()` 探针（项目强制规范）
- clientToken + transaction.sale 的 `merchantAccountId` 按币种保持一致（规则 BT-2）

卡片能力已由 `hosted-fields` 覆盖，本 Part 不重复做卡片。

### B1. `braintree-paypal`（PayPal + PayPal Credit）✅ 本轮做

- [ ] `routes/braintree/server-sdk/braintree-paypal.js`（buildTransaction：`PayPalAccount` 分支，含 payerEmail/Phone/Country 覆盖，规则 BT-6）
- [ ] `views/braintree/server-sdk/braintree-paypal.ejs`（引入 `client` + `paypal-checkout` + `data-collector`；**PayPal JS SDK 不硬编 `<script>`，改由 JS 调 `paypalCheckoutInstance.loadPayPalSDK({ currency, ... })` 动态加载**，见 D2）
- [ ] `public/js/braintree/server-sdk/braintree-paypal.js`（`braintree.paypalCheckout.create` → `loadPayPalSDK()` → `paypal.Buttons`；`flow:'checkout'`、lineItems、shippingAddressOverride 从 Drop-in 版迁移；`inspect/showResult/showResponseData` 等 UI 辅助函数**本文件自拷一份**，遵 BT-1，不抽共享文件，见 D3）
- [ ] SDK 脚本：`client.min.js` + `paypal-checkout.min.js` + `data-collector.min.js`（braintree-web 3.143.0）；PayPal JS SDK 由 `loadPayPalSDK()` 注入，不在 EJS 硬编

### B2. `braintree-venmo` ⏸️ 后续 follow-up（本轮不做）

- [ ] `routes/braintree/server-sdk/braintree-venmo.js`（buildTransaction：`VenmoAccount`，`descriptor` 只传 `name` ≤22 字符，规则 BT-7）
- [ ] `views/braintree/server-sdk/braintree-venmo.ejs`
- [ ] `public/js/braintree/server-sdk/braintree-venmo.js`（`braintree.venmo.create` + 自建按钮；`allowNewBrowserTab` 按实测定）
- [ ] SDK 脚本：`client.min.js` + `venmo.min.js` + `data-collector.min.js`

### B3. `braintree-apple-pay` ⏸️ 后续 follow-up（本轮不做）

- [ ] `routes/braintree/server-sdk/braintree-apple-pay.js`（buildTransaction：`ApplePayCard`，`apBillingContact` 映射，规则 BT-5）
- [ ] `views/braintree/server-sdk/braintree-apple-pay.ejs`
- [ ] `public/js/braintree/server-sdk/braintree-apple-pay.js`（`braintree.applePay.create` + 自建 `ApplePaySession`；
      **注意**：`applePaySessionVersion` 不再是 Drop-in 参数，改由 `new ApplePaySession(version, request)` 控制 version≥4，
      `requiredBillingContactFields` 放 request；规则 BT-4 需按组件版重写）
- [ ] SDK 脚本：`client.min.js` + `apple-pay.min.js` + `data-collector.min.js`
- [ ] 域名：Apple Pay 需 `bt.cwen5.com`（现有子域名隔离已支持）

### B4. `braintree-google-pay` ⏸️ 后续 follow-up（本轮不做）

- [ ] `routes/braintree/server-sdk/braintree-google-pay.js`（buildTransaction：`AndroidPayCard`，无专属逻辑，规则 BT-7）
- [ ] `views/braintree/server-sdk/braintree-google-pay.ejs`
- [ ] `public/js/braintree/server-sdk/braintree-google-pay.js`（`braintree.googlePayment.create` + Google `paymentsClient` 按钮 + `isReadyToPay`）
- [ ] SDK 脚本：`client.min.js` + `google-payment.min.js` + `data-collector.min.js` + Google Pay JS

### B5.（可选，后置）Vault 故事

Drop-in vault-with-purchase 的等价 braintree-web 版可后续单开：
`paypalCheckout` `flow:'vault'` 或卡片 vault + 后端 `customerId` + `options.storeInVaultOnSuccess:true`。
本轮先不做，横幅里指向 hosted-fields / paypal 组件 demo 即可。

---

## Part C — 挂载 / 配置 / 文档

> 本轮只处理 `braintree-paypal` 一个产品（B2/B3/B4 的挂载与 Supabase 行留待各自 follow-up）。

- [ ] `app.js`：挂载 B1 路由（`app.use('/braintree/server-sdk', require('.../braintree-paypal'))`）
- [ ] Supabase `demohub.products` 插入 **1 行**：
      `provider='braintree', sdk_version='server-sdk', product_key='braintree-paypal'`，
      填 display_name / description / enabled=true / sort_order（排在 dropin/hosted-fields 之后）
- [ ] `DESIGN.md`：`server-sdk` 已在「SDK 深浅色表」登记则跳过；未登记则补一档
- [ ] `routes/braintree/CLAUDE.md`：
  - BT-3（Drop-in 卡片 vaultCard）标注「仅 Drop-in；组件版见 hosted-fields」
  - BT-6 标注「Drop-in `requestPaymentMethod` payload 与 `paypalCheckout.tokenizePayment` payload 需分别实测」
  - （BT-4/BT-5 组件版补写留到 Apple Pay follow-up）
- [ ] `docs/test-cases.md`：补 `braintree-paypal` 手测用例（happy path、PayPal decline、USD/EUR 切币种、BT-6 买家联系方式提取），见 D4
- [ ] `docs/req/braintree/2026-08-19-req-btjs-components.md`（新组件 demo 需求，可选补齐）
- [ ] `docs/design/braintree/2026-08-19-design-*-btjs-components.md`（fe/be，可选补齐）
- [ ] `docs/progress.md` / `docs/debug-log.md` 登记

## Part D — 合规顺带项（独立小改）

- [ ] 芬兰消保法：Drop-in `paymentOptionPriority` 现为
      `["card","paypal","venmo","paypalCredit","applePay","googlePay"]`，
      信用类（`paypalCredit`）应排在非信用类之后。属独立微调，可在加横幅时顺带处理，或单独 issue。

---

## 执行顺序建议

1. Part A 横幅（最快见效，先把废弃提示上线）
2. Part B1 PayPal（覆盖面最大、最常用）
3. Part B3/B4 Apple Pay / Google Pay（依赖域名 + 平台环境，实测成本高）
4. Part B2 Venmo
5. Part C 文档 / 挂载 / Supabase 收尾
6. Part D 合规微调

## 风险与验证

- **探针优先**（项目强制）：每个新组件的 tokenize payload 结构须先 `inspect()` 实测，
  再落 `buildTransaction` 字段映射，不凭 Drop-in 经验假设（规则 BT-5/6/7 是 Drop-in payload 的结论，组件版可能不同）。
- **Capture 成功判断**：Braintree `transaction.sale` 返回 `result.success` + `transaction.status`，
  工厂已处理；前端按现有 demo 展示 status。
- Apple Pay / Google Pay 需真实设备/浏览器环境，sandbox 联系人字段可能为空 → 守卫原则保留。

## 注意

- 当前 Opus 模型只能写 markdown。**Part A/B/C/D 的代码改动需切到 Sonnet。**
- 本文件仅为计划；建议落地前跑 `/plan-eng-review`。

---

## GSTACK REVIEW REPORT

> `/plan-eng-review` · 2026-08-19 · branch `main` · 审查范围：收窄后的本轮 scope（Part A 横幅 + B1 `braintree-paypal` + Part C/D）
> 结论：**APPROVED（可落地，切 Sonnet 后按下方 Implementation Tasks 执行）**。无阻断性问题；4 项决策已锁定并回写计划。

### Step 0 — Scope challenge（已解决）
原计划一次做 4 个组件 demo（~14 文件，Apple/Google Pay 需真机 + 域名实测）触发复杂度红线。用户选「提示 + PayPal 先行」，scope 收窄为 A 横幅 + B1 PayPal，其余拆独立 follow-up。这是 [Layer 1]「无聊且正确」的选择——横幅本身已满足官方废弃通知的 "action required"，PayPal 覆盖面最大。

### 4 项审查决策（已回写计划）
| # | 议题 | 决定 | 影响文件 |
|---|---|---|---|
| D1 | scope | 提示 + PayPal 先行；B2/B3/B4/B5 defer | 本计划顶部范围声明 |
| D2 | PayPal JS SDK 加载 | `paypalCheckoutInstance.loadPayPalSDK()` 动态加载，EJS 不硬编 script | `braintree-paypal.ejs` / `.js` |
| D3 | 前端 UI 辅助函数 | 每文件自拷一份（遵 BT-1），不抽共享 `_common.js` | `braintree-paypal.js` |
| D4 | 测试用例登记 | 手测结果写入 `docs/test-cases.md`（Part C） | `docs/test-cases.md` |

### 已存在、可复用（不用重造）
- `_factory.js` `createBraintreeRoute`：GET(clientToken→render) + POST(nonce→`transaction.sale`)。B1 直接用，只提供 `buildTransaction` + `clientTokenOptions`。
- `_config.js` `getGateway(region)`：多区域懒加载，B1 用默认 `us`。
- `hosted-fields.js`：`client.create` + `dataCollector.create` + `inspect/showResult/tokenizeErrorMessage` 脚手架——B1 的初始化骨架照此写（PayPal 用 `paypalCheckout` 替代 `hostedFields`）。
- BT-6（PayPal 买家联系方式提取）+ BT-7（`PayPalAccount` 分支）：后端映射规则现成。
- Capture 判断：工厂已按 `result.success` + `transaction.status` 处理。

### NOT in scope（明确不做）
- B2 Venmo / B3 Apple Pay / B4 Google Pay / B5 Vault 故事——独立 follow-up。
- 改动 `dropin-ui.js` / `hosted-fields.js` 既有逻辑（横幅只加 EJS，不碰 JS）。
- 抽共享前端工具文件（D3 否决）。
- 自动化测试框架（项目无此设施，维持手测）。

### Failure modes（落地时需实测/守卫）
1. **`loadPayPalSDK()` 与 clientToken 的 currency/merchantAccountId 不一致** → PayPal 按钮币种与后端 sale 不符。守卫：切币种走 GET reload（BT-2），`loadPayPalSDK({ currency })` 用同一 `?currency`。
2. **`paypalCheckout.tokenizePayment` 的 payload 结构 ≠ Drop-in 的 `requestPaymentMethod`** → BT-6 字段路径可能不同。守卫：**探针优先**，先 `inspect('tokenize', payload)` 实测 `payload.details.{email,phone,countryCode}` 再落映射（规则 BT-6 是 Drop-in 结论）。
3. **`flow:'checkout'` 需要 `amount`/`currency` 传给 `paypal.Buttons` 的 `createOrder`** → 金额不同步。守卫：从 `#demo-amount` 读值，与 hosted-fields 现有金额同步方式一致。
4. **首页卡片退化为兜底色**：若 `server-sdk` 未在 DESIGN.md 登记深浅色。守卫：Part C 已列检查项。

### Parallelization
- Part A 横幅（两个 EJS）与 B1 组件 demo 互不依赖，可并行。
- B1 内部：路由文件（后端 `buildTransaction`）与前端 JS 可并行写，交汇点是 fetch body 字段名（`payerEmail/payerPhone/payerCountry`，BT-6 已定）。

### Implementation Tasks（切 Sonnet 后按序）
1. **Part A** — `dropin-ui.ejs` + `dropin-vault-with-purchase.ejs` 顶部加 `.deprecation-banner`（含死线日期 + 官方 setup 链接 + 站内新 demo 链接）。回归两页收款不受影响。
2. **B1 后端** — `routes/braintree/server-sdk/braintree-paypal.js`：`createBraintreeRoute({ productKey:'braintree-paypal', view, clientTokenOptions(BT-2), buildTransaction(PayPalAccount 分支 + BT-6) })`。
3. **B1 前端** — `braintree-paypal.ejs`（引 client/paypal-checkout/data-collector，不硬编 PayPal SDK）+ `braintree-paypal.js`（`client.create`→`paypalCheckout.create`→`loadPayPalSDK`→`paypal.Buttons`；埋 `inspect()` 探针；自拷 UI 辅助函数）。
4. **探针实测** — sandbox 跑 `tokenizePayment`，`inspect()` 确认 payload 字段路径，校正 BT-6 映射，结论记 `docs/debug-log.md`。
5. **Part C** — `app.js` 挂载 1 条路由；Supabase 插 1 行；DESIGN.md 检查色值；`routes/braintree/CLAUDE.md` 更新 BT-3/BT-6 注记；`docs/test-cases.md` 补用例；progress/debug-log 登记。
6. **Part D** — 芬兰合规：加横幅时顺带把 Drop-in `paymentOptionPriority` 里 `paypalCredit` 移到非信用类之后。

### 验证标准（DoD，本轮）
- 两个 Drop-in 页顶部可见废弃横幅，链接可点，收款回归通过。
- `/braintree/server-sdk/braintree-paypal` sandbox 跑通：PayPal 按钮 → nonce → `transaction.sale` → `status` 展示；USD/EUR 均可。
- 首页自动出现 `braintree-paypal` 卡片，分组/颜色正确。
- `docs/test-cases.md` 记录上述用例结果。
