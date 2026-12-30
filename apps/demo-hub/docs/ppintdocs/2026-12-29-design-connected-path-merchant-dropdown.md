# 设计（补充）：付款页商户下拉框

日期：2026-12-29 · 关联：`2026-12-25-req-connected-path-demo.md`、`2026-12-25-design-connected-path-demo.md` §3 / §4

## 决定

付款页（`checkout-cp4`、`checkout-cp3`，共用 `public/js/paypal/connected-v5/checkout.js`）顶部的商户下拉框：

- 列出本地 `data/connected-merchants.json` 里的**所有**商户（不只看 ready）。
- 用原生 `<select>` + `<optgroup>` 分组：
  - **可收款**：`status = ready`
  - **未就绪**：`pending`、`not_ready` —— `<option disabled>`，浏览器自带置灰、不可选中
- 选项文字：`{tracking_id} · {标签}`：
  - ready → `ready`
  - pending → `pending（等待商户授权）`
  - not_ready → `not_ready（邮箱未确认）`（`primary_email_confirmed = false`）；否则 `not_ready（暂不可收款）`
- 组内按 `created_at` 倒序（最新接入的排最上面）。
- 初始为占位项「请选择商户」，不自动选中；未选择时付款区只显示「请先选择商户」，不加载 SDK。
- 选中 ready 商户后：加载 SDK（`merchant-id=<merchant_id>`），渲染当前选中的 radio（默认 PayPal）。
- 切换商户：销毁并重载 SDK，按新商户重新做各 radio 的 eligibility 检查（`isEligible()`），保持当前 radio 选项不变。
- 商户列表为空：占位项 + 提示「暂无商户，请先到 onboarding 页完成接入」并附 `/paypal/connected-v5/onboarding` 链接。
- 数据来源：`GET /paypal/connected-v5/api/onboarding/merchants`（设计 §4 已有），页面加载时拉取一次；刷新页面即反映最新状态。

## 理由与取舍

- 采用"分组 + `<option disabled>` 置灰"，放弃"可选但选中后提示"：`pending` 商户没有 `merchant_id`，SDK 无法加载；置灰后选中项必然是 ready 商户，付款区不需要为半就绪状态加分支。
- 原生控件零额外 CSS/JS，符合 demo-hub 极简风格；全部列出但未就绪置灰，演示时能看到 pending / not_ready 的存在与原因。

## 对现有设计的影响

- 只落在前端 `checkout.js` 的下拉渲染与选择逻辑；后端 `onboarding/merchants` 按原设计返回全部商户即可。无需新增 API，不改 JSON 结构，不改 SQL。
- CP4 / CP3 共用该逻辑；差异仍只在后端（`PayPal-Auth-Assertion` vs `payee.merchant_id`）。
- 状态：已随 connected-v5 实现（2026-12-29，`public/js/paypal/connected-v5/checkout.js`）。
- 原设计 §3 中「商户下拉框（仅 status=ready）」一行已被本文件取代。

## 2026-12-30 补充

商户快速切换时按顺序加载 PayPal SDK，并忽略已经离开商户的异步结果。失败清除加载状态并提供 `Retry SDK loading`；成功或首次选中后仍按每个支付方式各自的资格检查渲染（详见 `2026-12-25-design-connected-path-demo.md`）。

## Apple Pay domain probe（2026-12-30）

选择商户后自动查询测试域名，首个 tracking ID 对应 `cpmerchant1.cwen5.com`，后续测试商户对应 `cpmerchant2.cwen5.com`。CP3/CP4 共用 Check Domain / Register Domain，选择商户自动进入对应域名，保留付款页和金额、币种、支付方式；目标页面自动选中商户并查询注册状态。Open checkout 仍可使用。

取消选择（Select a merchant）时保留 CP3/CP4、币种与金额并返回 `pp.cwen5.com`，URL 不带 `merchantId`；商户域名仅保留已选商户的 CP3/CP4 Checkout、Connected-v5 API 和静态资源，访问其他 PayPal Demo 或无商户 Checkout 时重定向至 `pp.cwen5.com`，主页仍走 `demo.cwen5.com`。
