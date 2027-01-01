# demo-hub — Test Cases

---

## PayPal JSSDK v5 Standalone Buttons + ACDC（2026-12-21）

> 路由：`/paypal/jssdk-v5/buttons`（现有 4 按钮 + 第 5 区块 ACDC CardFields）· CN 账户 · **代码完成，仅做过 `node --check` / 路由列表 / EJS render 校验**；浏览器实测待用户执行
> 设计：`docs/superpowers/specs/2026-12-21-paypal-jssdk-v5-buttons-acdc-design.md` · 计划：`docs/superpowers/plans/2026-12-21-paypal-jssdk-v5-buttons-acdc.md`

| ID | 用例 | 操作步骤 | 期望结果 | 状态 |
|----|------|----------|----------|------|
| BA1 | 页面渲染 | 打开 `/paypal/jssdk-v5/buttons` | 4 个按钮正常渲染 + ACDC 第 5 区块出现（3DS / Name on Card / Number / Expiry / CVV / Pay Now / 测试卡提示）；DevTools 无报错 | ⏳ 待用户实测 |
| BA2 | CardFields 加载 | 等待页面加载，观察卡号/有效期/CVV 容器 | 托管字段渲染可输入；聚焦有 `.focused` 边框；输入卡号 console 输出 `[ACDC] Card type: ...` 与字段校验边框 | ⏳ 待用户实测 |
| BA3 | 卡支付成功 | 测试卡 `4032030176760800` + 任意未来日期 + 任意 CVV，点 Pay Now | `#result` 显示 `✓ Payment captured · Order: <id>`；服务端 capture 返回 `purchase_units[0].payments.captures[0].status === 'COMPLETED'` | ⏳ 待用户实测 |
| BA4 | 3DS SCA_ALWAYS | 3DS 下拉切 `SCA_ALWAYS`，再次卡支付 | 弹出 3DS；onApprove 按 `liabilityShift` 走 capture 或 GET order 解析 `enrollment_status/authentication_status`，提示与 acdc demo 一致 | ⏳ 待用户实测 |
| BA5 | 3DS 取消 | 上一步 3DS 弹窗中关闭/取消 | 显示 `3D Secure cancelled — payment not completed.`；Pay Now 按钮恢复可点 | ⏳ 待用户实测 |
| BA6 | 非法金额 | 金额清空或输入非法值，点 Pay Now | `#amount-error` 提示，不发起建单；Pay Now 保持可点 | ⏳ 待用户实测 |
| BA7 | 原 4 按钮回归 | 依次点击 PayPal / PayLater / BCDC / Venmo（按沙盒条件） | 渲染与支付/capture 流程不受影响（SDK URL 合并 card-fields 无副作用） | ⏳ 待用户实测 |
| BA8 | acdc demo 回归 | 打开 `/paypal/jssdk-v5/acdc` 走一遍卡支付 | 原 acdc 页面正常，无改动影响 | ⏳ 待用户实测 |

---

## PayPal JSSDK v5 Webhook Listener & Display（2026-11-04）

> 路由：`/paypal/jssdk-v5/webhook-listener`（POST）· `/paypal/jssdk-v5/webhook-display`（GET）· 数据文件 `apps/demo-hub/data/webhooks/webhooks.jsonl`
> **代码完成，仅做过 `node --check` 与 `path.resolve` 校验**；真实 PayPal webhook 端到端待用户实测
> 修复记录见 `docs/debug-log.md` 2026-11-04（raw body 被 `express.json()` 抢先解析 / `PROJECT_ROOT` off-by-one）

| ID | 用例 | 操作步骤 | 期望结果 | 状态 |
|----|------|----------|----------|------|
| WHL1 | 接收 webhook | PayPal Developer Dashboard 发送测试事件，或真实支付触发 | 日志打印 `Webhook ID: WH-xxx, Event: PAYMENT.CAPTURE.COMPLETED`；不出现 `[object Object]`；进程不崩 | ⏳ 待用户实测 |
| WHL2 | 签名验证成功 | 同上，`.env` 的 `WEBHOOK_ID` 与 Dashboard 订阅一致 | 日志 `Verification: SUCCESS`；jsonl 记录 `verification.status = "SUCCESS"` | ⏳ 待用户实测 |
| WHL3 | 签名验证失败 | 临时把 `WEBHOOK_ID` 改成错误值后触发 | `Verification: FAILURE` + 错误详情；HTTP 仍返回 200；进程不崩 | ⏳ 待用户实测 |
| WHL4 | 落盘路径 | 触发 webhook 后查看 `apps/demo-hub/data/webhooks/` | 追加写入 `/opt/node/ppwebdemo/apps/demo-hub/data/webhooks/webhooks.jsonl`（不是 `/opt/node/apps/...`） | ⏳ 待用户实测 |
| WHL5 | 缺 `paypal-*` 头 | `curl -X POST .../webhook-listener -H "Content-Type: application/json" -d '{"id":"WH-test","event_type":"TEST"}'` | `FAILURE — Missing required PayPal headers`；200；进程不崩 | ⏳ 待用户实测 |
| WHL6 | 缺 `WEBHOOK_ID` | 临时清空 `.env` 的 `WEBHOOK_ID` 后触发 | `FAILURE — WEBHOOK_ID not configured in .env`；200；记录照常写入 | ⏳ 待用户实测 |
| WHD1 | 列表渲染 | 访问 `/paypal/jssdk-v5/webhook-display` | 按时间倒序展示：event_type / received_at / SUCCESS·FAILURE 徽标 / Webhook ID | ⏳ 待用户实测 |
| WHD2 | 详情展开 | 点击某条的 `View full payload` | 展开完整 JSON（headers + body + verification） | ⏳ 待用户实测 |
| WHD3 | 空状态 | 临时重命名 jsonl 后访问页面 | 显示 `No webhooks received yet.`，页面不 500 | ⏳ 待用户实测 |
| WHD4 | 历史数据 | 迁移后访问页面 | 旧位置复制来的 6 条记录正常展示（验证 PROJECT_ROOT 已修正） | ⏳ 待用户实测 |
| WHD5 | 响应式 | 窗口缩到 < 640px | `.webhook-item` 不溢出、内容可读 | ⏳ 待用户实测 |

---

## Braintree Web SDK + PayPal JS v5 Returning Customer Experience（回头买家）— websdk-jsv5-paypal-vault-return-buyer（2026-10-20）

> 路由：`/braintree/server-sdk/websdk-jsv5-paypal-vault-return-buyer` · Braintree 沙盒 + PayPal 沙盒买家 `cwenup2025@personal.com` · 固定 Customer ID `demo-cust-00008` · USD/EUR + 金额控件 · 真实扣款 · **代码完成，浏览器实测待用户执行**（用户明确不做自动化测试）
> ⚠️ repo 内第一次验证 PayPal Returning customer experience；R1–R7 均无既有实测结论（见 req §5）。

