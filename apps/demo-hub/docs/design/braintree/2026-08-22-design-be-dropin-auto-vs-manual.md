# 后端设计：Braintree Drop-in「自动提交 vs 手动提交」对比 demo

- **日期**：2026-08-22
- **product_key**：`dropin-auto-vs-manual`
- **文件**：`apps/demo-hub/src/routes/braintree/server-sdk/dropin-auto-vs-manual.js`（工厂路由 `createBraintreeRoute`）

---

## 1. 后端为什么"几乎零新增"

本 demo 的两栏差异**全部在前端**（提交策略 = 手动点 vs 自动送）。无论哪一栏，最终都是把 `requestPaymentMethod` 拿到的 nonce POST 到同一个端点，走 `transaction.sale` 下单。因此：

- 后端逻辑与 `dropin-ui` **完全一致**，直接复用工厂 `createBraintreeRoute`。
- 两栏共用**同一个** POST 端点，后端无需区分请求来自哪一栏。
- `buildTransaction` 逐字沿用 `dropin-ui.js` 的实现（含 PayPal/Apple Pay/Venmo 分支、BT-5/6/7 映射）。

> 遵循"简单优先 / 精准修改"：不为对比 demo 发明新后端概念。

---

## 2. 路由结构

```
GET  /braintree/server-sdk/dropin-auto-vs-manual
POST /braintree/server-sdk/api/dropin-auto-vs-manual/transaction
```

### 2.1 路由文件（工厂模式）

```js
const { createBraintreeRoute } = require("./_factory");
const C = require("../../../config/bt-constants");

module.exports = createBraintreeRoute({
  productKey: "dropin-auto-vs-manual",
  view:       "braintree/server-sdk/dropin-auto-vs-manual",

  clientTokenOptions: function (req) {
    var currency = req.query.currency || "USD";
    var mid = currency === "EUR"
      ? process.env.BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID
      : process.env.BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID;
    return mid ? { merchantAccountId: mid } : {};
  },

  buildTransaction: function (nonce, amount, extra) {
    // 与 dropin-ui.js 的 buildTransaction 完全一致：
    //   merchantAccountId(按币种) / customer / billing / shipping /
    //   taxAmount / lineItems / descriptor / options.submitForSettlement /
    //   PayPalAccount 分支(BT-6) / ApplePayCard 分支(BT-5) / VenmoAccount 分支(BT-7)
    //   实现时直接从 dropin-ui.js 复制。
  },
});
```

- **GET**：工厂用 `clientTokenOptions(req)` 生成 clientToken，`res.render(view, {..., clientToken, currency, defaultAmount})`。**同一 clientToken 前端用于创建两个 Drop-in 实例**（前端复用，后端无感）。
- **POST `/api/dropin-auto-vs-manual/transaction`**：工厂用 `buildTransaction(nonce, amount, extra)` 组装参数并 `gateway.transaction.sale`，成功判断走工厂现有逻辑（与所有 Braintree demo 一致）。`extra` 含 `paymentType / currency / deviceData / payerEmail/Phone/Country / apBillingContact`。

> **BT-2**：`clientTokenOptions` 与 `buildTransaction` 的 `merchantAccountId` 都按 `currency` 选取，保证一致；切币种前端 reload 页面。

---

## 3. 入参（POST body，与 dropin-ui 相同）

| 字段 | 说明 |
|---|---|
| `nonce` | Drop-in `requestPaymentMethod` 返回的 nonce（必填） |
| `deviceData` | **对应栏实例各自**的 deviceData（前端不混用） |
| `paymentType` | `payload.type`（CreditCard / PayPalAccount / VenmoAccount / ApplePayCard / AndroidPayCard） |
| `amount` | 共享控件金额 |
| `currency` | USD / EUR（决定 mid） |
| `payerEmail` / `payerPhone` / `payerCountry` | PayPal 买家联系方式（BT-6） |
| `apBillingContact` | Apple Pay billingContact（BT-5） |

后端**不需要**知道请求来自 manual 还是 auto 栏——两栏语义相同（都是一次真实下单）。

---

## 4. 环境变量

沿用现有，无新增：
- `BRAINTREE_US_USD_MERCHANT_ACCOUNT_ID`
- `BRAINTREE_US_EUR_MERCHANT_ACCOUNT_ID`
- gateway 凭证由 `_config.js` 的 `getGateway()` 统一提供。

---

## 5. 挂载（app.js）

在 `apps/demo-hub/src/app.js` 的 braintree server-sdk 块追加一行（现有 5 行之后）：

```js
app.use(btSdk, require('./routes/braintree/server-sdk/dropin-auto-vs-manual'))
```

---

## 6. Supabase 产品行（SQL）

```sql
INSERT INTO demohub.products (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES ('braintree', 'server-sdk', 'dropin-auto-vs-manual', 'Drop-in Auto-submit vs Manual-submit', 'Side-by-side Drop-in: external flows auto-submit vs manual Pay click', true, 6);
```

> `sort_order = 6`（dropin-ui / hosted-fields 在前，with-purchase=3、without-purchase=4、return-buyer=5）。执行后需重启 demo-hub（启动时读一次缓存）。**执行前确认现有行的 sort_order，避免撞号。**

---

## 7. DESIGN.md 颜色登记

`sdk_version = 'server-sdk'` 已在 DESIGN.md「SDK 深浅色表」登记（dropin-ui / hosted-fields / vault 系列已用）→ **无需新增**，仅确认。

---

## 8. 探针（后端，记入 debug-log）

- `buildTransaction params`（工厂/复制逻辑已有 `console.log`）。
- `transaction.sale` result（成功 transactionId / status；失败 message / processorResponse）。
- 两栏共用端点，无需额外后端探针；重点探针在前端（两实例 + paymentOptionSelected + 自动提交幂等）。
