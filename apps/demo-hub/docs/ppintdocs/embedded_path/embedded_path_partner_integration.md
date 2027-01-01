## 1. 要看的文档

### 1.1 官方文档(对外)

| 链接 | 说明 | 核对情况 |
|---|---|---|
| https://developer.paypal.com/platforms/embedded-integration/overview | Embedded Integration 总览入口 | 未能读取 |
| https://developer.paypal.com/platforms/embedded-integration/embedded-path-using-api/account-entities-api/overview | Account Entities API 总览。**这个地址是我从内部 GMS Readiness 页面的 QA 草稿链接把域名换成官网推出来的,不保证已上线** | 未验证 |
| https://developer.paypal.com/docs/multiparty/reports/ | 多方报表(PYT、FDR 等),PSP Path 文档里引用,Embedded Path 如有报表也可参考 | 未读取 |

GMS Readiness 页面(2026-12-17)里写明这份开发者文档还是 **IN-PROGRESS,目标在 GA 前完成**,"沙箱负面测试用例"也还没有写进开发者文档。所以官方站点上 API 部分可能还不完整。

## 2. Embedded Path 是什么

- **定位:** Partner 在自己网站里控制商户接入和支付的外观,PayPal 在后台跑 KYC、风控和合规。商户不管接多少个 Partner,**只需要一个 PayPal 账号**。内部称它是 PayPal 对平台型 Partner 最新、也是优先推荐的方案。
- **为什么有它:** Connected Path 里 Partner 对体验没有控制权;Managed Path 里 Partner 要承担所有拒付、争议和欺诈损失,PayPal 也失去与商户的直接关系。Embedded Path 介于二者之间。

| | Connected Path | Managed Path | Embedded Path |
|---|---|---|---|
| 谁管理 | PayPal | Partner | PayPal 和 Partner |
| 品牌 | PayPal 品牌 | Partner 白标 | 灰标(联合品牌) |
| 接入 UI | 商户跳转到 PayPal.com | Partner 完全自己做、自己托管 | PayPal 的 UI,嵌入 Partner 网站 |
| 商户账号 | 商户自己的 PayPal 账号 | NLM 账号,挂在 Partner 下 | 一个 PayPal 账号,链接到每个 Partner 专属的子账号 |
| 争议/欺诈责任 | PayPal | Partner | PayPal("作为服务"提供给商户) |
| 商户关系 | PayPal | Partner | 共有:Partner 控制体验,PayPal 保留关系 |

- **两种集成形态:**
  - **SDK 形态:** Partner 在自己的页面加一段脚本,把 PayPal 的接入组件(micro-frontends:KYC 表单、绑银行账号、风控检查、服务开关)加载到 Partner 的后台。商户全程不离开 Partner 网站。
  - **API-only 形态:** Partner 后端服务器到服务器调用 PayPal 的 REST API(Account Entities API),自己做界面。**这是 Playbook 描述的形态。** 内部标签里区分 `product-embedded-path-api-only`(如 Nexi、Wix)和 `product-embedded-path-sdk-and-api`(如 Shopware、PrestaShop)。
- **还有个 Partner 管理门户:** 可以看已接入的商户,开关服务(如卡处理、Pay Later),看表现。

### 2.1 Hub & Spoke 账号模型(最关键的概念)

- **Hub = 商户的主业务账号(Primary Business Account):** 商户唯一可登录的账号,身份和 KYC 都在这里。
- **Spoke = Partner Delegated Merchant Account(PDMA):** PayPal 为这个商户、针对某一个 Partner 创建的子账号。有自己的账号 ID,行为像普通商户账号,但链接回 Hub。一个商户有几个 Partner 就有几个 Spoke,各自独立(交易、报表、已开通的能力)。
- 商户已有 PayPal 账号时,它自己成为(或保持为)Hub,新建一个 Spoke 链接过去。