| ID | 用例 | 操作步骤 | 期望结果 | 状态 |
|----|------|----------|----------|------|
| PVR1 | 页面初始渲染 | 进入 demo | 状态卡显示 `demo-cust-00008` / `cwenup2025@personal.com` / `DFKK3Z9G7P8D4` / ✓ Vaulted PayPal；Currency(USD/EUR) + Amount 控件；只渲染 PayPal 金色按钮 | ⏳ 待用户实测 |
| PVR2 | 完整 returning-buyer 支付 | 点按钮 → 用 `cwenup2025@personal.com` 登录 → **弹窗内出现 Change payment method（R3）** → 可继续或更换资金来源 → 同意 → 回跳 | ✓ + status + transactionId + Payer ID；`#response-data` 展示完整 transaction | ⏳ 待用户实测 |
| PVR3 | **R5** 同一 vaulted 买家 | 支付完成查看 transaction | `transaction.paypal.payerId = DFKK3Z9G7P8D4`；`paymentStatus = SALE_COMPLETED`（以实际字段为准） | ⏳ 待用户实测 |
| PVR4 | **R6** 不重复入库 | 支付后 Control Panel → Vault → Customers → 搜 `demo-cust-00008` | PayPal 支付方式仍为 **1 个**（服务端未传 customer/customerId/storeInVaultOnSuccess） | ⏳ 待用户实测 |
| PVR5 | 取消路径 | 弹窗内取消 | 显示「PayPal payment cancelled」info 提示（非错误样式；本页局部 `.result-msg.info`） | ⏳ 待用户实测 |
| PVR6 | 金额变更 | 修改金额 → 再次支付 | `transaction.amount` 与 `lineItems.unitAmount` 为新金额（createOrder 每次读 DOM） | ⏳ 待用户实测 |
| PVR7 | 币种切换 | USD → EUR（reload） | 按钮正常重新渲染；transaction 走 EUR merchantAccountId（BT-2，R7） | ⏳ 待用户实测 |
| PVR8 | **R1/R2** data-user-id-token | 页面加载后 console 查看 `PayPal SDK script` 探针 | `data-user-id-token` 非空；`window.paypal.version` 可读 | ⏳ 待用户实测 |
| PVR9 | 探针完整性 | console 核对 | `paypalCheckoutInstance` / createPayment opts / onApprove data / tokenizePayload / transaction 全部打印 | ⏳ 待用户实测 |
| PVR10 | 降级：无 vaulted PayPal | 临时用无 vaulted PayPal 的 customer（或移除 BA）打开页面 | 显示警告 + 链接到 `websdk-jsv5-paypal-vault-without-purchase`；按钮仍走普通 one-time；页面不 500 | ⏳ 待用户实测 |
| PVR11 | 降级：customer 不存在 | 临时改 `DEMO_CUSTOMER_ID` 为不存在值打开页面 | 警告显示 `Customer demo-cust-00008 was not found.`；clientToken 不带 customerId；页面不 500 | ⏳ 待用户实测 |
| PVR12 | New Payment 复位 | 支付成功后点击 | 清空结果与 response-data，按钮可再次支付 | ⏳ 待用户实测 |
| PVR13 | 首页卡片 | 重启 demo-hub 后访问首页 | Braintree 分组出现「PayPal Vault (Returning Buyer)」卡片（Supabase 行已存在） | ⏳ 待用户实测 |
| PVR14 | 金额锁定 | 点按钮打开 PayPal 弹窗后，尝试修改 Amount | `#demo-amount` 已 disabled；扣款金额 = 弹窗批准的金额（`pendingAmount`），与 input 后续值无关 | ⏳ 待用户实测 |
| PVR15 | 非法金额 | `POST /api/websdk-jsv5-paypal-vault-return-buyer/transaction` 传 `amount: "0"` / `"abc"` / `-1` | 400 `{ error: "invalid amount" }`；不调用 `transaction.sale`、不静默回落 10.00 | ⏳ 待用户实测 |

**R4（`default=false`）：** 若 PVR2 的 Change payment method 不出现，手动把 `demo-cust-00008` 的 vaulted PayPal 设为 default 后复测；结论回填 `docs/debug-log.md`。

---

## Braintree Web SDK + PayPal JS v5 Checkout with Vault（购买 + 入库）— websdk-jsv5-paypal-vault-with-purchase（2026-09-11）

> 路由：`/braintree/server-sdk/websdk-jsv5-paypal-vault-with-purchase` · Braintree 沙盒 + PayPal 沙盒买家账号 · 默认 Customer ID `demo-cust-00003` · USD/EUR + 金额控件 · 一次流程 = 扣款 + 入库 · **代码完成，浏览器实测待用户执行**（用户明确不做自动化测试）
> ⚠️ **本 demo 是 repo 内第一次真正验证 Checkout with Vault**：`docs/test-cases.md` 中从来没有 `dropin-vault-with-purchase` 章节，R1–R5 均无既有实测结论（见 req §5）。

| ID | 用例 | 操作步骤 | 期望结果 | 状态 |
|----|------|----------|----------|------|
| PVP1 | 页面初始渲染 | 进入 demo | Currency(USD/EUR) + Amount + Customer ID（前缀 `demo-cust-` + 后缀 `00003`）三组控件齐全；PayPal 按钮自动渲染（不传 fundingSource） | ⏳ 待用户实测 |
| PVP2 | 完整 Checkout with Vault | 点按钮 → 沙盒买家登录 → **同意弹窗内 Billing Agreement** → 回跳 | ✓ + status + transactionId + customerId；`#response-data` 展示完整 transaction | ⏳ 待用户实测 |
| PVP3 | **R1** Vault 是否真的生效 | 支付完成后 console 核对 + Control Panel → Vault → Customers → 搜 `demo-cust-00003` | `transaction.paypal.implicitlyVaultedPaymentMethodToken` 有值；该 customer 下出现 PayPal 支付方式 | ⏳ 待用户实测 |
| PVP4 | 取消路径 | 弹窗内取消 | 显示「PayPal payment cancelled」info 提示（非错误样式；本页局部 `.result-msg.info`） | ⏳ 待用户实测 |
| PVP5 | 金额变更 | 修改金额 → 再次支付 | `transaction.amount` 与 `lineItems.unitAmount` 为新金额（createOrder 每次读 DOM，无需重建按钮） | ⏳ 待用户实测 |
| PVP6 | 币种切换 | USD → EUR（reload） | 按钮正常重新渲染；transaction 走 EUR merchantAccountId（BT-2） | ⏳ 待用户实测 |
| PVP7 | 老客户二次支付 | 不改 Customer ID 后缀再支付一次 | 不报 `"Customer ID has already been taken"`（find-first 分流生效）；Vault 中是追加还是复用见 R4 | ⏳ 待用户实测 |
| PVP8 | 新 customer | 换后缀（如 `00004`）再支付 | 服务端自动创建新 customer 并挂载，响应 customerId 可复现 | ⏳ 待用户实测 |
| PVP9 | 买家联系方式回传 | 支付完成查看 transaction | customer.email = 沙盒买家邮箱（BT-6 覆盖）；电话不报 91626（已剥非数字） | ⏳ 待用户实测 |
| PVP10 | 探针 | console 核对 | createPayment opts（`requestBillingAgreement` 是否被接受 = **R2**）、tokenizePayload、transaction（含 `implicitlyVaultedPaymentMethodToken` = **R1**）、`window.paypal.version`（**R5**）齐全 | ⏳ 待用户实测 |
| PVP11 | New Payment 复位 | 支付成功后点击 | 清空结果与 response-data，按钮可再次支付 | ⏳ 待用户实测 |
| PVP12 | 首页卡片 | SQL 已执行后重启 demo-hub 访问首页 | Braintree 分组出现「PayPal Vault (With Purchase)」卡片 | ⏳ 待用户实测 |

**R3 / R4（Control Panel 人工核对）：** ① `storeInVaultOnSuccess` 与隐式 vault 是否产生重复支付方式条目；② 老客户二次支付是追加一条还是复用同一条。结论回填 `docs/debug-log.md`。

---

## Braintree Web SDK + PayPal JS v5 Vaulted Payments（纯 Vault）— websdk-jsv5-paypal-vault-without-purchase（2026-09-11）

> 路由：`/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase` · Braintree 沙盒 + PayPal 沙盒买家账号 · 默认 Customer ID `demo-cust-00002` · 无金额/币种控件、全程无扣款 · **用户人手测全部通过**

| ID | 用例 | 操作步骤 | 期望结果 | 状态 |
|----|------|----------|----------|------|
| PVN1 | 页面初始渲染 | 进入 demo | 无金额/币种控件；Customer ID 前缀 `demo-cust-` + 后缀 `00002`；只渲染 PayPal 金色主按钮 | ✅ |
| PVN2 | 完整 vault | 点按钮 → PayPal 沙盒买家登录 → 同意 Billing Agreement → 回跳 | ✓ Vaulted · PayPalAccount · token + customerId；`#response-data` 展示完整 paymentMethod；Control Panel 该 customer 下出现 PayPalAccount，无任何 transaction | ✅ |
| PVN3 | 取消路径 | 弹窗内取消 | 显示「PayPal vault cancelled」info 提示（非错误样式；本页局部 `.result-msg.info`） | ✅ |
| PVN4 | 同 customer 二次 vault | 不改 Customer ID 再 vault 一次 | 追加第二个 PayPal 支付方式，不报 "Customer ID has already been taken"（find-first 生效，makeDefault 切到最新） | ✅ |
| PVN5 | 新 customer | 换后缀（如 `00003`）再次 vault | 服务端自动创建新 customer 并挂载，响应 customerId 可复现 | ✅ |
| PVN6 | 买家联系方式回传 | vault 完成查看响应 | 新建 customer 的 email = 沙盒买家邮箱（BT-6 覆盖默认常量，仅新建分支） | ✅ |
| PVN7 | 探针 | console 核对 | createPayment opts（`billingAgreementDetails` 参数名坑）、tokenizePayload、paymentMethod 结构齐全；结论见 `docs/debug-log.md` 2026-09-11 条目 | ✅ |
| PVN8 | 首页卡片 | SQL 已执行后重启 demo-hub 访问首页 | Braintree 分组出现「PayPal Vault (No Purchase)」卡片 | ✅ |

---

## Braintree Web SDK + PayPal JS v5 一次性支付 — websdk-jsv5-paypal-onetime（2026-08-26）

