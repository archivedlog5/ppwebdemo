# 实现计划：Connected Path Demo v1

日期：2026-12-25 · 对应需求 `2026-12-25-req-connected-path-demo.md`、设计 `2026-12-25-design-connected-path-demo.md`

按顺序执行，每步完成后验证再进入下一步。写代码前先按 TDD 约定在 `docs/test-cases.md` 写好该步的验证用例。路径均相对 `apps/demo-hub/`。

## 步骤

### 0. 前置
- `.env` 和 `.env.example` 新增 `PAYPAL_CP_CLIENT_ID`、`PAYPAL_CP_CLIENT_SECRET`、`PAYPAL_CP_BN_CODE`、`PAYPAL_CP_PARTNER_ID`。
- 创建 `data/` 目录，`.gitignore` 加 `data/connected-merchants.json`。
- **验证：** 启动不报错；用 curl 手动换一次 partner token 成功。

### 1. 共享模块
- `src/config/paypal-cp.js`：partner token（8 小时缓存）、`buildAuthAssertion`、通用 headers、返回 `PayPal-Debug-Id` 的请求封装。
- `src/config/connected-merchants.js`：读写 JSON（临时文件 + rename）、`list / upsertByTrackingId / updateStatus`。
- **验证：** 单元测试覆盖 `buildAuthAssertion` 的输出格式（三段，末尾为点）和 JSON 读写。

### 2. Onboarding（产品 1）
- 路由 `onboarding.js`、视图 `onboarding.ejs`、JS `onboarding.js`、三个 API。
- 接入现有 webhook 监听，处理 `MERCHANT.ONBOARDING.COMPLETED`。
- **验证（人工，沙盒）：** 生成链接 → 用沙盒商户授权 → 回到页面刷新 → 商户变为 `ready`；同时记录 merchant-integrations 的完整响应（探针）。

### 3. 付款页 CP4（产品 2）
- 路由 `checkout-cp4.js`、视图 `checkout-cp4.ejs`、共用 JS `checkout.js`、create/capture API。
- 先做 **PayPal、BCDC、ACDC** 三项（最稳），再依次加 Pay Later、Venmo、Apple Pay、Google Pay。
- 每加一项：写探针 → 沙盒实测 → 结论记入 `docs/debug-log.md`。
- **验证（人工，沙盒）：** 各 radio 切换渲染正确；PayPal、BCDC、ACDC 完成付款且 `COMPLETED`；不可用项显示原因；页面显示 `PayPal-Debug-Id`。

### 4. 付款页 CP3（产品 3）
- 路由 `checkout-cp3.js`、视图 `checkout-cp3.ejs`、API；复用 `checkout.js`，仅后端改为 `payee.merchant_id`。
- **验证：** 同 CP4；额外确认请求里没有 `PayPal-Auth-Assertion` 头、请求体有 `payee`。

### 5. 注册与首页
- `src/app.js` 挂载三个路由（`connected-v5` 块）。
- 在 Supabase 执行 `2026-12-25-sql-connected-path-demo.md` 的第 2 节，重启 demo-hub。
- `DESIGN.md`「SDK 深浅色表」登记 `paypal / connected-v5`：橙色 `#FB923C`，注明有意与蓝色家族区分。
- **验证：** 首页出现 3 张橙色系卡片，点击进入正确页面。

### 6. 收尾
- 更新 `docs/progress.md`、`docs/todos.md`、`docs/test-cases.md`、`docs/debug-log.md`；根 `CLAUDE.md` 的路由示例里补充 `connected-v5`（并同步 `CLAUDE.en.md`）。
- 按 IWT 要点自检：每个请求带 BN Code、保存 Debug-Id、2 笔成功 + 1 笔退款 + 1 笔拒付的沙盒用例（退款放 todo 里对应项）。

## 风险

| 风险 | 应对 |
|---|---|
| 沙盒商户不具备某支付方式资格 | 用 `isEligible()` + 明确提示；需求里已把它定为可接受结果 |
| Partner 沙盒配置缺 feature / capability | 在 onboarding 探针里核对 merchant-integrations，缺项记入 debug-log，联系 Partner Setup 调整 |
| CP4 下 ACDC 的 token 做法与文档不符 | 步骤 3 先探针再定型，不凭文档假设 |
| Apple Pay 域名限制 | 仅在 `pp.cwen5.com` 验证；本地显示提示 |

## 2026-12-30 后续验证

初版计划的付款页 SDK 细节由 `2026-12-29-plan-connected-path-demo-v2.md` 的 2026-12-30 补充更新。ACDC Token 探针已完成 CP3/CP4 无 Token 渲染验证，交易验证仍待完成。