| 能力 | 控制在 |
|---|---|
| KYC | Hub(PayPal) |
| 风控(欺诈、争议规则) | Hub(PayPal;Partner 可选择承担) |
| 资金和余额 | Spoke |
| 支付服务(3DS、Vault、重试) | Spoke |
| 服务(争议、报表) | Spoke |
| 定价和外汇 | Spoke |

### 2.2 两种集成模型(USET 里的 account management type)

| | LINKED_HYBRID | STANDALONE_HYBRID |
|---|---|---|
| Spoke(PDMA) | 每个 Partner 一个,用 Hub 的数据初始化 | 每个 Partner 一个,独立创建 |
| Hub | 用已有的;没有则新建一个可登录的商户账号 | 不创建 |
| 商户能否登录 PayPal | 能(通过 Hub) | 不能 |
| 预期的责任主体 | **PAYPAL** | **PARTNER** |

- 另外两种组合(LINKED + PARTNER、STANDALONE + PAYPAL)"不预期出现",但 **USET 不会自动填默认值,也不校验**,责任主体必须显式设置。是否允许例外、是否在后续阶段强制,文档里还是开放问题。

---

## 3. 业务流程(Flow)

### 3.1 API-only 形态:商户接入

1. **Partner 先在 PayPal 侧完成设置**(账号、USET、scope、ELMO,见第 5 节)。
2. Partner 后端用 client credentials 拿 OAuth token。
3. 对每个商户调用 `POST /v1/customer/account-entities`,创建 Spoke 账号,提交主授权用户(PAU)和企业实体信息,必须带商户已接受 `PAYPAL_EMBEDDED_SELLER_ACCOUNT_AGREEMENT` 的记录。
4. PayPal **异步**做身份核验。Partner 监听 Webhook:
   - `ACCOUNT-CREATED`:账号已创建,拿到 account_id。
   - `CAPABILITY-UPDATED`:能力是否已激活,或需要补资料。
   - `REQUIREMENTS-UPDATED`:PayPal 需要更多数据或文件。
   - 收到后用 `GET /v1/customer/account-entities/{id}` 看完整状态(能力、要求、拒绝原因)。
5. 有能力显示 `NEED_DATA`:读 `requirements` → 向商户收集 → `PATCH` 提交 → 调 **Verification API** 通知 PayPal 重新评估。**忘了调 Verification 账号不会重新评估。**
6. 添加利益相关人(受益所有人、高管、授权代表),独立增删改。
7. 配置打款(绑定的银行账号、频率、速度)和结算描述符,查余额。
8. 能力变成 `ACTIVE` 后,商户即可交易。

### 3.2 SDK 形态:商户接入(来自 Setup 页面,偏测试环境)

- Partner 在门户里集成 PayPal Onboarding SDK。商户有两个选项:
  - **Connect Flow("Set up faster and easier"):** 用已有的 Business(Hub)账号登录,关联生成 Spoke。
  - **Create Flow("Add info on your own"):** 新建 Hub 和 Spoke。
- Create 流程大致是:商户建 PayPal 业务账号(Hub)→ 同意创建 Spoke → 跳回 Partner 网站 → 选业务类型 → 填主授权用户(PAU)信息 → 填 Spoke 的企业信息 → 如用 Auto Debit,继续绑银行并确认。
- 绑银行账号并确认后才能用 VAS 功能。

### 3.3 能力(Capabilities)和状态

| 能力 | 说明 |
|---|---|
| `PAY_WITH_PAYPAL` | 接收 PayPal 付款 |
| `APPLE_PAY` | Apple Pay |
| `GOOGLE_PAY` | Google Pay |
| `CUSTOM_CARD_PROCESSING` | 直接卡支付 |

| 状态 | 含义 | Partner 动作 |
|---|---|---|
| `ACTIVE` | 可以用 | 无 |
| `NEED_DATA` | 要补数据或文件 | 看 `requirements`,收集,PATCH 提交,调 Verification |
| `BLOCKED` | 被暂停 | 看 requirements,可能要合规整改 |