> 路由：`/braintree/server-sdk/websdk-jsv5-paypal-onetime` · Braintree 沙盒 + PayPal 沙盒买家账号 · 代码完成，浏览器实测待跑

| ID | 用例 | 操作步骤 | 期望结果 | 状态 |
|----|------|----------|----------|------|
| PO1 | 页面初始渲染 | 进入 demo（或 dropin-ui banner 点 PayPal 链接） | sandbox-card 布局与 dropin-ui 一致；PayPal 按钮自动渲染（不传 fundingSource，沙盒下通常 PayPal 主按钮 + Venmo）；无 3DS toggle、无 Pay Now 按钮；页面文字英文 | ⬜ |
| PO2 | 完整支付流程 | 点 PayPal 按钮 → 沙盒买家账号登录授权 | onApprove → tokenize → POST → ✓ + transactionId + status（settled/settling）；`#response-data` 展示完整 transaction | ⬜ |
| PO3 | 取消路径 | 弹窗内取消 | 显示「PayPal payment cancelled」，无错误样式 | ⬜ |
| PO4 | 金额变更 | 修改金额 → 再次支付 | transaction.amount 与 lineItems.unitAmount 为新金额（createOrder 每次读 DOM，无需重建按钮） | ⬜ |
| PO5 | 币种切换 | USD → EUR（reload） | 按钮正常重新渲染；transaction 走 EUR merchantAccountId | ⬜ |
| PO6 | 买家联系方式回传 | 支付完成查看 transaction | customer.email = 沙盒买家邮箱（BT-6 覆盖默认常量）；options.paypal.description/customField 存在 | ⬜ |
| PO7 | dropin-ui 死链 | dropin-ui 废弃横幅点 PayPal 链接 | 跳转新 demo，不再 404 | ⬜ |
| PO8 | 首页卡片 | 重启 demo-hub 后访问首页 | Braintree 分组出现「PayPal One-Time (JS v5)」卡片 | ⬜ |
| PO9 | New Payment 复位 | 支付成功后点击 | 清空结果与 response-data，按钮可再次支付 | ⬜ |

---

## PayPal Branded/Hosted Apple Pay v6 — applepay-branded-ecm（2026-08-24）

> 路由：`/paypal/jssdk-v6/applepay-branded-ecm` · HK 沙盒账号 · 全链路根因确认见 `docs/debug-log.md`

| ID | 用例 | 操作步骤 | 期望结果 | 状态 |
|----|------|----------|----------|------|
| ABE1 | client-token 端点 | GET `/api/applepay-branded-ecm/client-token` | 200 + `{clientToken}`（HK 账号） | ✅ |
| ABE2 | 资格 + 设备双检查 | 加载页面（Safari + Apple Pay 设备） | `isEligible('basic_apple_pay')` 与 `canMakePayments()` 均通过；官方 `<apple-pay-mark>`+checkout 按钮与客制按钮均渲染 | ✅ |
| ABE3 | create-order body（无 payment_source）| 点击按钮下单 | 弹窗正常进入 Apple Pay sheet，不再显示 "Something went wrong"（根因：曾误带 `payment_source.paypal`，已移除） | ✅ |
| ABE4 | 完整支付流程 | 完成 Apple Pay 授权 | `onApprove` 触发 → capture → `captures[0].status==='COMPLETED'` → 显示成功 | ✅ |
| ABE5 | 账号一致性（HK）| 全链路 client-token/create-order/capture-order | 均用 HK 账号，无 `"C2" is not a valid country code` 报错（根因：CN 账号商户国家码无效，已切 HK） | ✅ |
| ABE6 | `clientMetadataId` | `createInstance` 调用 | 每次加载生成新 `crypto.randomUUID()` 并传入（PDF 推荐参数） | ✅ |
| ABE7 | 取消/错误路径 | 授权中途取消 | `onCancel` → 红色提示 `Payment cancelled.` | ⬜ 待补测 |
| ABE8 | 无效金额 | 金额超出 $1–$30,000 范围 | 提交被 `validateAmount()` 拦截 | ⬜ 待补测 |

---

## Braintree Hosted Fields Vault without Purchase（2026-08-22）

> 路由：`/braintree/server-sdk/hosted-fields-vault-without-purchase` · 默认 Customer ID：`demo-cust-00005` · 无金额 UI、无 Save card 复选框 · 代码完成，浏览器实测待跑

| ID | 用例 | 操作步骤 | 期望结果 | 状态 |
|----|------|----------|----------|------|
| HFVN1 | 页面初始渲染 | 进入 demo | 无金额输入框、无 Save card 复选框；Customer ID 前缀 `demo-cust-` + 后缀 `00005`；主按钮文案 `Save Card` | ⬜ |
| HFVN2 | 新客户 + 有效卡 | 新后缀（如 `hfv01`）+ `4111 1111 1111 1111` | ✓ 响应含 vault `token`、`verification.status='verified'`、`customer: demo-cust-hfv01`；Control Panel 无任何 transaction | ⬜ |
| HFVN3 | 同后缀再提交 | 同一后缀再次提交 | 不报 "Customer ID has already been taken"（走 find-first 已存分支挂新卡） | ⬜ |
| HFVN4 | 验证失败卡 | sandbox processor-decline / CVV-AVS 失败卡 | ✗，显示 `verification.status`（processor_declined / gateway_rejected）+ 原因码；Vault 中无该卡 | ⬜ |
| HFVN5 | 3DS 卡 | 开 3DS + MC `5200000000002151` / Amex `340000000002534` | challenge 完成后 ✓ 入库 | ⬜ |
| HFVN6 | 空后缀 | Customer ID 后缀留空提交 | 后端兜底生成 id，✓ | ⬜ |
| HFVN7 | 币种切换 | USD → EUR（reload） | ✓，`verificationMerchantAccountId` 与 clientToken MID 一致 | ⬜ |

## Braintree Drop-in — Drop-in Auto-submit vs Manual-submit（2026-08-22）

> 路由：`/braintree/server-sdk/dropin-auto-vs-manual` · 需 Sandbox 账号 · 代码完成，浏览器实测待跑

| ID | 用例 | 操作步骤 | 期望结果 | 状态 |
|----|------|----------|----------|------|
| AVM1 | 页面初始渲染 | 进入 demo | 风险横幅 + 共享控件（金额/币种/3DS）+ 左右两栏各一个 Drop-in；右栏 Pay 按钮初始隐藏，左栏 Pay 按钮初始可见但 disabled | ⬜ |
| AVM2 | 右栏选卡 | 右栏选 Credit Card，填卡校验通过 | Pay 按钮出现（`paymentOptionSelected` 判定为 card）；**不自动送**；点 Pay → ✓ 扣款 | ⬜ |
| AVM3 | 右栏选 PayPal/Venmo | 右栏选 PayPal（或 Venmo），完成外部授权流程 | Pay 按钮隐藏；**自动扣款**成功且**只扣一次**（`submitting.auto` 防抖生效） | ⬜ |
| AVM4 | 左栏选 PayPal | 左栏选 PayPal，完成外部授权流程 | 按钮仍亮、**不自动送**；点 Pay → ✓ 扣款成功（探针3：延后取回 nonce 正常） | ⬜ |
| AVM5 | 左栏选卡 | 左栏填卡校验通过 | 点 Pay → ✓ 扣款成功 | ⬜ |
| AVM6 | 金额同步 | 改共享金额 | 两栏 PayPal/钱包金额同步更新（`syncAmount` 对两实例各调一次） | ⬜ |
| AVM7 | 币种切换 | USD↔EUR 切换 | 页面 reload，两栏都用正确 merchantAccountId 生成的 clientToken | ⬜ |
| AVM8 | 3DS 开关 | 打开 3DS，选卡走验证 | 不报错；两实例都重建（`teardownBothAndRecreate`） | ⬜ |
| AVM9 | 栏间隔离 | 一栏成功扣款后 | 该栏按钮隐藏显 reset；另一栏仍可正常操作，互不影响 | ⬜ |
| AVM10（探针1）| `paymentOptionSelected` 取值 | 右栏依次切换卡/PayPal/Venmo/Apple Pay/Google Pay | Console 打印 `[dropin-avm-PROBE] auto paymentOptionSelected`，确认字段名与卡的取值是否为 `'card'`，据此校正 `isCardOption()` | ⬜ |
| AVM11（探针2🔴）| 双 Apple Pay/Google Pay 冲突 | 页面加载两个含 Apple Pay/Google Pay 的 Drop-in 实例 | 确认无初始化冲突/报错；冲突则减配支付方式集，记入 debug-log | ⬜ |
| AVM12（探针5）| 同 clientToken 建两实例 | 页面加载 | 两次 `braintree.dropin.create` 用同一 clientToken 均成功，无报错 | ⬜ |
| AVM13（探针6）| deviceData 隔离 | 两栏各自完成一次支付 | 各自提交的 `deviceData` 对应各自实例的 payload，不混用 | ⬜ |

