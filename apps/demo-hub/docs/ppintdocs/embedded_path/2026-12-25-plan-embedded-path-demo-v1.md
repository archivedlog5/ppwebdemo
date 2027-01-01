# 实现计划：Embedded Path Demo v1

日期：2026-12-25 · 对应需求 `2026-12-25-req-embedded-path-demo.md`、设计 `2026-12-25-design-embedded-path-demo.md`

按顺序执行，每步完成后验证再进入下一步。写代码前先在 `docs/test-cases.md` 写好该步的验证用例。路径均相对 `apps/demo-hub/`。

**与 Connected Path 的关键区别：** Onboarding SDK 的实现细节没有现成资料，所以**步骤 2 先做"探针版"**，把 SDK、client token、状态接口实测清楚，再定型。付款页（步骤 4）可以和步骤 2 的探索并行，但依赖有一个 ready 商户。

## 步骤

### 0. 前置
- `.env` 和 `.env.example` 新增 `EP_DEFAULT_CLIENT_ID`、`EP_DEFAULT_CLIENT_SECRET`、`EP_DEFAULT_BN_CODE`、`EP_DEFAULT_PARTNER_ID`。
- `data/` 目录已存在则复用；`.gitignore` 加 `data/embedded-merchants.json`。
- 核对官方文档：从 developer.paypal.com 的 Embedded Integration 页面确认 Onboarding SDK 脚本、初始化、client token 接口（若无法访问，改为用户贴文档内容进来）。
- **验证：** curl 用 default profile 换一次 partner token 成功。

### 1. 共享模块
- `src/config/paypal-ep.js`：profile 读取、token 缓存（按 profile）、`buildAuthAssertion`、通用 headers、带 Debug-Id 的请求封装。
- `src/config/embedded-merchants.js`：读写 JSON（临时文件 + rename）、`list / upsertByExternalId / updateStatus`。
- **验证：** 单元测试覆盖 `buildAuthAssertion` 输出格式（三段，末尾为点）、profile 缺失时报错、JSON 读写。

### 2. Onboarding（产品 1：`onboarding-connect`，探针版）
- 路由、视图、`onboarding.js`、`create-referral` / `client-token` / `status` / `merchants` 四个 API。
- 页面先把每一步的请求/响应全文打印出来（探针），SDK 容器渲染出来即可。
- **验证（人工，沙盒）：** 生成 referral → 获取 client token → SDK 容器渲染 → 用沙盒 Business 账号走完 Connect Flow → 状态接口能取到 Spoke id。把所有响应全文记入 `docs/debug-log.md`，回头修订设计文档 §2 和需求 §5。

### 3. Onboarding（产品 2：`onboarding-create`）
- 复用步骤 2 的 `onboarding.js`，新增路由和视图，`flow = 'create'`。
- **验证（人工，沙盒）：** 用 `APPROVED` / `UNBRNDEN` 数据走完 Create Flow，得到 ready 商户。

### 4. 付款页（产品 3：`checkout`）
- 路由、视图、`checkout.js`、create/capture API；profile 取自商户记录。
- 先做 **PayPal、BCDC、ACDC** 三项，再依次加 Pay Later、Venmo、Apple Pay、Google Pay。每加一项：探针 → 沙盒实测 → 结论记入 `docs/debug-log.md`。
- 商户标识方式（Auth-Assertion 或 payee.merchant_id）先试 Auth-Assertion，不通再换。
- **验证（人工，沙盒）：** 各 radio 切换渲染正确；PayPal、BCDC、ACDC 完成付款且 `COMPLETED`；不可用项有明确提示；页面显示 `PayPal-Debug-Id`。

### 5. 注册与首页
- `src/app.js` 挂载三个路由（`embedded-v5` 块）。
- 在 Supabase 执行 `2026-12-25-sql-embedded-path-demo.md` 第 2 节，重启 demo-hub。
- `DESIGN.md`「SDK 深浅色表」登记 `paypal / embedded-v5`（颜色待用户确认，建议青绿），并同步 `index.ejs` 里 connected-v5 同类的配色登记处。
- **验证：** 首页出现 3 张卡片，点击进入正确页面。

### 6. 收尾
- 更新 `docs/progress.md`、`docs/todos.md`、`docs/test-cases.md`、`docs/debug-log.md`；根 `CLAUDE.md` 路由示例补 `embedded-v5`（同步 `CLAUDE.en.md`）。

## 风险

| 风险 | 应对 |
|---|---|
| Onboarding SDK 没有可用文档 | 步骤 0 先核对官方页面；无法访问就由用户提供；步骤 2 先做探针版 |
| wiki 写明仅限美国 Partner | 确认 Partner 账号和沙盒商户都在 US |
| Partner 沙盒的 USET / scope 缺项（Return URL、`PARTNER_SDK`、Auto Debit、`ALLOW_UNCONFIRMED_EMAIL` 等） | onboarding 失败时按内部指南第 5 节逐项排查，缺项记入 debug-log |
| 沙盒商户不具备某支付方式资格 | `isEligible()` + 明确提示，已定为可接受结果 |
| Apple Pay 域名限制 | 仅在 `pp.cwen5.com` 验证，本地显示提示 |
| API 形态可能仍在 Pilot | 第一期不涉及，API-only 放 todo |
