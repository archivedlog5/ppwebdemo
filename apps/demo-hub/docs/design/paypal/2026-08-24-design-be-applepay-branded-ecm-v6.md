# Design (BE) — PayPal JSSDK v6 Branded / Hosted Apple Pay (`applepay-branded-ecm`)

- 日期：2026-08-24
- Provider / SDK / product_key：`paypal` / `jssdk-v6` / `applepay-branded-ecm`
- URL：`/paypal/jssdk-v6/applepay-branded-ecm`
- 前端设计：见 `2026-08-24-design-fe-applepay-branded-ecm-v6.md`
- 权威参考：`docs/reference/paypal/Jsv6-Basic Apple Pay — Integration Guide v1.0-240826-131233.pdf`

> ⚠️ 本文档由 Opus 撰写（只写 markdown）。实现代码须由非 Opus 模型（如 Sonnet）执行。SQL 以代码块给出，不落 `.sql` 文件。

---

## 1. 账号决策（关键前提）

**统一用 CN 账号**（与 `paypal-ecm` create-order 一致）。SDK 初始化（client token）账号必须与 create-order 账号一致，否则 capture 必失败。用户已确认此决策。

后果：现有 `config/paypal.js` 只有 `getUSClientToken`，需新增对称的 CN 版本（见第 2 节）。

---

## 2. `config/paypal.js` 新增 `getCNClientToken`（唯一改动，不动现有函数）

现有 `getUSClientToken` 用 US 账号 + `domains[]`。Branded Apple Pay 由 PayPal 托管域名，**无需 domains**（PDF FAQ）。新增：

```js
// 仿 getUSClientToken，但用 CN 账号；Branded Apple Pay 无需 domains
async function getCNClientToken({ intent } = {}) {
  const clientId     = process.env.PAYPAL_CN_CLIENT_ID
  const clientSecret = process.env.PAYPAL_CN_CLIENT_SECRET
  const params = { grant_type: 'client_credentials', response_type: 'client_token' }
  if (intent) params.intent = intent           // 本 demo 传 'sdk_init'
  const body = new URLSearchParams(params).toString()
  const res = await fetch(`${API}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${clientId}:${clientSecret}`).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`PayPal CN client token failed (${res.status}): ${text}`)
  }
  const data = await res.json()
  return data.access_token                       // PayPal 把 client_token 放在 access_token 字段
}
// 加入 module.exports：{ ..., getCNClientToken }
```
> 不缓存（每次页面加载调一次，与 `getUSClientToken` 一致）。凭证从 `.env` 读，绝不 hardcode。

---

## 3. 路由端点（自定义路由，非工厂）

