# Todo：Connected Path Demo

日期：2026-12-25（2026-12-29 更新）。完成即勾选。实现步骤详见 `2026-12-29-plan-connected-path-demo-v2.md`（取代 v1）。

> 2026-12-29：代码首次入库（此前仓库只有文档）；新增商户下拉框设计 `2026-12-29-design-connected-path-merchant-dropdown.md`。

## 第一期

- [x] 0. 前置：`.env` / `.env.example` 变量、`.gitignore` 忽略 `data/connected-merchants.json`
- [x] 1. 共享模块：`paypal-cp.js`、`connected-merchants.js` + 单元测试 `test/connected-path.test.js`
- [x] 2. Onboarding 产品（含 webhook 处理；代码完成，待沙盒人工验证）
- [x] 3. CP4 付款页：商户下拉框 + 7 项 radio 代码完成，待沙盒人工验证各支付方式
- [x] 4. CP3 付款页
- [x] 5. 路由挂载、`DESIGN.md` 登记橙色 `#FB923C`（**Supabase 登记产品的 SQL 待你执行后首页才出现卡片**）
- [x] 6. 文档同步（progress / test-cases / debug-log / todos / CLAUDE.md 中英文）
- [x] 6a. 商户下拉框（2026-12-29 设计：所有商户按状态分组，未就绪置灰不可选）
- [x] 6b. 配置用 URL 页面：Logo（`/img/connected-v5-logo.png`）、Return URL（`/onboarding/return`）、Fee Table base URI（`/fee-table`，HTML 说明页）
- [x] 6c. Return 页自动记录/刷新商户：create-referral 的 return_url 带 `?tracking_id=`；Return 页按 tracking_id / merchantIdInPayPal 匹配或新建本地记录并自动刷新状态
- [ ] 7. **你来做：** 在 `.env` 填 `PAYPAL_CP_CLIENT_ID/SECRET/BN_CODE/PARTNER_ID`；执行 SQL 文档第 2 节并重启
- [ ] 8. **沙盒人工验证：** onboarding → ready；CP4/CP3 各 radio；探针结论记入 `docs/debug-log.md`
- [ ] 9. 退款用例（IWT 要求 2 成功 + 1 退款 + 1 拒付，见后续）

## 后续（放入 todo，本期不做）

### 接入和卖家
- [ ] Progressive 接入（先收款后接入，资金扣留；仅 Business 意图）
- [ ] Casual 卖家（`CREATE_CONSUMER_REFERRAL`，仅 PayPal Checkout）
- [ ] Mixed 意图
- [x] `partner.js` 站内注册（弹窗）：onboarding 页 action_url 区新增「Sign up for PayPal」链接（`data-paypal-button="true"` + `target="PPFrame"` + `displayMode=minibrowser`，页面加载 partner.js）— 2026-12-29 已做

### 收款能力
- [x] Partner Fee（CP3/CP4 固定 `platform_fees` 金额 2，币种跟随订单（默认 2.00 USD），模拟 API 测试通过；真实沙盒待验证）
- [x] 延迟打款（选择 INSTANT/DELAYED，capture 后手动 Referenced Payout，Onboarding 可申请 `DELAY_FUNDS_DISBURSEMENT`；模拟 API 测试通过，真实沙盒待验证）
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

## 2026-12-30 付款页修复

- [x] 共享 SDK 加载重试，Buttons 检查与错误提示，Pay Later / Credit 独立资格判断。
- [x] Apple Pay / Google Pay SDK 和资格判断、ACDC 初始化及表单校验。
- [x] CP3 / CP4 无 Client Token 字段渲染的沙盒浏览器验证。
- [x] 新增 21 项前端模拟回归；全部项目单元测试通过。
- [ ] 最新代码部署后验证全 radio，完成真实沙盒 ACDC 交易及 Token / Auth-Assertion 探针。

## Apple Pay 测试域名

- [x] 文件 HTTP 路由、两域名映射、GET/POST、CP3/CP4 界面及本地回归。
- [ ] Cloudflare DNS / origin 反向代理配置后部署，实际调用 PayPal Sandbox 域名 API。
- [ ] 两个商户独立查询和注册，分别实际 Apple Pay 支付。
