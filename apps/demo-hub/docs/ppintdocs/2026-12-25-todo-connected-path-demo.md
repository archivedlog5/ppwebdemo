# Todo：Connected Path Demo

日期：2026-12-25。完成即勾选。实现步骤详见 `2026-12-25-plan-connected-path-demo-v1.md`。

## 第一期（进行中）

- [x] 0. 前置：`.env` 变量、`data/` 目录、`.gitignore`
- [x] 1. 共享模块：`paypal-cp.js`、`connected-merchants.js`
- [x] 2. Onboarding 产品（含 webhook 处理；代码已完成，待沙盒人工验证）
- [x] 3. CP4 付款页：7 项 radio 代码已完成，待沙盒人工验证各支付方式
- [x] 4. CP3 付款页
- [x] 5. 路由挂载、`DESIGN.md` + `index.ejs` 登记橙色（**Supabase 登记产品的 SQL 待你执行后首页才出现卡片**）
- [ ] 6. 文档同步（progress / test-cases / debug-log / 根 CLAUDE.md 中英文）

- [ ] 7. **你来做：** 在 `.env` 填 `PAYPAL_CP_CLIENT_ID/SECRET/BN_CODE/PARTNER_ID`；执行 SQL 文档第 2 节并重启
- [ ] 8. **沙盒人工验证：** onboarding → ready；CP4/CP3 各 radio；探针结论记入 `docs/debug-log.md`
- [ ] 9. 退款用例（IWT 要求 2 成功 + 1 退款 + 1 拒付，见后续）

## 后续（放入 todo，本期不做）

### 接入和卖家
- [ ] Progressive 接入（先收款后接入，资金扣留；仅 Business 意图）
- [ ] Casual 卖家（`CREATE_CONSUMER_REFERRAL`，仅 PayPal Checkout）
- [ ] Mixed 意图
- [ ] `partner.js` 站内注册（弹窗）作为链接跳转的替代

### 收款能力
- [ ] Partner Fee（`platform_fees`；注意 Partner 账号不能有余额）
- [ ] 延迟打款（`disbursement_mode = DELAYED`，28 天自动放款；需要 `DELAY_FUNDS_DISBURSEMENT`）
- [ ] Vault：merchant 级（CP4，`usage_type = MERCHANT`）和 platform 级（CP3，`usage_type = PLATFORM`）；需要 `VAULT`、`BILLING_AGREEMENT`、`ADVANCED_VAULTING`
- [ ] APM（iDEAL、Bancontact、BLIK 等）和 PUI
- [ ] 退款（Payments Refund API）和拒付用例（凑齐 IWT 的 2 成功 + 1 退款 + 1 拒付）
- [ ] 争议（Disputes API）

### 平台和工程
- [ ] 商户状态从本地 JSON 迁移到 Supabase（`config/connected-merchants.js` 换实现）
- [ ] JSSDK v6 版本的 Connected Path 付款页
- [ ] `DESIGN.md` 橙色深档（`#EA580C`）给后续 connected 相关 sdk 使用
- [ ] CP1 / CP2 子类型演示（Partner 自己是商户、插件模型）
- [ ] Live 环境切换检查（Live BN Code、Live Payer ID、用 Live Client ID 重新订阅 Webhook）