## Braintree Drop-in Vault — Return Buyer（2026-08-21）

> 路由：`/braintree/server-sdk/dropin-vault-return-buyer` · 默认 Customer ID：`demo-cust-00001` · 需 Sandbox 账号

| ID | 用例 | 操作步骤 | 期望结果 | 状态 |
|----|------|----------|----------|------|
| RB1 | 空状态降级 | 用一个从未 vault 过的 Customer ID 后缀（如 `99999`）访问 | 不报 500；显示空状态提示条；`savedMethodsAvailable=false` | ✅ |
| RB2 | 已存客户回显 | 先用 `dropin-vault-with-purchase` 给 `demo-cust-00001` vault 一张卡（`4111 1111 1111 1111`），再访问本 demo | Drop-in 顶部显示该卡；Pay 按钮初始可点；无空状态提示条 | ✅（经 RB5 自举闭环等效验证）|
| RB3 | 使用已存方式付款 | 接 RB2，选中已存卡 → Pay | ✓ 扣款成功；文案含「used saved method」；`payload.vaulted` 探针打印其值 | ✅（`payload.vaulted === true` 已确认，见 PayPal 实测）|
| RB4 | 新增方式付款（空状态） | 接 RB1，新增一张卡 → Pay | ✓ 扣款成功；文案含「new method (now saved)」 | ✅ |
| RB5 | 自举闭环 | 接 RB4，用同一 Customer ID（如 `demo-cust-99999`）reload | 该新卡出现在已存方式列表，`savedMethodsAvailable=true` | ✅ |
| RB6 | Customer ID 变更 reload | 修改 Customer ID 后缀 → 触发 change 事件 | 页面 reload，URL 带新 `customerId`，token 重新生成 | ✅ |
| RB7 | 币种切换 reload | 切换 Currency 下拉 | 页面 reload，URL 带 `currency` + 原 `customerId`，token 用新 merchantAccountId 重新生成 | ✅ |
| RB8 | PayPal（已存 + 新增）| 分别用已存 PayPal 账号和新增 PayPal 账号走一遍 RB3/RB4 流程 | 均扣款成功；确认 PayPal 已存方式能否在 Drop-in 回显 | ✅ 新增方式 vault 成功 |
| RB9 | Venmo（已存 + 新增）| 同上，Venmo | 均扣款成功；确认 Venmo 已存方式回显情况（可能不支持，记入 debug-log）| ⬜ 无测试条件（暂无 Venmo 测试账号/环境）|
| RB10 | Apple Pay（已存 + 新增）| 同上，Apple Pay | 均扣款成功；确认 Apple Pay 已存方式回显情况（可能不支持，记入 debug-log）| ⬜ 待线上环境补测 |
| RB11 | Google Pay（已存 + 新增）| 同上，Google Pay | 均扣款成功 | ✅ 新增方式 vault 成功；⚠️ 已存方式**不会**回显在 Drop-in（详见 debug-log）|
| RB12 | 重复 vault 检查 | 用同一张卡在 RB4 之后再次查看该 Customer 的 vault 记录 | 确认没有出现同一张卡的重复条目（若重复，需在前端设 `card.vaultCard:false`）| ✅ 无重复 |

### 验收备注

- RB1/RB5：验证 `docs/debug-log.md` 中「find-first 降级路径」与「自举闭环」两条待确认项
- RB3/RB4：验证 `payload.vaulted` 字段是否存在及其语义
- RB8–RB10：验证 `braintree-web-drop-in-customization-v3.md` 中钱包类支付方式不自动 vault 的说明对本 demo 的实际影响

---

## JSSDK v5 Shipping Module（2026-06-23）

> 路由：`/paypal/jssdk-v5/shipping-module` · 默认 merchant: US · 测试账号：`cwenup2@personal.com / 2wsxCDE3`

| ID | 用例 | 操作步骤 | 期望结果 | 状态 |
|----|------|----------|----------|------|
| SM1 | 正常付款（Free Shipping）| US merchant，NY 以外地址，选 Free Shipping，点 PayPal 按钮→完成 | `✓ Captured · USD 105.00`（item 100 + tax 5 + ship 0）| ⬜ |
| SM2 | USPS Priority Shipping | 同上，切换选 USPS Priority | 金额 = 100 + 5 + 7 = 112.00 | ⬜ |
| SM3 | 1-Day Shipping | 选 1-Day Shipping | 金额 = 100 + 5 + 10 = 115.00 | ⬜ |
| SM4 | DC 地址拒绝 | 选择 DC 地址（Washington DC）| callback 返回 422 STATE_ERROR，PayPal 页面提示无法配送 | ⬜ |
| SM5 | NY discount（US merchant）| 选 NY 地址 + US merchant | 金额 = 100 + 5 + 0 - 10 = 95.00；breakdown 含 discount.breakdown[discount_code=SUMMER_SALE] | ⬜ |
| SM6 | NY discount 不触发（CN merchant）| 选 NY 地址 + CN merchant | 金额 = 105.00，无 discount 字段 | ⬜ |
| SM7 | PICKUP_IN_STORE — 选中 | 选 DR US Store，点 PayPal 按钮→approve | onApprove 前端 log 见 `patch-pickup-shipping: {patched:true}`；后端 log 见 PATCH status 204 | ⬜ |
| SM8 | PICKUP_IN_STORE — capture | 接 SM7，capture 完成 | `✓ Captured · USD 105.00`（无运费）；PayPal order 中 shipping.name = S2S DR US Store，address = 350 Fifth Avenue NY | ⬜ |
| SM9 | 非 PICKUP 不 patch | 选 Free Shipping，完成 approve | 前端 log 见 `patch-pickup-shipping: {patched:false, selectedType:"SHIPPING"}` | ⬜ |
| SM10 | SHIPPING_ADDRESS 事件日志 | 在 PayPal review 页切换地址 | 后端 log 见 `── SHIPPING_ADDRESS ──` + 完整 body（无 shipping_option 字段）| ⬜ |
| SM11 | SHIPPING_OPTIONS 事件日志 | 在 PayPal review 页切换运送选项 | 后端 log 见 `── SHIPPING_OPTIONS ──` + body 含 shipping_option.id | ⬜ |
| SM12 | 不订阅 SHIPPING_OPTIONS | 取消勾选 Subscribe SHIPPING_OPTIONS checkbox | callback_events 只含 SHIPPING_ADDRESS；切换选项不触发回调 | ⬜ |
| SM13 | CN merchant 切换 | 下拉切 CN | 用 CN client ID 加载 SDK；NY 地址无 discount；DC 仍拒绝 | ⬜ |
| SM14 | 金额校验 | 输入 0 或非数字 → 点 PayPal 按钮 | 显示 amount-error，按钮不触发 | ⬜ |

### 验收备注

- SM4 DC 拒绝：PayPal review 页选地址为 Washington DC 时页面提示"无法送达该地址"
- SM5 NY discount：callback response 中 `breakdown.discount.value = "10.00"` + `breakdown.discount.breakdown[0].discount_code = "SUMMER_SALE"`
- SM7–SM8 PICKUP_IN_STORE：PATCH 在 onApprove / capture 之间执行，PATCH status 应为 204（PayPal PATCH 成功无 body）

---

## Braintree Hosted Fields（2026-06-18）

> 路由：`/braintree/server-sdk/hosted-fields` · SDK 版本：braintree-web 3.143.0 · 需 Sandbox 账号