每个能力还可能带 `limits`(类型、单位、值、剩余值)、`requirement_ids`、`grace_periods`。

### 3.4 责任和风险

- **PayPal 责任(LINKED_HYBRID 预期):** KYC、风控、争议和欺诈由 PayPal 承担,"作为服务"提供给商户。
- **Partner 责任(STANDALONE_HYBRID 预期):** Partner 承担责任。风控侧有"Partner Liability Model",在 USET 为每个 Partner 记录责任模型(有"Branded 责任模型"和"Unbranded 责任模型"之分,细节在 ⏳ 页面里)。
- 因为责任主体 USET 不强制,**务必在配置时显式核对**。

---

## 4. 集成文档(Partner 侧要做什么)

### 4.1 API 模块(API-only)

| 模块 | 路径 | 用途 |
|---|---|---|
| Account Entities | `/v1/customer/account-entities` | 创建、查询、更新商户账号 |
| Stakeholders | `/v1/customer/account-entities/{id}/stakeholders` | 增删改查受益所有人和高管 |
| Bank Accounts | `/v1/customer/account-entities/{id}/bank-accounts` | 查询已绑银行账号 |
| Account Settings | `/v1/customer/account-entities/{id}/account-settings` | 打款设置、结算描述符 |
| Balances | `/v1/customer/account-entities/{id}/balances` | 查余额(可用、保留金、冻结) |
| Merchants Balance | `/v1/customer/merchants/balance` | 用 auth assertion 查商户余额 |
| Verification | **端点待确认** | 触发账号或利益相关人重新核验,返回 202 |

完整端点列表:`POST/GET/PATCH` account-entities;`POST/GET/PATCH/DELETE` stakeholders;`GET` bank-accounts、balances、account-settings;`PATCH` account-settings。

### 4.2 认证

- **OAuth 2.0:** `POST /v1/oauth2/token`,`grant_type=client_credentials`,Basic 认证(client_id:secret)。
- **`PayPal-Auth-Assertion`(JWT):** Partner 代表某个商户调用时每个请求都要带。无签名的 JWT:头 `{"alg":"none"}`,载荷 `{"iss":"<partner_client_id>","payer_id":"<merchant_payer_id>"}`,两段 Base64 加点。
- **所需 scope:**
  - `https://uri.paypal.com/services/account-entities/readwrite`
  - `https://uri.paypal.com/services/account-entities/read`
  - `https://uri.paypal.com/services/customer/merchant/balance/read`
  - `https://uri.paypal.com/services/wallet/bank-accounts/read`
- **通用请求头:** `Content-Type: application/json`、`Authorization: Bearer ...`、`PayPal-Auth-Assertion`、`PayPal-Request-Id`(POST 必须,做幂等)。
- **环境:** Sandbox `https://api-m.sandbox.paypal.com`,Live `https://api-m.paypal.com`。

### 4.3 创建账号的必填字段

- **账号:** `legal_country_code`(必填)、`external_id`(必填,Partner 自己的 ID,最长 111)、`organization`(可选,层级路径,最长 127)。
- **主授权用户 PAU:** 法定姓名、居住地址(至少 address_line_1、admin_area_2、country_code)、证件(类型、号码、签发国)必填;出生日期、邮箱等可选。
- **企业实体:** 注册地址和企业证件必填;类型、名称、MCC、网站、预计月销售额等可选。
- **协议:** `PAYPAL_EMBEDDED_SELLER_ACCOUNT_AGREEMENT` 和接受时间。
- 响应 `201`,返回 13 位的 PayPal account `id`(payer ID),证件号会被脱敏。

### 4.4 利益相关人(Stakeholders)

