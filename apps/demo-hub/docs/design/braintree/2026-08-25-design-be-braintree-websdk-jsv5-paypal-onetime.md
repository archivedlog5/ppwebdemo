# 后端设计 — Braintree Web SDK + PayPal JS v5 一次性支付

> 日期：2026-08-25 · 文件：`src/routes/braintree/server-sdk/websdk-jsv5-paypal-onetime.js`
> 路由：`/braintree/server-sdk/websdk-jsv5-paypal-onetime`（GET）+ `/braintree/server-sdk/api/websdk-jsv5-paypal-onetime/transaction`（POST）
> 参考：`apps/demo-hub/docs/design/braintree/2026-06-11-design-be-braintree-dropin-ui.md`（模板）

## 1. 路由清单

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/braintree/server-sdk/websdk-jsv5-paypal-onetime` | 生成 clientToken → 渲染 EJS 视图 |
| POST | `/braintree/server-sdk/api/websdk-jsv5-paypal-onetime/transaction` | nonce + amount → `transaction.sale` → 返回结果 JSON |

挂载方式（`app.js` server-sdk 块）：

```js
app.use(btSdk, require('./routes/braintree/server-sdk/websdk-jsv5-paypal-onetime'))
```

## 2. 为什么用工厂（`createBraintreeRoute`）

与所有 braintree server-sdk demo 一致，使用 `_factory.js` 的 `createBraintreeRoute({ productKey, view, buildTransaction, region, extraVars, clientTokenOptions })`。本 demo 需要自定义两个回调：

- `clientTokenOptions(req)`：按币种（`req.query.currency`）选择 merchantAccountId（BT-2 规则，与 clientToken 生成一致）
- `buildTransaction(nonce, amount, extra)`：构造 `transaction.sale` 参数（PayPal 专属配置 + 买家联系方式回传）

无需自定义 `extraVars`（视图变量与工厂默认一致：`clientToken / defaultAmount / currency / ...`）。

## 3. 常量文件（`src/config/bt-constants.js`）

服务端常量全部来自 bt-constants（BT-1 规则，路由整体 `const C = require(...)`）：

| 常量 | 用途 |
|------|------|
| `BILLING_FIRST_NAME` / `BILLING_LAST_NAME` / `BILLING_EMAIL` / `BILLING_PHONE` / `BILLING_STREET_ADDRESS` / `BILLING_EXTENDED_ADDRESS` / `BILLING_LOCALITY` / `BILLING_REGION` / `BILLING_POSTAL_CODE` / `BILLING_COUNTRY_CODE` | `customer` + `billing` 默认账单信息 |
| `SHIPPING_*`（同族） | `shipping` 默认收货信息 |
| `COUNTRY_DIAL_MAP` | 国家 → 国际区号映射（internationalPhone） |
| `TAX_AMOUNT` / `PURCHASE_ORDER_NUMBER` | Level 2 数据（taxAmount / purchaseOrderNumber） |
| `LINE_ITEM_NAME` / `LINE_ITEM_KIND` / `LINE_ITEM_QUANTITY` / `LINE_ITEM_DESCRIPTION` / `LINE_ITEM_PRODUCT_CODE` / `LINE_ITEM_COMMODITY_CODE` / `LINE_ITEM_UNIT_OF_MEASURE` / `LINE_ITEM_URL` | lineItems（unitAmount/totalAmount 动态取 amount） |
| `DESCRIPTOR_NAME` / `DESCRIPTOR_PHONE` / `DESCRIPTOR_URL` | descriptor（商户描述符） |
| `PAYPAL_DESC` / `PAYPAL_FIELD` | `options.paypal.description` / `customField` |
| `SHIPPING_METHOD` | `shipping.shippingMethod` |

## 4. 环境变量

| 变量 | 用途 |
|------|------|
| `BRAINTREE_US_MERCHANT_ID` / `BRAINTREE_US_PUBLIC_KEY` / `BRAINTREE_US_PRIVATE_KEY` | US 区域网关凭据（`_config.js` 懒加载） |
| `BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID` | USD merchantAccountId |
| `BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID` | EUR merchantAccountId |

（与 dropin-ui 完全相同的环境变量集，无需新增。）

## 5. GET handler

工厂默认实现，`clientTokenOptions` 传入：

```js
clientTokenOptions: function (req) {
  var currency = req.query.currency || "USD";
  var mid =
    currency === "EUR"
      ? process.env.BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
      : process.env.BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID;
  return mid ? { merchantAccountId: mid } : {};
},
```

视图变量：工厂注入 `title / provider / sdkVersion / currentProductKey / currentSdkVersion / sidebarProducts / showSidebar / clientToken / defaultAmount / currency`。EJS 用 `window.DEMO = { clientToken, amount, currency, urls }` 注入前端。

## 6. POST handler 与 `buildTransaction`

工厂 POST 端点（`/api/<productKey>/transaction`）负责：验 nonce → `parseFloat(amount)` 校验（<= 0 时回落 `DEFAULT_AMOUNT`）→ `buildTransaction` → `gateway.transaction.sale` → 返回结果。

### `buildTransaction(nonce, amount, extra)` 完整结构

```js
buildTransaction: function (nonce, amount, extra) {
  var paymentType = extra.paymentType || "";
  var currency    = extra.currency    || "USD";

  var params = {
    amount:             amount,
    paymentMethodNonce: nonce,
    deviceData:         extra.deviceData,      // 本 demo 前端不采集，通常 undefined
    merchantAccountId:
      currency === "EUR"
        ? process.env.BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
        : process.env.BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID,
    orderId: "DEMO-BT-" + Date.now(),
    customer: {
      firstName:         C.BILLING_FIRST_NAME,
      lastName:          C.BILLING_LAST_NAME,
      email:             C.BILLING_EMAIL,
      internationalPhone: {
        countryCode:    C.COUNTRY_DIAL_MAP[C.BILLING_COUNTRY_CODE] || "1",
        nationalNumber: C.BILLING_PHONE,
      },
    },
    billing: {
      firstName:         C.BILLING_FIRST_NAME,
      lastName:          C.BILLING_LAST_NAME,
      streetAddress:     C.BILLING_STREET_ADDRESS,
      extendedAddress:   C.BILLING_EXTENDED_ADDRESS,
      locality:          C.BILLING_LOCALITY,
      region:            C.BILLING_REGION,
      postalCode:        C.BILLING_POSTAL_CODE,
      countryCodeAlpha2: C.BILLING_COUNTRY_CODE,
    },
    shipping: {
      firstName:         C.SHIPPING_FIRST_NAME,
      lastName:          C.SHIPPING_LAST_NAME,
      streetAddress:     C.SHIPPING_STREET_ADDRESS,
      extendedAddress:   C.SHIPPING_EXTENDED_ADDRESS,
      locality:          C.SHIPPING_LOCALITY,
      region:            C.SHIPPING_REGION,
      postalCode:        C.SHIPPING_POSTAL_CODE,
      countryCodeAlpha2: C.SHIPPING_COUNTRY_CODE,
      shippingMethod:    C.SHIPPING_METHOD,
      internationalPhone: {
        countryCode:    C.COUNTRY_DIAL_MAP[C.SHIPPING_COUNTRY_CODE] || "1",
        nationalNumber: C.BILLING_PHONE,
      },
    },
    taxAmount:           C.TAX_AMOUNT,
    purchaseOrderNumber: C.PURCHASE_ORDER_NUMBER,
    lineItems: [{
      name:          C.LINE_ITEM_NAME,
      kind:          C.LINE_ITEM_KIND,
      quantity:      C.LINE_ITEM_QUANTITY,
      unitAmount:    amount,       // 动态：与 transaction amount 一致
      totalAmount:   amount,       // quantity(1) × unitAmount
      description:   C.LINE_ITEM_DESCRIPTION,
      productCode:   C.LINE_ITEM_PRODUCT_CODE,
      commodityCode: C.LINE_ITEM_COMMODITY_CODE,
      unitOfMeasure: C.LINE_ITEM_UNIT_OF_MEASURE,
      url:           C.LINE_ITEM_URL,
    }],
    descriptor: {
      name:  C.DESCRIPTOR_NAME,
      phone: C.DESCRIPTOR_PHONE,
      url:   C.DESCRIPTOR_URL,
    },
    options: {
      submitForSettlement: true,
    },
  };

  if (paymentType === "PayPalAccount") {
    params.options.paypal = {
      description: C.PAYPAL_DESC,
      customField: C.PAYPAL_FIELD,
    };
    // 买家联系方式回传（BT-6）：用 PayPal 弹窗里买家真实信息覆盖默认常量
    if (extra.payerEmail) {
      params.customer.email = extra.payerEmail;
    }
    if (extra.payerPhone) {
      var dialCode = C.COUNTRY_DIAL_MAP[extra.payerCountry] || "1";
      var intlPhone = { countryCode: dialCode, nationalNumber: extra.payerPhone };
      params.customer.internationalPhone = intlPhone;
      params.shipping.internationalPhone = intlPhone;
    }
  }

  console.log(
    "[websdk-jsv5-paypal-onetime] buildTransaction params:",
    JSON.stringify(params, null, 2),
  );
  return params;
}
```

### paymentType 对应表

本 demo 只产出一种 payment type：

| payload.type | 服务端处理 |
|--------------|-----------|
| `PayPalAccount` | 加 `options.paypal`；买家联系方式覆盖 customer/shipping |

（无 ApplePayCard / VenmoAccount / 卡分支 —— 一次性 PayPal 按钮只产生 PayPalAccount nonce。）

## 7. POST 响应

成功（工厂默认）：

```json
{
  "transactionId": "tx-id",
  "status": "settled | settling | authorized | ...",
  "paymentInstrumentType": "paypal_account",
  "transaction": { "...完整 transaction 对象..." }
}
```

失败：`400 { error: result.message }`（网关拒绝）或 `500 { error }`（服务端异常）。前端据 `data.error` 展示错误并复位。

## 8. merchantAccountId 选择原理（BT-2）

- **clientTokenOptions**（GET）：币种 = EUR → EUR merchantAccountId，否则 USD → 生成带对应 merchantAccountId 的 clientToken
- **buildTransaction**（POST）：同样按 `extra.currency` 选择，与 clientToken 一致，避免「clientToken 是 USD 的、sale 却走 EUR」的网关错误
- 币种切换 → 前端 reload `?currency=&amount=` → 新 clientToken → 新 merchantAccountId

## 9. 3DS 对后端的影响

**无**。PayPal 支付无 3DS 流程（与 dropin-ui 的卡 3DS 分支不同），buildTransaction 无需 3DS 相关参数。

## 10. 成功标准（后端）

- [ ] GET 正常渲染视图，clientToken 含正确 merchantAccountId（EUR/USD 可验证）
- [ ] POST 用沙盒 PayPal nonce → `transaction.sale` 成功 → 返回 COMPLETED/settling 状态
- [ ] `options.paypal.description/customField` 出现在 transaction 中
- [ ] 传 `payerEmail` 时 `customer.email` 被覆盖为买家真实邮箱
- [ ] 金额/币种正确路由到对应 merchantAccountId
- [ ] 无 nonce → 400；非法金额 → 回落默认 10.00
