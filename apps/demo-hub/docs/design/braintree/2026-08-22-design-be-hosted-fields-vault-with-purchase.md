# 设计（后端）— Braintree Hosted Fields Vault with Purchase

> 日期：2026-08-22 · demo-hub · provider=braintree · sdk_version=server-sdk · product_key=hosted-fields-vault-with-purchase
> 上游需求：`docs/req/braintree/2026-08-22-req-hosted-fields-vault-with-purchase.md`

## 0. 一句话

后端 = `hosted-fields.js` 路由 + `dropin-vault-with-purchase.js` 的 vault 逻辑（`storeInVaultOnSuccess` + Customer ID 先查后分流），但**去掉所有非卡片分支**（PayPal / Apple Pay / Venmo）。走 `_factory.js` 的 `createBraintreeRoute`。

## 1. 路由与工厂

复用 `src/routes/braintree/server-sdk/_factory.js` 的 `createBraintreeRoute`，它已提供：

- `GET  /braintree/server-sdk/hosted-fields-vault-with-purchase` → `clientToken.generate(clientTokenOptions(req))` → render EJS
- `POST /braintree/server-sdk/api/hosted-fields-vault-with-purchase/transaction` → 取 `{nonce, amount, ...extra}` → `buildTransaction(nonce, amt, extra)` → `gateway.transaction.sale(params)` → 返回 `{transactionId, status, paymentInstrumentType, transaction}`

工厂不需改动。本 demo 只提供 `productKey` / `view` / `clientTokenOptions` / `buildTransaction`。

## 2. 文件

| 文件 | 来源 | 改动 |
|---|---|---|
| `src/routes/braintree/server-sdk/hosted-fields-vault-with-purchase.js` | 复制 `hosted-fields.js` + 借 `dropin-vault-with-purchase.js` 的 vault 段 | `buildTransaction` 改 async；按 `saveCard` 分流 |
| `src/app.js` | — | 加 1 行 `app.use(btSdk, require('./routes/braintree/server-sdk/hosted-fields-vault-with-purchase'))` |

## 3. `clientTokenOptions`（规则 BT-2，沿用 hosted-fields）

```js
clientTokenOptions: function (req) {
  var currency = req.query.currency || "USD";
  var mid = currency === "EUR"
    ? process.env.BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
    : process.env.BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID;
  return mid ? { merchantAccountId: mid } : {};
},
```

## 4. `buildTransaction`（async；按 `saveCard` 分流）

### 4.1 顶部与依赖

需要 `getGateway` 做 `customer.find`（借 `dropin-vault-with-purchase.js` 的写法）：

```js
const { createBraintreeRoute } = require("./_factory");
const { getGateway } = require("./_config");
const C = require("../../../config/bt-constants");

function pickMerchantAccountId(currency) {
  return currency === "EUR"
    ? process.env.BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
    : process.env.BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID;
}
function fallbackCustomerId() {
  return "demo-cust-" + Date.now();
}
```

### 4.2 公共 params（与 hosted-fields.js 相同的完整 body）

保留 `hosted-fields.js` 现有的完整交易结构：`amount` / `paymentMethodNonce` / `deviceData` / `merchantAccountId` / `orderId`（前缀改 `DEMO-BT-HFV-`）/ `billing` / `shipping` / `taxAmount` / `purchaseOrderNumber` / `lineItems` / `descriptor` / `options.submitForSettlement: true`。

**差异**：`customer` 对象不再无条件放进 params，而是按下节分流决定；`options` 里按 `saveCard` 决定是否加 `storeInVaultOnSuccess`。

### 4.3 分流逻辑（核心）