- 创建必填:姓名、居住地址、出生日期、证件。
- 可选:`role_codes`(`OWNER`、`COMPANY_EXECUTIVE`、`AUTHORIZED_REPRESENTATIVE`)、邮箱、职业、国籍、持股比例。
- PATCH 用 JSON Patch(RFC 6902),支持 `add` 和 `replace`。全部成功返回 `204`,部分失败返回 `200` 加 `failed_operations` 数组(含 op、path、field、issue、description)。

### 4.5 打款设置(`PATCH .../account-settings`)

| 字段 | 说明 |
|---|---|
| `financial_instrument_id` | 目标银行账号 ID |
| `frequency` | `DAILY` / `WEEKLY` / `MONTHLY` |
| `anchor_day` | 周:1(周一)到 7;月:1–31 |
| `delay_days` | ISO 8601 时长,0–30 天 |
| `enabled` | 打款是否开启 |
| `payout_speed` | `STANDARD` / `NEXT_DAY` / `INSTANT` |
| `reason` | 仅 Partner 在 replace 时传:`CUSTOMER_INITIATED`、`BANK_BLOCKED`、`PAYOUT_RETURN_BY_BANK`、`CAPABILITY_STATUS_CHANGED` |

- 结算描述符:`/payouts/statement_descriptor`,名称最长 22 个字符,仅大写字母、数字和空格;`dynamic_suffix=true` 时 PayPal 取前 8 位并加系统后缀。
- 余额类型:`AVAILABLE`、`FIXED_RESERVES`、`ROLLING_RESERVES`、`REMAINING_RECOUPMENT_BALANCE`、`PROGRESSIVE_KYC_HOLD`;可选 `view=latest|reconciled`。

### 4.6 Webhook

| 事件 | 触发 | 建议 |
|---|---|---|
| `CUSTOMER.ACCOUNT-ENTITIES.ACCOUNT-CREATED` | 账号创建 | GET 账号 |
| `...ACCOUNT-UPDATED` | 账号资料变化 | GET 账号;`actor` 区分 `CUSTOMER` 或 `PAYPAL` |
| `...CAPABILITY-UPDATED` | 能力状态变化 | GET 账号 |
| `...REQUIREMENTS-UPDATED` | 新增数据或文件要求 | GET 账号看 requirements |
| `...ACCOUNT-LIMITS` | 接近或超过能力阈值 | GET 账号;`state` 为 `THRESHOLD_APPROACHED` 或 `THRESHOLD_BREACHED` |
| `...ACCOUNT-SETTINGS-UPDATED` | 打款或账号设置变化 | GET account-settings;子事件含 PAYOUTS、NEGATIVE_PAYOUTS、ROLLING_RESERVE、FIXED_RESERVE、RELEASE_AMOUNT |
| `...STAKEHOLDERS.CREATED/UPDATED/REMOVED` | 利益相关人变化 | UPDATED 时 GET 账号 |
| `...BANK-ACCOUNTS.CREATED/UPDATED/REMOVED` | 银行账号变化 | - |

- 载荷里的 `application_context.event_context`:`ACTION`(Partner 要处理,如收集数据)或 `INFO`(仅通知)。

### 4.7 HTTP 状态码和错误处理

`200` 成功;`201` 创建;`204` 更新成功无响应体;`400` 参数缺失或无效;`401` token 无效或过期;`403` Partner 无权操作该商户;`404` ID 或路径无效;`422` 校验失败;`500` PayPal 内部错误,退避重试。

---

## 5. Partner 账号配置

> 本节主要来自 "Partner and Merchant accounts Setup for Embedded Path Monetization"(**2025-08,针对 QA/stage 环境**)。Live 环境的实际步骤要和 PayPal 的 SE/IE 确认。页面里的内部工具地址我没有抄进来。

### 5.1 步骤(SDK 形态 / USET)

