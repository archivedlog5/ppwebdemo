# 后端设计 — Braintree Web SDK + PayPal JS v5 Vaulted Payments(纯 Vault)

> 日期：2026-09-04 · 文件：`src/routes/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase.js`
> 路由：`/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase`（GET）+ `/braintree/server-sdk/api/websdk-jsv5-paypal-vault-without-purchase/vault`（POST）
> 参考：`apps/demo-hub/docs/design/braintree/2026-06-11-design-be-braintree-dropin-ui.md` + `2026-08-20-design-be-dropin-vault-without-purchase.md`（模板）

## 1. 路由清单

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase` | 生成 clientToken（无 merchantAccountId）→ 渲染 EJS 视图 |
| POST | `/braintree/server-sdk/api/websdk-jsv5-paypal-vault-without-purchase/vault` | nonce + customerId → find-first customer → `paymentMethod.create` → 返回 paymentMethod JSON |

挂载方式（`app.js` server-sdk 块，onetime 两行之后）：

```js
app.use(btSdk, require('./routes/braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase'))
```

## 2. 为什么不用工厂（`createBraintreeRoute`）

`_factory.js` 只提供 **transaction** POST（`/api/<key>/transaction`，强制 amount + `transaction.sale`）。本 demo 无交易、无金额，POST 语义是 `/vault`（`paymentMethod.create` + customer find-first），因此**自定义路由**，结构参照 `dropin-vault-without-purchase.js`（同款 vault 存储逻辑）+ `websdk-jsv5-paypal-onetime.js` 的命名与 GET 渲染风格。

与 factory 的差异：

| 项 | factory（onetime 等） | 本 demo（自定义） |
|----|----------------------|-------------------|
| POST 端点 | `/api/<key>/transaction` | `/api/<key>/vault` |
| 业务调用 | `gateway.transaction.sale` | `gateway.paymentMethod.create` |
| amount/currency | 必填/选择 | **不存在** |
| clientTokenOptions | 按币种选 merchantAccountId | 无（纯默认 clientToken） |
| customer 管理 | 无 | find-first demo customer |

## 3. 常量文件（`src/config/bt-constants.js`）

服务端常量全部来自 bt-constants（BT-1 规则，路由整体 `const C = require(...)`）：

| 常量 | 用途 |
|------|------|
| `BILLING_FIRST_NAME` / `BILLING_LAST_NAME` / `BILLING_EMAIL` / `BILLING_PHONE` / `BILLING_STREET_ADDRESS` / `BILLING_EXTENDED_ADDRESS` / `BILLING_LOCALITY` / `BILLING_REGION` / `BILLING_POSTAL_CODE` / `BILLING_COUNTRY_CODE` | 新建 customer 的默认资料 |
| `COUNTRY_DIAL_MAP` | 国家 → 国际区号映射（internationalPhone） |
| `PAYPAL_DESC` / `PAYPAL_FIELD` | （预留）vault 后续扣款类 demo 的 `options.paypal` 用；本 demo 的 paymentMethod.create 用不到，不引用 |

> 说明：本 demo **不引用** `TAX_AMOUNT` / `LINE_ITEM_*` / `DESCRIPTOR_*` / `SHIPPING_METHOD` 等交易相关常量——无交易即无这些字段。

## 4. 环境变量

| 变量 | 用途 |
|------|------|
| `BRAINTREE_US_MERCHANT_ID` / `BRAINTREE_US_PUBLIC_KEY` / `BRAINTREE_US_PRIVATE_KEY` | US 区域网关凭据（`_config.js` 懒加载） |

**无需新增任何 env：**

- 无 merchantAccountId 逻辑（无币种；vault 存储不需要交易 merchant account）
- PayPal JS SDK 的 client-id 由 `loadPayPalSDK` 动态注入（Braintree 自动取关联 PayPal 账户）——不需要 `BRAINTREE_US_PAYPAL_CLIENT_ID`（direct-load 变体才需要）

## 5. GET handler

```js
router.get("/websdk-jsv5-paypal-vault-without-purchase", async (req, res) => {
  try {
    const gateway = getGateway();
    // 无 customerId / 无 merchantAccountId（F5 同 dropin-vault-without-purchase：演示始终全新录入）
    const { clientToken } = await gateway.clientToken.generate({});
    const product = getProduct(PROVIDER, SDK_VERSION, PRODUCT_KEY);
    res.render("braintree/server-sdk/websdk-jsv5-paypal-vault-without-purchase", {
      title: product?.displayName ?? PRODUCT_KEY,
      provider: PROVIDER,
      sdkVersion: SDK_VERSION,
      currentProductKey: PRODUCT_KEY,
      currentSdkVersion: SDK_VERSION,
      sidebarProducts: getProviderProducts(PROVIDER),
      showSidebar: true,
      clientToken,
    });
  } catch (err) {
    console.error(`[braintree/${PRODUCT_KEY}] GET error:`, err.message);
    res.status(500).send("Failed to load demo: " + err.message);
  }
});
```

视图变量与 onetime 一致，**无** `defaultAmount` / `currency`。EJS 用 `window.DEMO = { clientToken, urls.vault }` 注入前端。

## 6. POST handler（`/api/<key>/vault`）

### 请求体

```json
{
  "nonce":        "tokenize 返回的 payment method nonce（必填）",
  "customerId":   "demo-cust-<suffix>（必填；find-first 目标）",
  "paymentType":  "payload.type（恒为 PayPalAccount）",
  "payerEmail":   "payload.details.email（可选）",
  "payerPhone":   "payload.details.phone（可选）",
  "payerCountry": "payload.details.countryCode（可选）"
}
```

### 处理逻辑（参照 dropin-vault-without-purchase，PayPal 专属裁剪）

```js
// 1. 校验
if (!nonce) return res.status(400).json({ error: "nonce required" });
if (!customerId) return res.status(400).json({ error: "customerId required" });