| ID | 用例 | 操作步骤 | 期望结果 | 状态 |
|----|------|----------|----------|------|
| T1 | GET 渲染 | `curl http://localhost:3000/braintree/server-sdk/hosted-fields` | 200，含 `hf-number` + `clientToken` | ✅（curl 已验证）|
| T2 | 三字段渲染 | 浏览器打开页面 | 3 个字段为可输入 iframe，Pay 初始 disabled | ⬜ |
| T3 | 聚焦状态 | 点击任意字段 | 字段容器出现绿色边框 + glow；Console 见 `[hf-EVENT] focus` | ⬜ |
| T4 | 8 个事件全打印 | 输入卡号、失焦等 | Console 可见 focus/blur/empty/notEmpty/cardTypeChange/validityChange/inputSubmitRequest/binAvailable | ⬜ |
| T5 | inspect 输出 | 页面加载 + 支付流程 | `[hf-PROBE] client`/`hostedFields`/`dataCollector`/`state`/`tokenizePayload`/`transaction` 均出现 | ⬜ |
| T6 | USD 普通卡（无 3DS）| 卡 `4111 1111 1111 1111`，3DS 关，点 Pay | `✓ <status> · TX: <id>` | ⬜ |
| T7 | EUR 普通卡 | 切 EUR（reload）→ 同卡 | 成功，merchantAccountId 一致（BT-2）| ⬜ |
| T8 | 3DS MC | 开启 3DS，卡 `5200000000002151` | challenge 弹窗 → 通过 → `✓ ...`；Console 见 `[hf-PROBE] verifyCard result` + `[hf-PROBE] 3DS decision` | ⬜ |
| T9 | 字段无效拦截 | 提交前部分字段为空 | Pay 按钮 disabled，提交被 `getState()` 拦截，显示提示文案 | ⬜ |
| T10 | 卡种图标 | 输入 `4`→ VISA / `34`→ AMEX / `5`→ MC | 右侧 SVG 图标随卡种切换；AMEX 时 CVV label 变 CID、placeholder 变 4 位 | ⬜ |
| T11 | reset（New Payment）| 成功后点 New Payment | 字段清空，表单恢复，可再次支付 | ⬜ |
| T12 | 后端日志 | 任意支付 | 终端见 `[hosted-fields] buildTransaction params:` 完整 JSON | ⬜ |
| T13 | tokenize 错误文案 | 空字段或无效卡提交 | 显示对应中文文案（如"请填写卡片信息"/"卡片校验失败"）| ⬜ |
| T14 | 3DS Amex | 开启 3DS，卡 `340000000002534` | 3DS 流程正常 | ⬜ |

### 验收备注

- T2–T14 待浏览器人工验证（`npm run dev:demo-hub` 后打开 `http://localhost:3000/braintree/server-sdk/hosted-fields`）
- T8 3DS verifyCard result 结构以实测 `[hf-PROBE] verifyCard result` 为准，结论记入 `debug-log.md`

---

## JSSDK v6 Google Pay ECM（2026-06-03）

> 路由：`/paypal/jssdk-v6/googlepay-ecm` · 需 Chrome + Google Pay 沙盒钱包卡 · **付款模式：Promise（v5-style），实测无 OR_BIBED_06**

| ID | 用例 | 操作步骤 | 期望结果 | 状态 |
|----|------|----------|----------|------|
| T1 | 官方按钮付款 | Chrome + 沙盒 Google Pay 卡，点官方按钮 | 拉起 sheet → `✓ Payment captured · Order: ...` | ✅ |
| T2 | 客制按钮付款 | 点 `#custom-googlepay-btn` | 同 T1（同一 handler） | ✅ |
| T3 | 无 Google Pay SDK | `window.google.payments` 缺失（脚本被拦） | 显示 "Google Pay SDK is not available"，无未捕获异常 | ⬜ |
| T4 | isReadyToPay false | 设备/账号无 Google Pay | 清 spinner，显示 "not available on this device or account" | ⬜ |
| T5 | 账号不合格 | `isEligible('googlepay')` false | 显示 "not eligible"，不渲染按钮 | ⬜ |
| T6 | 用户取消 | sheet 内取消（statusCode CANCELED） | 静默，无红错，可重试 | ⬜ |
| T7 | 3DS（SCA_ALWAYS）| `#demo-sca`=SCA_ALWAYS → 触发 PAYER_ACTION_REQUIRED | **已知限制（不支持）**：v6 `initiatePayerAction()` 是 void no-op、session 无 `resume()`，3DS 无法完成；显示 3DS 错误。callback 模式也修不了。详见 CLAUDE.md V6-GOOGLEPAY-7 | ⚠️ N/A |
| T8 | capture 非 COMPLETED | 触发非完成态 | `✗ Capture failed · status: ...`，不误报成功 | ⬜ |
| T9 | 货币切换 | 切 `#demo-currency` | reload 带 `?currency=&amount=`，金额保留 | ⬜ |
| T10 | inspect 输出 | 任意流程 | console 可见各对象属性+原型方法（重点 googlePaySession 是否含 initiatePayerAction、confirmOrder 返回形态、formatConfigForPaymentRequest 输出） | ⬜ |
| T11 | create-order curl | `curl POST .../api/googlepay-ecm/create-order`（body `{amount,currency,scaMethod}`）| 返回 `{ orderId }`，body 结构（payment_source.google_pay + shipping + verification.method）= v5；免 Chrome | ⬜ |
| T12 | eligibility 网络错误 | findEligibleMethods 抛错 | `.catch` 捕获，显示 `✗ ...`，不静默失败 | ⬜ |
| T13 | GET order curl | `curl GET .../api/googlepay-ecm/order/<id>` | 返回原始 PayPal order JSON | ⬜ |

### 验收备注

- T1/T2 正常付款（免挑战）已实测通过（Promise 模式，无 OR_BIBED_06）。
- T7 3DS（SCA_ALWAYS）**实测确认为已知限制、不支持**：v6 `googlePaySession.initiatePayerAction()` 无参 + void no-op、session 无 `resume()`；Promise 模式拿不到 auth 结果，callback 模式 confirmOrder 又遇 `ERR_CONNECTION_RESET`（CN→sandbox.paypal.com）。用户拍板：ship Promise 模式，3DS 列为已知限制。详见 CLAUDE.md V6-GOOGLEPAY-7。

---

## JSSDK v6 Apple Pay ECS（2026-06-02）

> 路由：`/paypal/jssdk-v6/applepay-ecs` · 需 Safari + Apple Pay 沙盒钱包卡 · 浏览器非 Safari 时 T5 验证

| ID | 用例 | 操作步骤 | 期望结果 | 状态 |
|----|------|----------|----------|------|
| T1 | 官方按钮付款 | Safari + 沙盒钱包卡，点 `<apple-pay-button>` | 拉起 sheet → 选地址/邮箱/电话/配送方式 → `✓ Payment captured · Order: ...` | ⬜ |
| T2 | 客制按钮付款 | 点 `#custom-applepay-btn` | 同 T1（同一 handler） | ⬜ |
| T3 | 切 shipping method | sheet 内 Standard↔Express | total 实时更新（item + 5 或 item + 10）；最终 create-order 金额 = sheet total | ⬜ |
| T4 | 默认配送 | 不切换，直接付款 | chosenShipping = Standard($5)，total = item + 5 | ⬜ |
| T5 | 非 Safari | Chrome 打开 | 显示 "Apple Pay is not available..."，无未捕获异常 | ⬜ |
| T6 | 无钱包卡 | Safari 但钱包无卡 | 显示 "no cards configured" 类提示 | ⬜ |
| T7 | 账号不合格 | isEligible('applepay') 返回 false | 显示 "not eligible for this account"，不渲染按钮 | ⬜ |
| T8 | 商户验证失败 | validateMerchant 失败（域名未注册等） | abort() + 错误提示，sheet 关闭 | ⬜ |
| T9 | 用户取消 | sheet 内取消 | oncancel log，无红错，可重试 | ⬜ |
| T10 | capture 非 COMPLETED | 触发非完成态 | `✗ Capture failed · status: ...`，completePayment(FAILURE) | ⬜ |
| T11 | 货币切换 | 切 `#demo-currency` | reload 带 `?currency=&amount=`，金额保留 | ⬜ |
| T12 | inspect 输出 | 任意流程 | console 可见各对象属性+原型方法；重点确认 shippingContact / shippingMethod 事件 v6 形态 | ⬜ |
| T13 | create-order curl | `curl POST .../api/applepay-ecs/create-order`（带 shippingContact/shippingAmount） | 返回 `{ orderId }`，body = item+shipping breakdown + apple_pay name/email/phone | ⬜ |
| T14 | eligibility 网络错误 | findEligibleMethods 抛错 | .catch 捕获，显示 `✗ ...`，不静默失败 | ⬜ |
| T15 | shippingMethod identifier 不匹配 | event.shippingMethod.identifier 非 standard/express | fallback SHIPPING_METHODS[0]，不崩溃 | ⬜ |

---

## JSSDK v6 ACDC（2026-06-02）

> 路由：`/paypal/jssdk-v6/acdc` · 测试卡：`4032030176760800` · SCA 默认：`SCA_WHEN_REQUIRED`

