# 需求：Embedded Path Demo（demo-hub）

日期：2026-12-25 · 来源：与用户的 brainstorming 讨论 · 背景资料：`embedded_path_partner_integration.md`、`/Users/fuwen/demo/payments-wiki-main` 的 `embedded-integration-overview`、`embedded-integration-goals-and-workflow`、`embedded-partner-account-setup`

## 1. 目标

在 demo-hub 里做 PayPal Embedded Path 的演示。每个场景是一条完整 flow：**商户 onboarding（嵌在 Partner 页面内）→ 一个页面上用 radio button 列出所有支付方式并完成付款**。面向 Partner 开发者和内部同事，用来演示和联调，不是生产代码。

## 2. 范围

### 2.1 第一期（本次做）

| 维度 | 取值 |
|---|---|
| 集成形态 | **SDK 形态**（Referrals API 取注册链接 → client token → Onboarding SDK 把 micro-frontend 嵌进 Partner 页面） |
| 场景 | **场景 A**：① Connect Flow（商户用已有 PayPal Business 账号登录，关联生成 Spoke）② Create Flow（商户新建 Hub + Spoke） |
| 账号模型 | Hub（Primary Business Account）+ Spoke（Partner Delegated Merchant Account）；一个 Partner 账号 profile（`default`） |
| 前端 SDK | 付款页用 JSSDK v5 |
| 环境 | Sandbox；**已有开通 Embedded 的 Partner 账号**（Platform REST App、BN Code，USET 和 SMT scope 已配好） |

### 2.2 付款页支付方式（radio button，共 7 项，沿用 Connected Path）

1. PayPal
2. Pay Later
3. Venmo
4. BCDC（Buttons 的黑色 "Debit or Credit Card" 按钮，`fundingSource: CARD`）
5. ACDC 卡支付（CardFields）
6. Apple Pay
7. Google Pay

内部指南只文档化了 4 个能力（`PAY_WITH_PAYPAL`、`APPLE_PAY`、`GOOGLE_PAY`、`CUSTOM_CARD_PROCESSING`），Venmo / Pay Later 是否跟随 PayPal 能力、是否可用，**以沙盒实测为准**：不可用的项显示"该商户不可用"，这本身也是 demo 要回答的问题。

### 2.3 放入 todo（本期不做）

- **场景 B**：集成模型 LINKED_HYBRID vs STANDALONE_HYBRID（责任主体 PAYPAL vs PARTNER）。
- **场景 C**：付款侧的 Partner 结算 vs 商户结算。
- B 和 C 取决于 USET 里的 Partner 配置，**计划用多个 Partner 账号（多 profile）区分**，后续再定。
- **API-only 形态**（Account Entities API：创建账号、Stakeholders、PATCH、Verification、打款设置、余额、Webhook）。
- **JSSDK v6 付款页**。
- 其余见 `2026-12-25-todo-embedded-path-demo.md`。

## 3. 成功标准（可验证）

- [ ] Connect Flow 页：商户在页面内（或 SDK 弹出层）完成"已有账号登录 → 授权"，回到页面后，本地 JSON 里出现 Spoke 记录，状态可查。
- [ ] Create Flow 页：商户在页面内完成"新建 Hub → 同意创建 Spoke → 填资料"，同样产生 Spoke 记录。沙盒测试数据：企业名含 `APPROVED`、PAU 名含 `UNBRNDEN`。
- [ ] 本地 JSON 保存 `external_id`、`flow`、Spoke account id（以及 Hub 信息，若可获得）、状态、`capabilities`。
- [ ] 付款页：选 ready 商户后，7 个 radio 逐一切换，各自渲染对应控件；至少 PayPal、BCDC、ACDC 走通 create → capture，且 `captures[0].status === 'COMPLETED'`。
- [ ] 每个 API 请求带 `PayPal-Partner-Attribution-Id`；页面显示每次响应的 `PayPal-Debug-Id`。
- [ ] 沙盒商户不具备资格的支付方式，页面明确提示，不空白。
- [ ] Supabase 建表 SQL 和 insert SQL 文档齐备，可由用户在 SQL Editor 手动执行。
- [ ] 首页出现 3 张新产品卡片（`embedded-v5`，新色系，见设计文档 §6）。
- [ ] 实测结论（Onboarding SDK 的脚本、初始化参数、回调、client token 接口、付款侧商户标识方式）记入 `docs/debug-log.md`。

## 4. 约束与规则

- 遵循 demo-hub 规则：一个产品一个路由文件；EJS 只注入 `window.DEMO`，SDK 逻辑放 `public/js/`；新增 `inspect()` 探针；凭证走 `.env`。
- 公司机无法直连 Supabase：商户状态先存本地 JSON，Supabase 表和数据由用户手动执行 SQL。
- 不执行任何 git 操作。
- 内部指南是内部资料，demo 页面和代码注释里不要写内部 Confluence 链接和内部工具地址。

## 5. 待确认项（需沙盒实测或官方文档确认）

wiki 里的 Embedded 页面只有概念和账号说明，**没有 Onboarding SDK 的实现细节**。以下全部不预设，靠探针确认：

- [ ] Onboarding SDK 的脚本地址、初始化参数、事件/回调（成功、取消、报错）。
- [ ] client token 的获取接口，以及生成时带什么参数（Partner client id / 商户标识 / `external_id`）。
- [ ] Referrals API 在 Embedded 场景下的请求体（与 Connected Path 的差异：`products`、`features`、`partner_config_override`、Return URL 等）。
- [ ] Connect Flow 与 Create Flow 在 SDK 里是同一个入口（由商户在界面里选）还是靠参数区分；若是同一入口，两个场景页的区别只在演示脚本。
- [ ] onboarding 完成后，后端用什么接口取 Spoke account id 和状态（merchant-integrations？还是 Embedded 专用接口？）。
- [ ] 付款侧如何标识商户：`merchant-id` + `PayPal-Auth-Assertion`（类 CP4）还是 `payee.merchant_id`（类 CP3），或二者之一。
- [ ] Apple Pay 域名验证（`pp.cwen5.com`）和 `merchant-id` 传法；ACDC 是否需要 client token。
- [ ] 沙盒商户是否具备 Venmo、Pay Later、Apple Pay、Google Pay 资格。
- [ ] wiki 写明"仅限美国 Partner"：确认当前 Partner 账号和沙盒商户国家为 US。
- [ ] 官方文档（developer.paypal.com 的 embedded-integration 页面）和内部指南是否一致（内部指南自己也没核对过官方页面）。