文件：`routes/paypal/jssdk-v6/applepay-branded-ecm.js`。结构复刻 `applepay-ecm.js`（CN 账号），差异见下。

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/applepay-branded-ecm` | 渲染视图；注入 `supportedCurrencies` / `currency` / `defaultAmount` / `sandboxShipping`（复刻 applepay-ecm.js 的 GET handler；**不注入 clientId**） |
| GET | `/api/applepay-branded-ecm/client-token` | `getCNClientToken({ intent: 'sdk_init' })` → `res.json({ clientToken })`，失败 500 |
| POST | `/api/applepay-branded-ecm/create-order` | 复用 paypal-ecm body（见第 4 节）→ `res.json({ orderId: order.id })`（V6-1 小写 d） |
| POST | `/api/applepay-branded-ecm/capture-order` | 读 `{ orderId }`（小写 d）→ capture → `res.json(data)` |

挂载（`src/app.js` v6 块）：
```js
app.use(v6, require('./routes/paypal/jssdk-v6/applepay-branded-ecm'))
```

---

## 4. create-order body（逐字复用 paypal-ecm，账号 = CN）

与 `paypal-ecm.js` 的 `buildBody(amount, currency)` 完全一致：

```js
{
  intent: C.INTENT.CAPTURE,
  payment_source: {
    paypal: { ...C.SANDBOX_BUYER, experience_context: C.EXPERIENCE_CONTEXT },
  },
  purchase_units: [{
    reference_id: C.DEMO_REFERENCE_ID,
    description:  C.DEMO_DESCRIPTION,
    invoice_id:   `INV-${Date.now()}`,
    custom_id:    C.DEMO_CUSTOM_ID,
    soft_descriptor: C.DEMO_SOFT_DESCRIPTOR,
    amount: { currency_code: currency, value: val, breakdown: { item_total: { currency_code: currency, value: val } } },
    items:  [{ ...C.DEMO_ITEM, unit_amount: { currency_code: currency, value: val } }],
    shipping: C.SANDBOX_SHIPPING,
  }],
}
```

后端实现细节：
- 零小数位货币：`val = C.isZeroDecimal(currency) ? String(Math.round(parseFloat(amount))) : parseFloat(amount).toFixed(2)`（V6-7）
- create-order 前 `C.validateAmount(amount, currency)`，无效返回 400
- 币种白名单 `resolveCurrency`（同 applepay-ecm.js）
- token 用 `getCNToken()`，header 用 `getHeaders(token)`
- `!r.ok` 时返回 `res.status(r.status).json({ error: order.message, details: order })`

> PDF 示例 body 极简（仅 `intent + purchase_units.amount`）。按需求 4 用 paypal-ecm 完整 body（含 `payment_source.paypal` + SANDBOX_BUYER），不冲突——Orders v2 均接受这些字段，PDF 仅硬性要求 `intent: CAPTURE`。

---

## 5. capture 判定（规则 13 / V6-APPLEPAY-5）

capture-order 端点返回原始 data；前端只认 `purchase_units[0].payments.captures[0].status === 'COMPLETED'`。非 COMPLETED（DECLINED / PENDING）显示错误。后端 `!r.ok` 时透传 `{ error, details }`。本 demo 无 vault，不需要额外提取 vault 字段。

---

## 6. Supabase 数据（`demohub.products` INSERT）

> SQL 由非 Opus 会话在 Supabase SQL Editor 执行。执行前先跑：
> `SELECT product_key, sort_order FROM demohub.products WHERE provider='paypal' AND sdk_version='jssdk-v6' ORDER BY sort_order;`
> `sort_order` 取 **v6 组内最大值 + 1**（不要凭空猜测数字——历史各 v6 demo 均遵循此约定）。

```sql
INSERT INTO demohub.products
  (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES
  ('paypal', 'jssdk-v6', 'applepay-branded-ecm',
   'Apple Pay (Branded / Hosted)',
   'PayPal-hosted Apple Pay popup — no Apple SDK, no domain registration',
   true, <v6 组内最大 sort_order + 1>);
-- 唯一约束 UNIQUE(provider, sdk_version, product_key)。若已存在则改用：
-- ON CONFLICT (provider, sdk_version, product_key) DO UPDATE
--   SET display_name = EXCLUDED.display_name,
--       description  = EXCLUDED.description,
--       enabled      = EXCLUDED.enabled,
--       sort_order   = EXCLUDED.sort_order;
```

- 配置变更后需**重启 demo-hub** 生效（启动时读入内存 Map）
- 颜色登记：`sdk_version = 'jssdk-v6'` 已在 `DESIGN.md` 登记，无需新增色档
- 无 schema 变更（仅数据行 INSERT），故不单列 `design-db` 文档

---

## 7. 涉及文件清单（实现阶段，供非 Opus 会话）

**新增：**
- `apps/demo-hub/src/routes/paypal/jssdk-v6/applepay-branded-ecm.js`
- `apps/demo-hub/src/views/paypal/jssdk-v6/applepay-branded-ecm.ejs`（详见 fe 文档）
- `apps/demo-hub/src/public/js/paypal/jssdk-v6/applepay-branded-ecm.js`（详见 fe 文档）

**修改（最小改动）：**
- `apps/demo-hub/src/config/paypal.js` — 新增 `getCNClientToken()` + 加入 exports
- `apps/demo-hub/src/app.js` — 挂载路由

**数据（手动执行）：** Supabase `demohub.products` INSERT（第 6 节）

**不触碰：** 现有 `applepay-ecm.{js,ejs}` 及其 JS。

---

## 8. 后端风险与已知限制

1. **client token 账号一致性**：client-token 与 create-order 必须都用 CN，否则 capture 失败——已在设计中统一。
2. **CN 账号资格**：CN 沙盒可能未开通 Basic Apple Pay，`intent=sdk_init` 的 client token 仍可取得，但前端 `isEligible('basic_apple_pay')` 会返回 false（前端侧处理，见 fe 文档）。属实验 demo 预期风险。
3. **`intent=sdk_init` 兼容性**：若 CN 账号该 intent 被拒，回退为不带 intent 的 client token，记 `docs/debug-log.md`。

---

## 9. 决策记录（用户已确认）

- 完全独立新 demo，不改现有 applepay-ecm ✓
- PayPal 托管 Apple Pay（hosted popup），不加载 Apple SDK，无域名注册 ✓
- 忽略 v5 材料，只做 v6 ✓
- ~~认证用 clientToken（忽略 clientMetadataId），CN 账号（新增 `getCNClientToken`）~~ → 见第 10 节，实测后修正为 HK 账号 + 采纳 clientMetadataId
- ~~create-order 用 paypal-ecm 的 body（`payment_source.paypal` + SANDBOX_BUYER）~~ → 见第 10 节，实测后修正为移除 `payment_source`
- product_key = **`applepay-branded-ecm`** ✓

---

## 10. 实测后更新（2026-08-24，已确认，详见 `docs/debug-log.md`）

浏览器实测走通完整支付流程后，第 1/4 节的原始决策被以下两点修正取代（用户已确认，"这回可以正常拉起 paymentsheet 了"）：

### 10.1 create-order body：移除 `payment_source.paypal`

第 4 节的 body **不成立**。`createBasicApplePayOneTimePaymentSession()` 的托管会话会在弹窗内自动附加 `apple_pay` 的 payment source；后端 body 里若还带着从 `paypal-ecm`（direct 集成）照抄的 `payment_source.paypal` 字段，PayPal 托管弹窗会直接显示通用错误页 "Something went wrong"，不进入 Apple Pay sheet。

**修正后的 body**（`routes/paypal/jssdk-v6/applepay-branded-ecm.js`）：只保留 `intent` / `purchase_units`（reference_id、description、invoice_id、custom_id、soft_descriptor、amount、items、shipping），**不含任何 `payment_source`**（与 PDF 参考代码的 bare body 一致）。

### 10.2 账号：CN → HK

CN 沙盒商户账号的商户国家在 PayPal 侧解析出无效 ISO 国家码 `"C2"`，传入 Apple `ApplePaySession` 构造函数时被 Apple 校验逻辑拒绝（`TypeError: "C2" is not a valid country code`，抛出于 PayPal 托管的 `apple-pay.bundle.js` 内部）。这是 CN 沙盒账号商户配置问题，不是本 demo 代码 bug。

后端认证账号从 CN 换成用户专门为本 demo 新申请的 **HK 沙盒账号**。`config/paypal.js` 新增 `getHKToken()` / `getHKClientToken()`（结构与 `getCNToken`/`getCNClientToken` 对称，`getHKClientToken` 保留 `domains[]`）；`applepay-branded-ecm.js` 全链路（GET client-token / POST create-order / POST capture-order）统一改用 HK 账号（第 2/3/4 节中所有 `getCNClientToken`/`getCNToken` 引用均替换为 HK 版本）。`.env` 新增 HK 沙盒账号凭证。

### 10.3 增强：补 `clientMetadataId`（非 bug，官方推荐参数）

按 PDF Step 3 "Recommended" 指引，第 4/9 节「忽略 `clientMetadataId`」的决策撤销：`onPayPalWebSdkLoaded()` 每次页面加载生成一次 `crypto.randomUUID()`，作为 `clientMetadataId` 传入 `paypal.createInstance({ clientToken, clientMetadataId, ... })`。

**影响文件（补充第 7 节文件清单）：**
- `src/routes/paypal/jssdk-v6/applepay-branded-ecm.js`（body 移除 payment_source；认证账号改 HK）
- `src/config/paypal.js`（新增 `getHKToken` / `getHKClientToken`）
- `.env`（新增 HK 沙盒账号凭证）
- `src/public/js/paypal/jssdk-v6/applepay-branded-ecm.js`（`onPayPalWebSdkLoaded()` 加 `clientMetadataId`）