| ID | 用例 | 操作步骤 | 期望结果 | 状态 |
|----|------|----------|----------|------|
| T1 | 正常付款 | 有效卡 `4032030176760800` + `SCA_WHEN_REQUIRED` → Pay Now | `✓ Payment captured · Order: ...` | ⬜ |
| T2 | 3DS 成功 | `SCA_ALWAYS` → 填卡 → Pay Now → 完成 3DS 弹窗 | capture 成功，显示 ✓ | ⬜ |
| T3 | 3DS 取消 | `SCA_ALWAYS` → 填卡 → Pay Now → 关闭 3DS 弹窗 | `state==='canceled'`，红色取消提示，Pay 按钮重新可用，可重试 | ⬜ |
| T4 | 卡校验错误 | 错误卡号或过期日期 → Pay Now | `state==='failed'`，显示 `data.message`，不误报成功 | ⬜ |
| T5 | capture 非 COMPLETED | DECLINED 场景卡 → Pay Now | 显示 `✗ Capture failed · status: DECLINED`，不误报成功 | ⬜ |
| T6 | POSSIBLE 直 capture | 触发 3DS 且 client `liabilityShift==='POSSIBLE'` | 不调 GET order，直接 capture；console 可见 `[ACDC] 3DS liabilityShift: POSSIBLE` | ⬜ |
| T7 | GET order 分支 | liabilityShift 非 POSSIBLE/undefined | 调 GET order；console.group 打印完整 authentication_result；按决策表（NO+N/U/B→capture，UNKNOWN→retry，else→decline） | ⬜ |
| T8 | 货币切换 | 切换 `#demo-currency` 下拉 | 页面 reload，URL 带 `?currency=&amount=`，金额保留，字段重新加载 | ⬜ |
| T9 | 资格明确不符 | SDK 返回明确 ineligible 信号 | 显示 "Card Fields not available for this account." | ⬜ |
| T10 | 资格 key 缺失 | eligibility 响应中无 `advanced_cards` key | 防御式：卡域仍正常渲染，可完成付款（不误拦） | ⬜ |
| T11 | 金额校验 | 输入非法金额（字母/0/负数/超 30000） | `#amount-error` 显示错误，Pay 按钮不触发 | ⬜ |
| T12 | 零小数位货币 | 切换 JPY → 输入 `100.50` → blur | 金额自动取整为 `101`，不允许小数 | ⬜ |
| T13 | 调试探查 | 打开 DevTools Console → 加载页面 | console 输出 `[ACDC-PROBE] session` / `numberField` / `expiryField` / `cvvField` 完整对象；可展开查看 API | ⬜ |

### 验收标准

- [ ] 所有 T1–T4 通过（核心支付路径）
- [ ] T7 进入 GET order 分支时，console.group 打印所有 3DS 字段（liability_shift / enrollment_status / authentication_status / cavv / eci_indicator）
- [ ] T8 货币切换后字段重新渲染，无报错
- [ ] T11–T12 金额校验行为正确
- [ ] T13 explore 探查日志完整，可在 DevTools 确认 v6 CardFields 字段对象 API 结构

---

## JSSDK v6 BCDC（2026-06-01）

> 路由：`/paypal/jssdk-v6/bcdc-ecm` / `/paypal/jssdk-v6/bcdc-ecs`

| ID | 用例 | 状态 |
|----|------|------|
| B1 | ECM 正常付款（merchant shipping 预填） | ⬜ |
| B2 | ECS 正常付款（buyer 在 sheet 填地址） | ⬜ |
| B3 | 取消付款（关闭 sheet） | ⬜ |
| B4 | 卡错误（onWarn 可恢复） | ⬜ |

---

## JSSDK v6 Standalone Buttons（2026-06-01）

> 路由：`/paypal/jssdk-v6/buttons`

| ID | 用例 | 状态 |
|----|------|------|
| S1 | PayPal 按钮正常付款 | ⬜ |
| S2 | PayLater 按钮正常付款 | ⬜ |
| S3 | BCDC 按钮正常付款 | ⬜ |
| S4 | Venmo 按钮正常付款 | ⬜ |
| S5 | CN/US 双实例顺序加载，无 NotSupportedError | ⬜ |

---

## JSSDK v6 Venmo ECM/ECS（2026-06-01）

> 路由：`/paypal/jssdk-v6/venmo-ecm` / `/paypal/jssdk-v6/venmo-ecs`

| ID | 用例 | 状态 |
|----|------|------|
| V1 | ECM 正常付款 | ⬜ |
| V2 | ECS 正常付款 | ⬜ |
| V3 | 非 US 环境：isEligible('venmo') false，显示 not eligible | ⬜ |

---

## JSSDK v6 PayPal ECM/ECS（2026-05-30）

> 路由：`/paypal/jssdk-v6/paypal-ecm` / `/paypal/jssdk-v6/paypal-ecs`

| ID | 用例 | 状态 |
|----|------|------|
| P1 | ECM 正常付款（merchant shipping） | ⬜ |
| P2 | ECS 正常付款（buyer 填地址） | ⬜ |
| P3 | 取消付款 | ⬜ |
| P4 | Custom Trigger Button 触发付款 | ⬜ |
| P5 | redirect 模式（presentation mode 切换） | ⬜ |

---

## Braintree Drop-in Vault — No Purchase（2026-08-20）

> 路由：`/braintree/server-sdk/dropin-vault-without-purchase` · API：`POST .../api/dropin-vault-without-purchase/vault` · SDK：Drop-in 1.46.1 · 需 Sandbox 账号
> 特性：**不下单**，仅把支付方式存入 Vault；卡类走 `verifyCard`。Customer ID = `demo-cust-` + 后缀（默认 `00001`）。

| ID | 用例 | 操作步骤 | 期望结果 | 状态 |
|----|------|----------|----------|------|
| VNP1 | GET 渲染 | `curl http://localhost:3000/braintree/server-sdk/dropin-vault-without-purchase` | 200，含 `clientToken`；页面**无金额输入框**，保留币种选择器 | ⬜ |
| VNP2 | Drop-in 渲染 | 浏览器打开页面 | Drop-in 列出 card / PayPal / Venmo / Apple Pay / Google Pay（按 priority）；主按钮 "Vault Payment Method" | ⬜ |
| VNP3 | 新客户 + 信用卡验证成功 | 后缀填新值（如 `90001`），卡 `4111 1111 1111 1111`，3DS 关，点 Vault | `✓ Vaulted · token: … · verified · CVV/AVS · customer: demo-cust-90001 · CreditCard`；后端先 `customer.create` 再 `paymentMethod.create` | ✅（2026-08-20 实测：`demo-cust-00002` + MasterCard `520000...2151`，`verification.status=verified`，token/CVV/AVS 均返回）|
| VNP4 | 卡验证失败不入库 | 用 processor-declined 测试卡（如 `4000111111111115`）→ Vault | `✗ Card verification failed · processor_declined · <code> <text>（未入库）`；`paymentMethod.create` result.success=false，无 token | ⬜ |
| VNP5 | 已存客户二次 vault（find-first）| 用 VNP3 已建的后缀 `90001` 再 vault 另一张卡 | 走 `customer.find` 命中 → 直接 `paymentMethod.create`，**不报 "ID already taken"**；返回新 token | ⬜ |
| VNP6 | verifyCard 结果字段 | 任意卡类成功 vault | `#response-data` 展示 `verification`：`status` / `processorResponseCode` / `processorResponseText` / `cvvResponseCode` / `avs*` | ✅（2026-08-20 实测，字段齐全，`result.paymentMethod.verification` 和顶层 `verification` 都有值）|
| VNP7 | PayPal vault（flow:'vault'）| 选 PayPal → 登录沙盒账号授权 | 入库成功，`paymentType=PayPalAccount`，**无 verification**；banner 显示 token + type | ⬜ |
| VNP8 | Venmo vault | 选 Venmo → 授权 | 入库成功，`paymentType=VenmoAccount`，无 verification（服务端用 nonce 建支付方式，BT 参考文档确认 Venmo 用客户 token 不自动 vault）| ⬜ |
| VNP9 | Apple Pay vault（F1）| Safari + 沙盒钱包卡，选 Apple Pay | 钱包 sheet 用 `type:'pending'` + `VERIFICATION_AMOUNT`（探针试 `'0.00'`）渲染；billingContact 映射到 billingAddress；`verifyCard` 生效；**确认 DPAN 设备令牌能否 vault**，成功则入库、失败记 debug-log | ⬜ |
| VNP10 | Google Pay vault — Google 账户卡（F2）| Chrome + Google 账户卡（PAN_ONLY），选 Google Pay | 入库成功（可用于未来交易 + recurring）；确认 `AndroidPayCard` 是否接受 `verifyCard`，结论记 debug-log | ⬜ |
| VNP11 | Google Pay vault — 设备卡（F2）| Chrome + Android 设备卡（CRYPTOGRAM_3DS），选 Google Pay | 入库成功（**仅**用于 recurring/MIT）；`allowedAuthMethods` 含两类故设备卡也能进流程 | ⬜ |
| VNP12 | PayPal-via-GPay 不可 vault（F2）| Google Pay sheet 内选 PayPal（Google Pay account）| **vault 失败** → 显示友好错误、不入库；结论记 debug-log | ⬜ |
| VNP13 | 3DS + Google Pay（F4）| 开 3DS toggle，选 Google Pay 完成 | 走 3DS 验证**不报错**（之前 drop-in demo 已实测 Google Pay 3DS 可行）；vault 成功 | ⬜ |
| VNP14 | 3DS + Apple Pay（F4）| 开 3DS toggle，选 Apple Pay 完成 | **不报错**（钱包内部跳过 3DS）；vault 正常 | ⬜ |
| VNP15 | 3DS + 信用卡 | 开 3DS toggle，卡 `5200000000002151` | challenge 弹窗 → 通过 → vault 成功；`requestPaymentMethod` 的 `threeDSecure.amount = VERIFICATION_AMOUNT` | ⬜ |
| VNP16 | 币种切换（BT-2）| 切 EUR（reload）→ 同卡 vault | 成功；`clientToken.generate` 与 `paymentMethod.create` 的 `verificationMerchantAccountId` 均用 EUR MAID | ⬜ |
| VNP17 | 缺 nonce 保护 | `curl POST .../vault` body 无 nonce | 400，错误提示，不调 Braintree | ⬜ |
| VNP18 | clientToken 不带 customerId（F5）| 用已 vault 客户后缀重新进页面 | Drop-in **不显示**该客户已存方式（始终全新录入）——符合本 demo 目的，不是 bug | ⬜ |
| VNP19 | Vault Another（reset）| 成功后点 "Vault Another" | 表单恢复，可再次录入；主按钮重现 | ⬜ |
| VNP20 | 探针输出 | DevTools Console 全流程 | 见 `[dropin-vault-noP-PROBE]`：instance / requestPaymentMethod payload / vault result / verification | ⬜ |