1. **创建 Partner 账号:** 用内部工具生成,会得到三组凭证(API Caller、组织邮箱、财务账号),后面几步都要用。
2. **在 USET(又叫 SEAL / Partner Settings)里建 Channel Partner:**
   - 进入 USET/SEAL 的 guided 流程(可把环境切到 msmaster)→ "Create new setup for a new partner"。
   - 选 **Hybrid Path**,再选具体模型(如 "Partner Settlement + full stack")。
   - 填 Partner 名称、BN Code、账号信息;填 Partner 后台的 Return URL;品牌素材可选。
   - 用第一步的组织信息设置 **Org**:邮箱、自定义标签(业务线,无需选国家),**记下 org path**。
   - 选择 **Seller Countries**。
   - 用第三组凭证设置 **Financial Account**:邮箱、银行、主币种。
3. **在 SMT 工具里补 scope(必须):** Application Management → 输入 Partner client ID → Scope Config 页,添加:`PPVerified`、`PPAccountType`、`PPPayerid`、`READ_RISK_ASSESSMENT`、`PPBusinessName`、`PPBusinessAddress`、`PPBusinessState`、`PPBusinessCity`、`PPBusinessPostalCode`、`PPBusinessCountry`、`PPBusinessPhone`、`PPBusinessEmail`、`PPBusinessWebsiteURL`、`PPBusinessCategory`、`PPTAXIdentifier`、`PPBusinessRegistrationInfo`、`PPBusinessOwners`、`PARTNER_SDK`。scope 必须先配在 client ID 上,才能传给 connect 流程。
4. **Redirect URI:** 在 Profile 页的 Return URL 填各环境的 `.../unifiedonboarding/redirect-entry`(Sandbox、Production、Stage 各自不同)。
5. **Meta Data 页的设置:**
   - `ALLOW_UNCONFIRMED_EMAIL = Y`,否则 LIPP 页面不加载,会跳到 `/signin` 报"邮箱未确认"。
   - `CONSENT_CONTENT_TEMPLATE` 和 `CONSENT_LAYOUT_TEMPLATE` 都设为 `consent_group_revamped`,否则显示默认授权页而不是 EP 的授权页。
6. **ELMO:** 把 Partner 的 client ID 加入对应环境的 ELMO 实验(stage 与 sandbox 各有一个实验编号,负责人见原页面)。
7. **Channel_initiated_billing 和 Amex Opt Blue:** 用 Postman 集合开启。**要用 Vault 交易或 AMEX 卡必须做。**
8. **Auto Debit 设置(必须):** 在 USET 登录 Partner 账号 → Organisations 页选该 org → 开启 org 的报表 → Seller Settings 里修改商户接入设置为 Auto Debit。

### 5.2 API-only 形态要做的

- 从 PayPal 获取 Partner 的 client ID 和 secret,配好 OAuth scope(见 4.2)。
- 搭 Webhook 接收地址,订阅所有 `CUSTOMER.ACCOUNT-ENTITIES.*` 事件。
- Partner 账号作为"父账号"(Hub 侧),由 PayPal 在 Partner 设置阶段配置。
- 在 USET 里显式设置**集成模型**(LINKED_HYBRID 或 STANDALONE_HYBRID)和**责任主体**。

---

## 6. 联调和上线检查清单

**阶段 1:准备**
- [ ] 拿到 Partner client ID 和 secret;配置所需 scope
- [ ] 搭 Webhook 接收端并订阅所有账号事件
- [ ] 验证 OAuth token 的获取和刷新

**阶段 2:账号接入**
- [ ] 实现创建账号(`POST account-entities`),处理 `ACCOUNT-CREATED`
- [ ] 实现 `GET` 账号,读取能力和要求
- [ ] 处理 `CAPABILITY-UPDATED`、`REQUIREMENTS-UPDATED`
- [ ] 为 `NEED_DATA` 做数据收集流程
- [ ] 实现 `PATCH` 做数据更正,并**接入 Verification API 触发重新核验**