```js
buildTransaction: async function (nonce, amount, extra) {
  var currency = extra.currency || "USD";
  var saveCard = extra.saveCard === true;

  var params = {
    amount: amount,
    paymentMethodNonce: nonce,
    deviceData: extra.deviceData,
    merchantAccountId: pickMerchantAccountId(currency),
    orderId: "DEMO-BT-HFV-" + Date.now(),
    billing:  { /* …C.BILLING_* 同 hosted-fields… */ },
    shipping: { /* …C.SHIPPING_* 同 hosted-fields… */ },
    taxAmount: C.TAX_AMOUNT,
    purchaseOrderNumber: C.PURCHASE_ORDER_NUMBER,
    lineItems: [ /* …同 hosted-fields，unitAmount/totalAmount = amount… */ ],
    descriptor: { name: C.DESCRIPTOR_NAME, phone: C.DESCRIPTOR_PHONE, url: C.DESCRIPTOR_URL },
    options: { submitForSettlement: true },
  };

  if (!saveCard) {
    // 未勾选 → 普通一次性扣款：不存 Vault、不建 Customer（brainstorm Q1）
    // 保留与现有 hosted-fields 一致的 customer 明细（非 vault，仅带联系人信息）
    params.customer = {
      firstName: C.BILLING_FIRST_NAME,
      lastName:  C.BILLING_LAST_NAME,
      email:     C.BILLING_EMAIL,
      internationalPhone: {
        countryCode: C.COUNTRY_DIAL_MAP[C.BILLING_COUNTRY_CODE] || "1",
        nationalNumber: C.BILLING_PHONE,
      },
    };
  } else {
    // 勾选 → 存 Vault
    params.options.storeInVaultOnSuccess = true;

    var customerId = extra.customerId || fallbackCustomerId();

    // 先查后分流（沿用 dropin-vault-with-purchase）：
    // 已存在的 Customer 不能再用 customer:{id} 新建，否则报 "Customer ID has already been taken"
    var customerExists = false;
    try {
      await getGateway().customer.find(customerId);
      customerExists = true;
    } catch (e) {
      customerExists = false;
    }

    if (customerExists) {
      // 已存在：给已有 Customer 挂新卡（顶层 customerId），不传 customer:{id}
      params.customerId = customerId;
    } else {
      // 新客户 + 新支付方式（transaction-sale-node.md「New customer with new payment method」）
      params.customer = {
        id:        customerId,
        firstName: C.BILLING_FIRST_NAME,
        lastName:  C.BILLING_LAST_NAME,
        email:     C.BILLING_EMAIL,
        internationalPhone: {
          countryCode: C.COUNTRY_DIAL_MAP[C.BILLING_COUNTRY_CODE] || "1",
          nationalNumber: C.BILLING_PHONE,
        },
      };
    }
  }

  console.log(
    "[hosted-fields-vault-with-purchase] buildTransaction params:",
    JSON.stringify(params, null, 2)
  );
  return params;
},
```

> **注意**：`extra.threeDSecure` 由前端 3DS 流程传来（信息性字段），交易 nonce 已是 3DS 后的 nonce，`transaction.sale` 无需额外处理；沿用 `hosted-fields.js` 现状（不把 3DS info 塞进 sale params）。

## 5. 与参考文档对应

- `braintree-transaction-sale-node.md` §Storing in Vault：
  - "New customer with new payment method" → `customer: { id }` + `options.storeInVaultOnSuccess: true`（saveCard 勾选 + 新 id）
  - "Existing customer with new payment method" → `customerId` + `options.storeInVaultOnSuccess: true`（saveCard 勾选 + 已存在 id）
- `braintree-hosted-fields-setup-integration-v3.md` / `braintree-web-hosted-fields-module.md`：前端集成（本页 FE 设计已覆盖）。

## 6. app.js 挂载

在 `src/app.js` Braintree server-sdk 块（现 101–106 行）追加：

```js
app.use(btSdk, require('./routes/braintree/server-sdk/hosted-fields-vault-with-purchase'))
```

## 7. Supabase 产品行（SQL，第 1.5 条）

```sql
INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES ('braintree', 'server-sdk', 'hosted-fields-vault-with-purchase', 'Hosted Fields Vault (With Purchase)', 'Custom card fields (PCI SAQ A) that vault a new customer''s card while charging — server-side storeInVaultOnSuccess', true, 7);
```

> `sort_order = 7`（dropin-ui=1、hosted-fields=2、dropin-vault-with-purchase=3、dropin-vault-without-purchase=4、dropin-vault-return-buyer=5、dropin-auto-vs-manual=6）。**执行前确认现有行 sort_order 避免撞号。** 执行后重启 demo-hub（启动时读一次缓存）。
> `sdk_version='server-sdk'` 在 `DESIGN.md`「SDK 深浅色表」已存在 → 无需登记颜色。

## 8. 完成标准（BE）

- [ ] `saveCard=true` + 新 id → 响应 `transaction.customer.id` = 输入值，`transaction.creditCard.token` 存在（已 vault）
- [ ] `saveCard=true` + 已存在 id → 不报 "Customer ID has already been taken"，卡挂到已有 customer
- [ ] `saveCard=false` → 无 `storeInVaultOnSuccess`、无 `customer.id`；扣款成功，响应无 vault token
- [ ] USD/EUR 两处 merchantAccountId 一致（BT-2）
- [ ] 空后缀 → 后端 `fallbackCustomerId()` 兜底，交易成功
- [ ] 后端日志打印完整 `buildTransaction` params
- [ ] `result.success !== true` → 工厂返回 `{error}`，前端展示失败