### 验收备注

- VNP3–VNP6 为核心路径（新客户建档 + 卡验证 + 结果展示），必须先过。
- VNP9–VNP12 为 **Apple/Google Pay 无购买 vault 探针项**（F1/F2）：官方文档确认两者卡类**都能 vault**，但语义是「为未来 MIT/recurring 存卡」；**PayPal-via-GPay 完全不能 vault**。sandbox 若任一报错，记入 `debug-log.md`，不视为阻塞。
- VNP13–VNP14（F4）：3DS 对 card 和 Google Pay 生效，Apple Pay 内部跳过——三种场景均不应报错。
- 验证失败对象位置以实测为准（`result.paymentMethod.verification` vs `result.verification`），前端两处都取（设计文档风险 7）。
- 探针结论定型后统一写入 `docs/debug-log.md`，探针代码保留。

---

## PayPal Connected Path（connected-v5）（2026-12-29）

> 路由：`/paypal/connected-v5/onboarding`、`/paypal/connected-v5/checkout-cp4`、`/paypal/connected-v5/checkout-cp3` · 文档：`docs/ppintdocs/connected_path/` · 单元测试：`cd apps/demo-hub && npm test`（`test/connected-path.test.js`）
> 前提：`.env` 已填 `PAYPAL_CP_*`；Supabase 已执行 SQL 第 2 节并重启。

### 单元测试（`npm test`，16 用例）

| ID | 用例 | 期望 | 状态 |
|----|------|------|------|
| CP-UT1 | `buildAuthAssertion` | 三段、末尾为点、`iss`/`payer_id` 正确、base64url 无 padding；缺 merchantId 抛错 | ✅ |
| CP-UT2 | `buildPartnerHeaders` | 带 merchantId 有 `PayPal-Auth-Assertion`；不带则没有；含 BN Code、Request-ID | ✅ |
| CP-UT3 | `buildConnectedOrderBody` | CP4 无 payee；CP3 有 `payee.merchant_id`；`paypal` / `paylater` / `bcdc` 带 `payment_source.paypal`（SANDBOX_BUYER 的 name/address/email/phone + experience_context）；`venmo` 不带 payment_source；acdc / applepay / googlepay 的 `payment_source` 正确 | ✅ |
| CP-UT4 | `connected-merchants` | 空 / 非法 JSON 返回 []；upsert 保留 created_at；update 改 status；find 正常 | ✅ |
| CP-UT5 | onboarding 纯函数 | `extractMerchantId` 兼容响应形状；`deriveStatus` 两布尔都 true 才 ready；`buildReferralBody` 固定字段正确 | ✅ |
| CP-UT6 | `reconcileReturnMerchant` | tracking_id 命中已有记录 → 更新 merchant_id；无记录 → 新建 pending；仅 merchantId → 按 merchant_id 匹配；未知 → null | ✅ |

### 页面与接口（本地可验证）

| ID | 用例 | 操作步骤 | 期望结果 | 状态 |
|----|------|----------|----------|------|
| CP1 | 三个页面 GET | `curl` onboarding / checkout-cp4 / checkout-cp3 | 200；onboarding 有「Create Referral Link」；付款页有 `#merchant-select` 和 7 个 radio | ✅（2026-12-29 本地 harness 渲染 200）|
| CP2 | merchants 空列表 | `GET /api/onboarding/merchants`（无数据文件） | `{"merchants":[]}` | ✅ |
| CP3 | create-order 缺参 / 非法 method | POST create-order 无 merchantId 或 `paymentMethod: "bitcoin"` | 400 `merchantId required` / `Invalid paymentMethod` | ✅ |
| CP4 | 商户下拉框分组 | 本地 JSON 放 ready / pending / not_ready 各 1 条，打开付款页 | 占位「请选择商户」；「可收款」组 ready 可选；「未就绪」组置灰不可选，标签 `pending（等待商户授权）` / `not_ready（邮箱未确认 或 暂不可收款）`；未选时 radio 禁用、显示「请先选择商户」 | ⬜ 待浏览器实测 |
| CP5 | 空商户提示 | 无商户数据打开付款页 | 显示「暂无商户，请先到 onboarding 页完成接入」链接（`/paypal/connected-v5/onboarding`） | ⬜ 待浏览器实测 |
| CP6 | 切商户重载 SDK | 选两个 ready 商户切换 | SDK URL 的 `merchant-id` 变化；当前 radio 保持；重新做 `isEligible()` 检查 | ⬜ 待浏览器实测 |
| CP7 | checkout-cp3 页面同构 | 打开 cp3 页 | 7 个 radio + 下拉框；请求走 `/api/checkout-cp3/*` | ⬜ 待浏览器实测 |
| CP8 | Logo URL 资源 | `GET /img/connected-v5-logo.png` | 200，`image/png`（417×134） | ✅（2026-12-29 harness）|
| CP9 | Return URL 页（无参数） | `GET /paypal/connected-v5/onboarding/return` | 200；显示空状态「没有收到 query 参数」 | ✅（2026-12-29 harness）|
| CP9a | Return 页自动更新（tracking_id 命中） | 本地有 pending 记录 `t-1`，访问 `return?tracking_id=t-1&merchantIdInPayPal=ABC123` | 200；query 参数全展示；本地记录 `merchant_id` 更新为 `ABC123`；自动刷新（无凭据时显示刷新失败但记录保留，有凭据时刷新为 ready/not_ready）；「去 Onboarding 页」链接带 `?tracking_id=t-1` | ✅（2026-12-29 harness）|
| CP9b | Return 页匹配 / 新建 / 未匹配 | ① `return?tracking_id=t-new&merchantIdInPayPal=M2`（无记录）② `return?merchantIdInPayPal=ABC123` ③ `return?merchantIdInPayPal=NOPE` | ① 新建 pending 记录（带 merchant_id=M2）② 按 merchant_id 命中 `t-1` ③ 显示「未匹配到本地商户」，不写本地文件 | ✅（2026-12-29 harness）|
| CP10 | Fee Table base URI | `GET /paypal/connected-v5/fee-table` | 200；HTML 说明页：demo 占位费率表（注明非官方）+ Logo/Return/Fee Table 三个 URL 清单 | ✅（2026-12-29 harness）|
| CP11 | partner.js mini-browser 链接 | 打开 onboarding 页 | 页面加载 partner.js；action_url 区有 `data-paypal-button="true"` + `target="PPFrame"` 的「Sign up for PayPal」链接；生成链接后其 href = `<action_url>&displayMode=minibrowser` | ✅ 渲染部分（2026-12-29 harness）；弹窗实测待沙盒 ⬜ |
| CP12 | 切换 radio 复用同一 SDK | 选 ready 商户 → 依次切 PayPal / Pay Later / Venmo / BCDC / ACDC / Apple Pay / Google Pay / 切回 PayPal（CP4、CP3 各一次） | 只为该商户加载 1 次 SDK（`load PayPal SDK (all components)` 日志 1 条）、`window.paypal` 引用不变、每次可见 slot 只有当前支付方式、无 `Bootstrap Error`；不可用的 radio 显示支付方式对应的原因 | ✅（2026-12-29 headless Chrome：CP4 7 个 radio、CP3 PayPal↔Pay Later↔BCDC；Venmo `isEligible=false`、Apple Pay localhost 提示）|
| CP13 | SDK URL 参数 | 选 ready 商户后看 `<script data-cp-sdk>` 的 src | 含 `components=buttons,card-fields,funding-eligibility,applepay,googlepay`、`enable-funding=paylater,credit,venmo`、`buyer-country=US`、`merchant-id=<ready merchant>`、`data-partner-attribution-id=<BN>` | ✅（原参数 2026-12-29 headless Chrome；Credit 参数 2026-12-30 模拟）|
| CP14 | 换商户重载 SDK | 重新选择同一 / 另一商户 | 旧 SDK 先 `__internal_destroy__` 再重载；`typeof paypal.Buttons === 'function'`、组件齐全（Applepay / Buttons / CardFields / Googlepay）、无 Bootstrap Error；slots 清空后只重建当前支付方式 | ✅（2026-12-29 headless Chrome：同商户重选触发重载验证）|