**阶段 3:利益相关人**
- [ ] 实现增删改查,处理三个 Webhook

**阶段 4:服务和配置**
- [ ] 银行账号查询、打款设置、余额监控
- [ ] 处理设置更新、限额、银行账号 Webhook

**阶段 5:测试和上线**
- [ ] 端到端:创建账号 → 能力激活 → 打款设置
- [ ] 测试 Webhook 的送达和重试
- [ ] 测试 400/401/403/404/422 以及 PATCH 部分成功的场景
- [ ] 用 `PayPal-Request-Id` 验证幂等
- [ ] 申请生产凭证,配置生产 Webhook,先用少量商户试运行

**GMS 就绪度(PayPal 内部要求)。** 上线前要有:方案概述(SPD)、集成指南(商户结算版和 Partner 结算版两份)、IWT、Postman 集合、SE-IE 交接文档(FSS)、能力清单、上线后支持指南、监控与告警、负面测试用例等。GA 门槛看的是**接入成功率和交易授权成功率**,以及未关闭的 P2 工单数量。

---

## 7. 沙箱测试要点

- 测试用例里用到的测试数据特征(来自各国 E2E 用例):企业名含 `APPROVED`、主授权用户名含 `UNBRNDEN` 可以让接入通过。
- 创建流程里的 SSN/ITIN 在测试环境可以填任意号码,电话号码也可随意。
- 中途看到报错页时点 retry,不需要从头开始。
- 示例项目:内部有一个 NextJS 的 Partner 应用示例仓库(在 "Test Embedded Path" 页面里)。
- 沙箱里"接入、打款等不顺利路径"的测试用例还没写进开发者文档。

---

## 8. 联系渠道

- 文档里没有找到 Embedded Path 专用的 Slack 渠道。PSP Path 的内部频道**不要默认套用到这里**。
- 通用的 PPCP Partner 支持:`#ppcp-partners-livesupport` / `ppcp-partners-livesupport@paypal.com`(来自 PPCP Partners All 页面)。
- GMS 就绪度页面里的角色:Product Manager、TAM、SE、IE、PSM(在页面里有负责人姓名,没有统一联系渠道)。
- 建议找你们的 SE/IE 或 TAM 确认实际对接人。

---

## 9. 需要注意的冲突和未确认信息

- **官方文档没有核对。** 见文件开头的说明。第 1.1 节里 Account Entities API 的官方链接是推出来的,可能还没上线。
- **API 版可能还在试点阶段。** GMS Readiness 页面(2026-12-17)里大量条目标着 "Before Pilot / Before GA",GA 标准和监控还在进行。你要接入的时间点上,API-only 形态是否已 GA,需要找 PM 或 SE 确认。
- **Verification API 的端点没有确定**,Playbook 自己标注了 "to be confirmed"。不要凭这份文档写死。
- **配置页面是 2025-08 的,且偏 QA/stage 环境。** 其中 ELMO 实验编号、工具地址都是测试环境的;Live 环境的步骤可能有变。
- **集成指南分"商户结算"和"Partner 结算"两版。** GMS Readiness 页面列了两份集成指南(Merchant Settlement、Partner Settlement),我没能读(在 SharePoint)。你的 Partner 属于哪种结算方式,会影响配置(Setup 页面里选的是 "Partner Settlement + full stack")。
- **责任主体不强制。** USET 不校验集成模型和责任主体的匹配,需要人工核对。
- **和 PSP Path 的关系:** PSP Path 文档里说 Embedded API 是 PSP 简化 KYC、白标、减少商户摩擦的"未来方案";但 Checkout 空间里有人对"Embedded Path 能否解决垂直 SaaS/四方模型的缺口"表示怀疑。这是内部观点,仅供参考。
- **未读页面里可能有更新的内容。** 特别是时序图页、MAM v4 设计页、能力对比表、Pilot to GA 计划,上线前建议读一遍。
