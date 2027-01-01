## 2. Connected Path 是什么

- **定义:** 商户用**自己的** PayPal 账号"连接"到 Partner 的应用(OAuth + 授权)。商户账号独立,商户是 **Merchant of Record(MoR)**,资金结算进商户自己的账号。Partner 只是促成者:可以代商户调 API、在每次调用里带 BN Code 做归因,或提供商户使用的插件。
- 内部也叫 **PPCP(PayPal Complete Payments)Connected Path**,早期叫 "PayPal for Partners"。
- **接入方式:** 商户通过 **ISU(Integrated Sign-Up)** / Partner Referrals API 生成的链接,登录或注册 PayPal 并给 Partner 授权。
- **什么时候选它:** Partner 不想承担资金、风险和监管责任,商户要自己保有 PayPal 账号和关系,品牌必须是 PayPal 品牌。
- **局限:** 不能白标;Partner 对接入体验几乎没有控制权(商户被带到 PayPal 页面);商户与多个 Partner 合作时,PayPal 账号和报表是分散的(这正是 Embedded Path 要解决的问题)。

### 2.1 与其他路径的对比

| | Connected | Managed | Embedded |
|---|---|---|---|
| MoR | 商户 | 平台 | 内部文档有分歧(见第 9 节) |
| 资金结算到 | 商户账号 | 平台账号 | Spoke(委托账号) |
| 风险责任 | PayPal | 平台(MP1)或 PayPal(MP2) | PayPal 或 Partner(看集成模型) |
| 能否白标 | 否,必须 PayPal 品牌 | 能(MP1) | 灰标 |
| 商户是否需要 PayPal 账号 | 需要,自己的 | 不一定 | 一个 Hub 加每个 Partner 一个 Spoke |
| 接入 UI | 跳转到 PayPal | Partner 自建 | PayPal UI 嵌入 Partner 网站 |

### 2.2 子类型(CP1–CP4)

| 子类型 | 调用方 | 商户如何标识 | Auth-Assertion | Vault 归属 | `usage_type` | MoR |
|---|---|---|---|---|---|---|
| **CP1** Partner 自己就是商户 | Partner | - | 否 | Partner | MERCHANT | Partner |
| **CP2** 插件模型 | 商户(用 Partner 的插件) | 商户自己的 token | 否 | 商户 | MERCHANT | 商户 |
| **CP3** Partner 调用,商户在请求体里 | Partner | `payee.merchant_id` | 否 | Partner(平台 Vault) | PLATFORM | 商户 |
| **CP4** Partner 调用,商户在 Auth-Assertion | Partner | `PayPal-Auth-Assertion` JWT | **是** | 商户 | MERCHANT | 商户 |

- 所有 Partner 调用都应带 `PayPal-Partner-Attribution-Id`(BN Code)。
- 从日志判断子类型:有 `Auth-Assertion` 且 JWT 里的 `payer_id` 等于 `payee.merchant_id` → CP4;有 Auth-Assertion 但两者不等 → MP2(Managed);无 Auth-Assertion、token 属于 Partner、payee 是第三方商户 → CP3;token 属于商户且带 BN Code → CP2。

---

## 3. 业务流程(Flow)

### 3.1 商户接入(Partner Referrals + ISU)

1. **Partner 先拿到 access token:** 用 `partner_client_id` 和 `partner_secret` 换(OAuth 2.0 client credentials)。
2. **生成接入链接:** 调 Partner Referrals API(`POST /v2/customer/partner-referrals`),带 `tracking_id`(Partner 自定义,后面用来查商户)、`partner_client_id`、`partner_config_override`(logo、return_url 等)和已知的商户信息(会预填)。请求里选 `integration_type: THIRD_PARTY`,按需要列出 features(如 `PAYMENT`、`REFUND`、`PARTNER_FEE`、`DELAY_FUNDS_DISBURSEMENT`、`FUTURE_PAYMENT`、`VAULT`),`products` 填 `PPCP`,并带 `SHARE_DATA_CONSENT`。
3. **商户点链接:** 登录或注册 PayPal 业务账号,授权 Partner。可以用 `partner.js` 在 Partner 网站内弹出站内注册。
4. **回到 Partner:** 跳转 `return_url`。Partner 用 `tracking_id` 或 merchant ID 查商户状态:
   - `GET /v1/customer/partners/{PARTNER-MERCHANT-ID}/merchant-integrations?tracking_id=...`
   - `GET /v1/customer/partners/{PARTNER-MERCHANT-ID}/merchant-integrations/{SELLER-MERCHANT-ID}`