### 沙盒人工验证（需 `.env` 凭据）

| ID | 用例 | 操作步骤 | 期望结果 | 状态 |
|----|------|----------|----------|------|
| CP-OB1 | 生成接入链接 | onboarding 填 tracking_id → Create Referral Link | 显示 action_url；本地 JSON 新增 pending 记录；显示 PayPal-Debug-Id | ⬜ |
| CP-OB2 | 商户授权后查状态 | 打开 action_url 授权 → 回 onboarding 点 Check status（或等 webhook） | 状态变为 ready；记录 merchant_id、products、capabilities | ⬜ |
| CP-OB3 | 未就绪状态 | 商户授权但邮箱未确认 | status=not_ready；下拉框「未就绪」组灰显 `not_ready（邮箱未确认）` | ⬜ |
| CP4-1 | CP4 PayPal | 选 ready 商户 → PayPal radio → 付款 | create→capture 成功，`captures[0].status === 'COMPLETED'`；每个请求带 `PayPal-Auth-Assertion` + BN Code；页面显示 Debug-Id | ⬜ |
| CP4-2 | CP4 BCDC / ACDC | 切 BCDC、ACDC 各自付款 | 走通 create→capture；ACDC 用测试卡 4032030176760800 | ⬜ |
| CP4-3 | CP4 其余 radio | Pay Later / Venmo / Apple Pay / Google Pay | 不可用显示对应 SDK、商户或买家环境原因；可用则正常渲染（Apple Pay 支持原 pp 及选定商户测试域名） | ⬜ |
| CP3-1 | CP3 PayPal / BCDC / ACDC | 同 CP4 流程 | 走通；后端请求体有 `payee.merchant_id`，**没有** `PayPal-Auth-Assertion` 头 | ⬜ |
| CP-PROBE | 探针结论 | 浏览器 Console（`[CP-PROBE]`）+ `docs/debug-log.md` | 记录 merchant-integrations 响应形状、ACDC client token 是否需要、各 radio `isEligible()` 结果 | ⬜ |

### 2026-12-30 付款页回归

| ID | 用例 | 结果 |
|---|---|---|
| CP-UT7 | SDK 网络失败 / namespace 缺失 / 原地重试 / 商户串行加载，含 Credit URL 参数 | ✅ 3 项模拟 |
| CP-UT8 | PayPal / Pay Later / Credit / Venmo / BCDC funding；Credit 独立资格；缺组件/缺 funding/eligibility false/异常/render reject | ✅ 10 项模拟 |
| CP-UT9 | ACDC 缺组件、构造异常、资格不足、资格异常、渲染失败、等待字段、无效表单、正常提交和提交失败恢复 | ✅ 8 项模拟 |
| CP-UT10 | Apple Pay SDK 加载、浏览器/商户资格；Google Pay SDK、商户配置、readiness 及重试 | ✅ 23 项临时模拟 |
| CP-PROBE-ACDC | 部署沙盒 CP3 / CP4 选择 ready 商户再选 ACDC，观察 iframe 与 SDK script 属性 | ✅ 两页均无 `data-client-token` 且卡字段 iframe 已渲染 |
| CP-E2E-20261230 | 最新代码部署后七个 radio 及真实沙盒 create/capture，含 ACDC Token 交易影响 | ⬜ 待真实交易验证 |

`cd apps/demo-hub && npm test` 通过 37/37（原后端 16 项 + 新前端 21 项）；另执行两种钱包临时模拟 23/23，`node --check` 通过。CardFields 渲染观察在修复前部署页面完成，未提交支付。

### Apple Pay 域名 API 测试（2026-12-30）

**验证**：`npm test` 47/47，新增 `test/connected-applepay-domains.test.js` 10 项覆盖三个 Host 的验证文件 HTTP 200 / 字节一致、CP3/CP4 页面、商户映射、GET/POST 请求、API 失败、未就绪商户、注册状态解析。HTTP 回归使用真实本地 Express 路由和模拟 PayPal API，未提交真实域名注册；待 DNS 与反向代理配置、部署后测试 PayPal Sandbox GET/POST 和 Apple Pay 付款。

| ID | 用例 | 期望 |
|---|---|---|
| CP-AP-DNS | 两新域名的 DNS、TLS、origin | 验证文件 HTTP 200、无重定向 |
| CP-AP-API | Merchant 1/2 分别注册查询 | POST 201、GET 200 且各自包含映射的域名 |
| CP-AP-Checkout | 各域名对应商户付款 | Merchant Validation 与 Apple Pay payment sheet 正常 |

### Merchant 域名自动切换回归

- [x] CP3/CP4 从 pp 或另一商户域名切换时保留商户、页面、币种、金额和支付方式（3 项）。
- [x] 同 Host 不重载页面并继续查询 API（1 项）。
- [x] 目标页恢复选中 Merchant 及支付方式（1 项）。

项目测试 52/52；真实 DNS 及线上页面导航待部署验证。

## 商户域名退出与其他 Demo 导航回归

- [x] 两个商户域名取消选择回 pp，保留币种和金额，无 merchantId；pp 空选择不跳转；无效商户回 pp（4 项前端模拟）。
- [x] 两个商户域名无选中商户的 CP3/CP4 页面、其他 PayPal v5/v6 Demo 和 onboarding 请求返回 pp（4 项 HTTP 回归）。
- [x] 项目测试 60/60，部署后实际浏览器导航待复测。

- [x] Apple Pay Check Domain 固定 `page_size=50`，POST 注册 URL 保持原路径，页面显示查询页大小和返回域名数量。

- [x] CP3/CP4 Create Order 的七种支付方式均包含 UUID v4 invoice_id（连续建单不同）及对应的 custom_id。

- [x] CP3/CP4 radio 纵向列表、Venmo 初始隐藏且付款控件位于列表之后；Venmo eligible / ineligible / eligibility 异常、切换商户时重置及不可用时回退 PayPal（3 项新增前端回归）。

- [x] 全部支付方式 eligible、混合 eligible（含 Credit-only）、全部不可用、Apple Pay 浏览器失败；检查后才显示 radio，钱包配置及 CardFields 实例复用（4 项新增前端回归）。

- [x] Unregister Domain 传正确的 merchantId、映射域名、provider_type 和 reason；错误状态及 Debug-Id 透传，未就绪商户拒绝，成功后 GET 刷新为 Not registered（3 项新增测试，PayPal API 使用模拟响应）。

- [x] Create Referral 提取 action token / self ID、base64 字符与缺失链接兼容；JSON 保存最新 referral 后保留 ready 商户；HTTP 创建接口保存两字段、商户列表不返回标识（3 项新增测试）。

- [x] Get Referral Data：使用保存的 URL-encoded ID、HTTP 200 原始响应和 Debug-Id、缺失 ID / 商户 / 上游错误、前端按钮显示与查询结果（3 项新增回归）。真实 Sandbox GET 对 `demo-20251229-001` 返回 200，ID 和 tracking_id 匹配；Debug-Id `f910225e5c6ba`。

- [x] CP3/CP4 放款模式与平台费：订单默认 INSTANT，选择 DELAYED，所有七种支付方式固定费用金额 2，币种跟随订单（默认 2.00 USD）；覆盖 30 种支持币种、零小数币种、币种切换保留放款模式；拒绝无效币种、金额不足和无效模式；GET Order 校验商户、DELAYED 和 completed capture 后使用 Capture ID 发起 Referenced Payout，显示 Debug-Id 与原始响应；同一 capture 重试使用固定 Request-ID。前端 DELAYED capture 后预填 Order ID，用户手动点击放款。86 项本地测试通过，PayPal 请求使用模拟响应，真实沙盒待验证。