// 2. find-first customer
let customerExists = false;
try { await gateway.customer.find(customerId); customerExists = true; } catch (e) { customerExists = false; }

if (!customerExists) {
  const customerParams = {
    id: customerId,
    firstName: C.BILLING_FIRST_NAME,
    lastName:  C.BILLING_LAST_NAME,
    email:     C.BILLING_EMAIL,
    internationalPhone: {
      countryCode:    C.COUNTRY_DIAL_MAP[C.BILLING_COUNTRY_CODE] || "1",
      nationalNumber: C.BILLING_PHONE,
    },
  };
  // 买家联系方式回传（BT-6，仅新建客户时应用）—— PayPal 弹窗里买家真实信息覆盖默认常量
  if (paymentType === "PayPalAccount") {
    if (payerEmail) customerParams.email = payerEmail;
    if (payerPhone) {
      const dialCode = C.COUNTRY_DIAL_MAP[payerCountry] || "1";
      customerParams.internationalPhone = { countryCode: dialCode, nationalNumber: payerPhone };
    }
  }
  const cr = await gateway.customer.create(customerParams);
  if (!cr.success) return res.status(400).json({ error: cr.message });
}

// 3. paymentMethod.create（PayPal 分支：无 verifyCard —— CARD_BACKED_TYPES 之外，无 3DS）
const pmParams = {
  customerId,
  paymentMethodNonce: nonce,
  deviceData,                       // 前端不采集 → undefined（本 demo 无交易，官方不要求）
  options: { makeDefault: true },   // 同一 customer 多账号时最新为默认
  // PayPal 不传 billingAddress / verificationMerchantAccountId / verifyCard
};
console.log(`[${PRODUCT_KEY}] paymentMethod.create params:`, JSON.stringify(pmParams, null, 2));

const result = await gateway.paymentMethod.create(pmParams);
if (!result.success) return res.status(400).json({ error: result.message });

// 4. 响应
const pm = result.paymentMethod;
res.json({ token: pm.token, customerId, paymentType, paymentMethod: pm });
```

### paymentType 对应表

| payload.type | verifyCard | options | 备注 |
|--------------|-----------|---------|------|
| `PayPalAccount` | ❌ | `makeDefault: true` | vault flow 唯一产出；无 3DS、无卡校验 |

（无 CreditCard / ApplePayCard / AndroidPayCard 分支 —— PayPal 按钮只产生 PayPalAccount nonce。card-backed 的 verifyCard/verificationMerchantAccountId/billingAddress 逻辑来自 dropin 模板，本 demo 直接裁剪掉。）

## 7. POST 响应

成功：

```json
{
  "token":       "pm-xxxx（Vault 中的 payment method token）",
  "customerId":  "demo-cust-00002",
  "paymentType": "PayPalAccount",
  "paymentMethod": { "...完整 paymentMethod 对象（含 PayPal details、imageUrl 等）..." }
}
```

失败：`400 { error }`（缺 nonce/customerId、customer 创建失败、paymentMethod.create 网关拒绝）或 `500 { error }`（服务端异常）。前端据 `data.error` 展示错误并复位。

## 8. merchantAccountId / 币种逻辑

**无。** 与 onetime 的 BT-2 规则（按币种选 merchantAccountId 并保持 clientToken 与 sale 一致）对比：

- clientToken 纯默认生成（不带 merchantAccountId）
- `paymentMethod.create` 不需要 merchant account（vault 存储与交易 merchant account 无关；未来「从 Vault 扣款」demo 的 `transaction.sale` 才需要，届时 clientToken 也不涉及——sale 时用 `paymentMethodToken` + amount + merchantAccountId）
- PayPal vault 授权本身无金额/币种概念（官方 currency presentment N/A），后端彻底无 currency 分支

## 9. 3DS / 卡校验对后端的影响

**无。** PayPal 支付无 3DS；PayPalAccount 不进 CARD_BACKED_TYPES，不做 verifyCard，不产生 verification 对象。

## 10. 成功标准（后端）

- [ ] GET 正常渲染视图（无 amount/currency 变量），clientToken 为纯默认生成
- [ ] POST 用沙盒 PayPal vault nonce → `paymentMethod.create` 成功 → 返回 token + customerId
- [ ] 新 customerId → 自动 `customer.create`（默认常量 + BT-6 买家联系方式覆盖），响应 customerId 可复现
- [ ] 已存在 customerId → 直接挂载第二个 payment method（makeDefault 切到最新）
- [ ] 同一 PayPal nonce 重复提交 → 网关报错正确回传（400 + message），前端友好提示
- [ ] 缺 nonce / customerId → 400 明确错误
- [ ] 控制台打印 paymentMethod.create 前后 params/result（探针规范）