5. **确认商户能收款:** Seller Status 里 `payments_receivable = true` 且 `primary_email_confirmed = true`。商户邮箱未确认时不能交易。
6. 订阅 Webhook `MERCHANT.ONBOARDING.COMPLETED`,商户完成接入且确认邮箱时会通知。

- **Upfront(先接入)vs Progressive(渐进)接入:** Upfront 要求商户在交易前就有已确认的 PayPal 账号;Progressive 允许先交易,但资金会被扣留,直到商户创建并确认账号。Progressive 只能用 Business 意图。

### 3.2 交易

- **集成方式:** Orders v2 API(带或不带 JS SDK)。商户通过 `payee`(CP3)或 `PayPal-Auth-Assertion`(CP4)标识。
- **每个创建订单和 Capture 请求都要带** `PayPal-Partner-Attribution-Id: <BN Code>`。
- **Partner Fee(可选):** 在 `platform_fees` 里设置,每笔交易自动扣除后再结算给商户;Partner Fee 账号是 Partner 的 PayPal 账号。
- **打款方式:** 即时,或延迟(`DELAY_FUNDS_DISBURSEMENT`,Partner 先扣住资金再放款,配合 Referenced Payouts)。
- 支持:PayPal 钱包、Venmo、Pay Later、Guest Checkout、高级卡支付(ACDC,非品牌)、Apple Pay、Google Pay、PUI(Pay Upon Invoice)、Vault、MIB(商户发起的账单协议)等,取决于配置的解决方案包(见 3.3)。
- 退款用 Payments Refund API。

### 3.3 解决方案包(旧版,已归档)

页面标注 **"ARCHIVED, 不再使用"**,现在看内部的解决方案包页面。仅供了解历史分类:

| 方案 | 接入 | 收款 |
|---|---|---|
| 1. PayPal only | Connected Path 先接入 | PayPal 按钮 + 标准卡(品牌),即时/延迟,可选 Partner Fee |
| 2. Full stack | 同上 | PayPal 按钮 + 高级卡(非品牌) |
| 3. PayPal + CIB/MIB | 同上 | 方案 1 + 渠道/商户发起的账单协议(欧盟 PSD2 下不可用) |
| 4. Full stack + CIB & Vault | 同上 | 方案 2 + 账单协议 + Vault(仅买家在场;欧盟 PSD2 下不可用) |

例外:Casual Seller(非业务卖家)只适用方案 1 和 3,且只能用 PayPal Checkout,没有其他支付方式。

### 3.4 争议、报表、风险

- **争议:** Resolution Center,或 Disputes API(Partner 代商户管理争议、提交材料)。
- **风险:** 默认由 **PayPal 承担**。Partner 反馈过风控分数(FPS)和接入有不足(Adobe 的例子在 RaaS 页面)。
- **报表:** 见 5.3。

---

## 4. 集成文档(Partner 侧要做什么)

### 4.1 Partner 要对接的 API

