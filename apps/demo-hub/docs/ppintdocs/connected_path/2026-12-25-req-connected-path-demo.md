# 需求：Connected Path Demo（demo-hub）

日期：2026-12-25 · 来源：与用户的 brainstorming 讨论 · 背景资料：`connected_path_partner_integration.md`、`/Users/fuwen/demo/payments-wiki-main` 的 PayPal platforms 相关页面

## 1. 目标

在 demo-hub 里做 PayPal Connected Path（PPCP）的演示。每个场景是一条完整 flow：**商户 onboarding → 一个页面上用 radio button 列出所有支付方式并完成付款**。面向 Partner 开发者和内部同事，用来演示和联调，不是生产代码。

## 2. 范围

### 2.1 第一期（本次做）

| 维度 | 取值 |
|---|---|
| 子类型 | **CP4 优先**（`PayPal-Auth-Assertion` 标识商户），然后 **CP3**（`payee.merchant_id` 标识商户） |
| 卖家类型 | Business |
| 接入方式 | Upfront（先 onboard，再收款） |
| 前端 SDK | JSSDK v5 |
| 环境 | Sandbox，已有 Platform REST App（partner client id/secret、BN Code） |

### 2.2 付款页支付方式（radio button，共 7 项）

1. PayPal
2. Pay Later（同一 radio 展示 eligible 的 Pay Later / PayPal Credit）
3. Venmo
4. BCDC（Buttons 的黑色 "Debit or Credit Card" 按钮，`fundingSource: CARD`）
5. ACDC 卡支付（CardFields）
6. Apple Pay
7. Google Pay

### 2.3 放入 todo（本期不做）

Progressive 接入、Casual 卖家、Partner Fee、延迟打款、Vault（merchant 级 / platform 级）、APM 和 PUI、JSSDK v6。详见 `2026-12-25-todo-connected-path-demo.md`。

## 3. 成功标准（可验证）

- [ ] 在 onboarding 页生成接入链接，商户完成授权后，页面能查到 `payments_receivable = true` 且 `primary_email_confirmed = true`，商户被标记为 `ready`（商户授权后跳回 Return 页自动刷新；也可在 onboarding 页点 Check status 或由 webhook 刷新）。
- [ ] 本地 JSON 里保存了商户的 `tracking_id`、`merchant_id`、状态、`products`、`capabilities`。
- [ ] CP4 付款页：选 ready 商户后，7 个 radio 逐一切换，各自渲染对应控件；至少 PayPal、BCDC、ACDC 能走通 create → capture，且 `captures[0].status === 'COMPLETED'`。
- [ ] CP3 付款页：同一份前端 JS，仅商户标识方式不同，能走通同样的付款。
- [ ] 每个 API 请求都带 `PayPal-Partner-Attribution-Id`；页面显示每次响应的 `PayPal-Debug-Id`。
- [ ] Venmo、Pay Later、Apple Pay、Google Pay 若沙盒商户或买家环境不具备资格，页面显示对应原因；SDK 加载、资格查询或渲染异常显示独立错误及可重试入口。
- [ ] Supabase 的建表 SQL 和 insert SQL 文档齐备，可由用户在 Supabase SQL Editor 单独执行。
- [ ] 首页出现三个新产品卡片，使用橙色系。

## 4. 约束与规则

- 遵循 demo-hub 规则：一个产品一个路由文件；EJS 只注入 `window.DEMO`，SDK 逻辑放 `public/js/`；新增 `inspect()` 探针；凭证走 `.env`。
- 公司机无法直连 Supabase：商户状态先存本地 JSON，Supabase 的表和数据由用户手动执行 SQL。
- 不执行任何 git 操作。

## 5. 待确认项

- [ ] Apple Pay 在 Connected Path 下的域名验证和 `merchant-id` 传法（沙盒实测）。
- [x] CP3 / CP4 ACDC 无 client token 能初始化并渲染卡字段（2026-12-30 部署沙盒浏览器验证）。
- [ ] 实际 ACDC 交易及 CP4 client token / Auth-Assertion 行为验证。
- [ ] 沙盒测试商户是否具备 Venmo、Pay Later、Apple Pay、Google Pay 资格（沙盒实测）。

## 2026-12-30 补充验收

- [x] 共享 SDK 加载失败可重试，切换商户按顺序加载。
- [x] Buttons 显式 funding 检查、Pay Later / Credit 分别判定、单项渲染错误提示。
- [x] ACDC 等待三个字段渲染并在提交前校验有效性。
- [ ] 最新部署后逐项浏览器验收及沙盒交易。

模拟回归与真实页面 Token 初始化证据见 `../../test-cases.md`。

## Apple Pay 域名验证补充（2026-12-30）

- [x] 两个测试商户关联不同测试域名，CP3/CP4 可共用文件并调用查询/注册 API。
- [x] 三个 host 返回官方验证文件；GET/POST 的请求、状态和 Debug-Id 可检查。
- [ ] DNS、反向代理配置、部署及真实 PayPal Sandbox 注册/查询与付款验收。
