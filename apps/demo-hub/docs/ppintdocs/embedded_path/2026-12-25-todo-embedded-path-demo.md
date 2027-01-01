# Todo：Embedded Path Demo

日期：2026-12-25。完成即勾选。实现步骤详见 `2026-12-25-plan-embedded-path-demo-v1.md`。

## 第一期（待开始）

- [ ] 0. 前置：`.env` 变量、`.gitignore`、核对官方 Onboarding SDK 文档
- [ ] 1. 共享模块：`paypal-ep.js`（含 profile）、`embedded-merchants.js`
- [ ] 2. `onboarding-connect`（探针版）→ 实测 SDK / client token / 状态接口，回填设计文档
- [ ] 3. `onboarding-create`
- [ ] 4. `checkout` 付款页：7 项 radio（先 PayPal、BCDC、ACDC）
- [ ] 5. 路由挂载、`DESIGN.md` + `index.ejs` 登记颜色、Supabase 产品 SQL
- [ ] 6. 文档同步（progress / test-cases / debug-log / 根 CLAUDE.md 中英文）

- [ ] 7. **你来做：** 在 `.env` 填 `EP_DEFAULT_*`；执行 SQL 文档第 2 节并重启
- [ ] 8. **你来做：** 确认首页颜色（建议青绿 `#2DD4BF`）
- [ ] 9. **沙盒人工验证：** 两个场景 onboarding → ready；付款页各 radio；探针结论记入 `docs/debug-log.md`

## 后续（放入 todo，本期不做）

### 场景扩展（按多 Partner 账号 / 多 profile 区分）
- [ ] **场景 B：** LINKED_HYBRID（责任主体 PAYPAL，商户可登录 Hub）vs STANDALONE_HYBRID（责任主体 PARTNER，不创建 Hub）。需要第二个 Partner 账号（USET 里选不同的 account management type）；先确认能否拿到这样的沙盒 Partner
- [ ] **场景 C：** Partner 结算 vs 商户结算（对应内部指南的两版集成指南，Setup 页面里是 "Partner Settlement + full stack"）；同样需要独立 Partner 账号或 USET 配置
- [ ] 为 B/C 新增 profile（如 `EP_STANDALONE_*`）并在页面加 profile 选择；确认商户记录里的 `profile` 字段够用
- [ ] 显式核对"集成模型 × 责任主体"组合（USET 不校验，LINKED+PARTNER、STANDALONE+PAYPAL 属于"不预期"组合）

### API-only 形态（Account Entities API）
- [ ] `POST /v1/customer/account-entities` 创建 Spoke，带 `PAYPAL_EMBEDDED_SELLER_ACCOUNT_AGREEMENT`
- [ ] Webhook：ACCOUNT-CREATED / CAPABILITY-UPDATED / REQUIREMENTS-UPDATED 等，GET 账号看状态
- [ ] NEED_DATA 循环：读 `requirements` → PATCH → **Verification API**（端点待确认，Playbook 标注 to be confirmed）
- [ ] Stakeholders 增删改查（JSON Patch，204 / 200+`failed_operations`）
- [ ] 打款设置（`financial_instrument_id`、频率、速度）、结算描述符、余额查询
- [ ] 沙盒负面用例（400 / 401 / 403 / 404 / 422、PATCH 部分成功、幂等 `PayPal-Request-Id`）
- [ ] 先确认 API 形态是否已 GA

### 付款与服务
- [ ] JSSDK v6 版本的付款页
- [ ] Partner Fee、延迟打款、Vault、APM / PUI、退款、争议
- [ ] Partner 管理门户相关演示（商户列表、服务开关）
- [ ] 服务类 micro-frontend（账号 / 打款管理组件，若 SDK 提供）

### 平台和工程
- [ ] 商户状态从本地 JSON 迁移到 Supabase（`config/embedded-merchants.js` 换实现）
- [ ] Live 环境切换检查（Live Partner 账号、Return URL、Webhook 重新订阅）
- [ ] 与 Connected Path 对比页（三种路径并排说明，可选）