- **OAuth 2.0:** `POST /v1/oauth2/token`(Sandbox `api-m.sandbox.paypal.com`,Live `api-m.paypal.com`)。
- **Partner Referrals API v2:** 生成商户接入链接。
- **Merchant Integrations API:** 查商户状态(Seller Status)。
- **Orders v2 + JS SDK:** 收款(含 Capture)。
- **Payments API:** 退款、授权。
- **Webhooks:** 订阅 `MERCHANT.ONBOARDING.COMPLETED` 等;**Live 环境要用 Live Client ID 重新订阅同样的 Webhook**。
- **Disputes API:** 争议(可选,强烈建议)。
- **Vault v3 / 账单协议:** 如果用。
- **Reports:** 通过 SFTP 获取。

### 4.2 Partner 必须做到的事(IWT 清单要点)

- 每个 API 请求都带 BN Code(`PayPal-Partner-Attribution-Id`),Sandbox 也建议用 Live 的 BN Code。
- **保存每次响应的 `PayPal-Debug-Id`**,出问题时提供给 PayPal 支持。(IWT 里这是必改项。)
- 正确设置商户状态标志,处理"商户还没准备好交易"(例如邮箱未确认)的情况。
- 订阅所有需要的 Webhook。
- 推荐用 `partner.js` 做站内注册。
- 创建订单要带行项目等信息,让 PayPal 结账页完整展示。
- Sandbox 测试要求:**2 笔成功销售、1 笔退款、1 笔被拒交易**。

### 4.3 OAuth Scope(SEAL 自动配置,Partner 不需要手填)

SEAL 会给 Partner 的应用自动开通一方 scope,包括:创建接入会话(`CREATE_ONBOARDING_SESSION`)、创建 Partner Referral(`CREATE_PARTNER_REFERRAL`)、商户账号读写、授权委托(`GRANT_DELEGATION_PERMISSION`)、Partner 获取、风控交易上下文(`RISK_SET_TRANSACTION_CONTEXT`)、**`SWEEP_FUNDS_EXTERNAL_SINK`**(在每个营业日结束时把卖家收到的钱提到卖家绑定的银行账号)、交易搜索(`TRANSACTIONS_SEARCH`)、读取商户信息(`ACCESS_MERCHANT_INFORMATION`)、基础支付、授权与扣款、实时支付、退款等。

按配置还会加:`PARTNER_FEE`(开了 Partner Fee)、`DELAY_FUNDS_DISBURSEMENT` 和 `ALLOW_REFERENCED_PAYOUTS_ITEM_READWRITE`(选了 Mixed 打款)、`FUTURE_PAYMENTS`(开了 MIB)、`DISPUTE_*` 系列(选了 Disputes API)、`CREATE_CONSUMER_REFERRAL`(Casual Seller 或 Mixed 意图)。

---

## Demo 实现验证补充（2026-12-30）

2026-12-30 已在部署于 `pp.cwen5.com` 的沙盒 CP3 和 CP4 页面选择 ready 商户并切至 ACDC，确认 `<script data-cp-sdk>` 无 `data-client-token`，卡号、有效期与 CVV 的 PayPal iframe 已渲染。结论仅覆盖 SDK 初始化及字段渲染。通用 v5 指南展示无 Token 的 CardFields 集成，Partner 指南示例含 Token；现阶段保留原有初始化路径和后端探针。实际 create/capture、不同商户及 CP4 Auth-Assertion 的 Token 行为仍待沙盒交易验证。参考 [v5 CardFields](https://developer.paypal.com/v5/expanded/integrate)、[Partner ACDC](https://developer.paypal.com/platforms/checkout/advanced/integrate/)。

付款页采用当前 [Standalone Buttons](https://developer.paypal.com/platforms/checkout/standard/customize/standalone-buttons) 与 v5 CardFields 的资格检查规则；实现详情见 `2026-12-25-design-connected-path-demo.md`。

## Sandbox Apple Pay 域名探针（2026-12-30）

Partner 使用自身 Access Token + 对应商户 PayPal-Auth-Assertion 调用 `GET/POST /v1/customer/wallet-domains`。本次 demo 复用一个官方 Sandbox 验证文件并按 tracking ID 映射两个 host。实现和部署步骤见 `2026-12-25-design-connected-path-demo.md`。
