# Design (FE) — PayPal JSSDK v6 Branded / Hosted Apple Pay (`applepay-branded-ecm`)

- 日期：2026-08-24
- Provider / SDK / product_key：`paypal` / `jssdk-v6` / `applepay-branded-ecm`
- URL：`/paypal/jssdk-v6/applepay-branded-ecm`
- 后端设计：见 `2026-08-24-design-be-applepay-branded-ecm-v6.md`
- 权威参考：`docs/reference/paypal/Jsv6-Basic Apple Pay — Integration Guide v1.0-240826-131233.pdf`
- 定位：**实验性 demo**，不保证成功（沙盒账号是否开通 Basic Apple Pay 未知）。资格不通过按「已知限制」处理，不算 bug。

> ⚠️ 本文档由 Opus 撰写（只写 markdown）。实现代码须由非 Opus 模型（如 Sonnet）执行。

---

## 1. 目标与成功标准（前端侧）

一句话：演示 **PayPal 托管（Branded / Basic）Apple Pay** —— 支付交互整个交给 PayPal 的 hosted popup/overlay，前端不接触原生 `ApplePaySession`，不加载 Apple 的 `apple-pay-sdk.js`，不做域名注册。

**前端完成标准（可验证）：**
- [ ] 页面正常渲染（币种/金额选择器 + 只读收货地址 + 官方按钮区 + 客制按钮 + result 区）
- [ ] 加载走通 PDF Step 1–6：加载 core+brand → 取 client token → createInstance → findEligibleMethods → `isEligible('basic_apple_pay')` → `canMakePayments()`
- [ ] 资格 + 设备双通过时，官方（`<apple-pay-mark>` + checkout 按钮）与客制按钮均渲染并可点
- [ ] 点击任一按钮 → PayPal 弹 hosted popup → 买家完成 Apple Pay → `onApprove` 触发
- [ ] `onApprove` 里 capture，只认 `captures[0].status === 'COMPLETED'`（规则 13 / V6-APPLEPAY-5）
- [ ] onCancel / onError 有明确红色提示（V6-10）
- [ ] JS 文件含 `inspect()` 与关键探针（feedback：v6 新集成必须逐对象 inspect）
- [ ] **不触碰**现有 `applepay-ecm` 的任何文件

---

## 2. 与现有 `applepay-ecm` 的前端区别（为什么值得单独做）

| 维度 | 现有 `applepay-ecm`（直连原生） | 新 `applepay-branded-ecm`（PayPal 托管） |
|---|---|---|
| 支付面板 | 浏览器原生 `ApplePaySession`，在**本页**弹出 | PayPal **hosted popup/overlay**，在 PayPal 域名弹出 |
| Apple SDK | 需 `apple-pay-sdk.js`（ecm EJS 第 72 行） | **不需要**；`canMakePayments()` 内部按需加载 |
| session 创建 | `createApplePayOneTimePaymentSession()` | `createBasicApplePayOneTimePaymentSession()` |
| session 方法 | `validateMerchant` / `confirmOrder` / `completePayment` | `start(options, orderPromise)` |
| 资格 key | `isEligible('applepay')` | `isEligible('basic_apple_pay')` |
| 认证 | clientId | **clientToken**（前端 fetch client-token 端点） |
| 前端代码量 | 大（merchant 校验、payment sheet 组装、completePayment 收尾） | 小（onApprove/onCancel/onError + start） |

---

## 3. 前端流程（严格照 PDF Step by Step）

```
window.load
 ├─ 若 typeof paypal === 'undefined' → showResult('✗ PayPal SDK failed to load','error') 并 return
 └─ getClientToken()                                   // Step 2: fetch 后端 CN client token
      → paypal.createInstance({                        // Step 3
           clientToken,
           components: ['applepay-payments'],
           pageType: 'checkout',
        })                                             // 按需求 3：忽略 clientMetadataId
      → instance.findEligibleMethods({ currencyCode }) // Step 4
      → eligibility.isEligible('basic_apple_pay') ?    // ← key = basic_apple_pay
           否 → showResult('Apple Pay not eligible for this account.','error')；停
      → session = instance.createBasicApplePayOneTimePaymentSession({  // Step 5
           onApprove, onCancel, onError
        })                                             // 同步返回（探针确认，参考 V6-8）
      → session.canMakePayments() ?                    // Step 6（PayPal 自动加载 Apple SDK）
           否 → showResult('Apple Pay is not available. Use Safari on a supported Apple device.','error')；停
      → 双通过 → renderButtons(session)                // Step 7
```

**点击任一按钮（官方/客制共用 handler `onBrandedApplePayClick(session)`）：**
```
if (!validateAmount()) return
var orderPromise = createOrder().then(function (id) { return { orderId: id } })  // V6-2：不 await
session.start({}, orderPromise)                        // Step 7：PayPal 弹 hosted popup
  // 可选：session.start({ fullPageOverlay: { enabled: true } }, orderPromise)（PDF 提到，默认 {}）
  // 用 try/catch 包裹（PDF Step 9：start 可能因弹窗被拦/promise reject 抛错）
```

**回调（PDF Step 8–9）：**
```
onApprove({ orderId }) → fetch capture-order { orderId }（V6-1 小写 d）
                        → 检查 captures[0].status === 'COMPLETED' → 成功/失败文案
onCancel()             → showResult('Payment cancelled.', 'error')   // V6-10：红色
onError(err)           → showResult('✗ ' + (err.message||String(err)), 'error')
```

---

## 4. 「官方 + 客制」两个按钮（本 demo 的准确形态）

PDF 明确：Branded Apple Pay **只提供 `<apple-pay-mark>` 标记**（来自 `brand` bundle），**不提供官方 Apple Pay 按钮**；必须用一个单独的 checkout 按钮触发 checkout。因此：

- **官方样式区**：`<apple-pay-mark></apple-pay-mark>` + 一个标准 checkout 按钮（文案如 "Checkout with Apple Pay"）。放在 `#paypal-button-container`（复用 ecm 页容器 + `.sdk-loading` 占位）。
- **客制样式区**：一个自定义黑色 Apple Pay 风格按钮，复用 ecm 页 `#custom-applepay-btn` 样式（disabled → 双检查通过后 enable）。
- 两个按钮绑**同一个** click handler → `session.start()`（参考 V6-APPLEPAY-7 双按钮同 handler 模式）。

**脚本加载顺序（三段式 + brand，本 demo 专属；不加载 apple-pay-sdk.js）：**
```html
<script src="/js/paypal/jssdk-v6/init.js"></script>                                <!-- 1. singleton -->
<script src="/js/paypal/jssdk-v6/applepay-branded-ecm.js"></script>               <!-- 2. 产品 JS -->
<script defer src="https://www.sandbox.paypal.com/web-sdk/v6/core"></script>      <!-- 3. v6 core -->
<script defer src="https://www.sandbox.paypal.com/web-sdk/v6/brand"></script>     <!-- 4. v6 brand（<apple-pay-mark>） -->
```
> 与 ecm 四段式（含 `apple-pay-sdk.js`）的关键差异：本 demo **无 Apple CDN**，改为多加载 `brand` bundle 提供 `<apple-pay-mark>`。
>
> ⚠️ 探针待确认（P8）：`brand` bundle 与 `defer` core 时序是否兼容（`<apple-pay-mark>` 需 core 注册组件后可用）。若渲染空白，改为资格通过后再插入 mark 元素，记 `docs/debug-log.md`。

---

## 5. EJS 视图（复刻 applepay-ecm.ejs 结构，最小改动）

`views/paypal/jssdk-v6/applepay-branded-ecm.ejs`，保留 ecm 页的：币种下拉 `#demo-currency`、金额 `#demo-amount`、`#amount-error`、`⚡ Sandbox Mode` 徽标、只读收货地址块、`#paypal-button-container.sdk-loading`（官方区）、`#custom-applepay-btn`（客制）、`#result`。

改动点：
- provider badge 文案 → `PayPal · JSSDK v6 · Branded Apple Pay`
- 说明文案 → 强调「PayPal-hosted popup，无需 Safari 原生 sheet / 无需域名注册」
- 官方区容器内在资格通过后插入 `<apple-pay-mark>` + checkout 按钮
- `window.DEMO`（**无 clientId**，改注入 client-token 端点 URL）：
  ```js
  window.DEMO = {
    components: ['applepay-payments'],
    pageType:   'checkout',
    urls: {
      clientToken:  '/paypal/jssdk-v6/api/applepay-branded-ecm/client-token',
      createOrder:  '/paypal/jssdk-v6/api/applepay-branded-ecm/create-order',
      captureOrder: '/paypal/jssdk-v6/api/applepay-branded-ecm/capture-order',
    },
  }
  ```
  > 与其它 v6 demo（V6-6 要求注入 clientId）的刻意差异：本 demo 用 clientToken。
- 脚本区改为第 4 节的三段式 + brand（**删掉** `apple-pay-sdk.js`）

---

## 6. JS 结构（`public/js/paypal/jssdk-v6/applepay-branded-ecm.js`）

IIFE + 浏览器兼容 var。函数骨架：
- 工具：`getCurrency()` / `getAmount()` / `validateAmount()` / `showResult(text,type)` / `clearLoading()` / `inspect(label,obj)`（复用 ecm/acdc 既有实现）
- `getClientToken()`：fetch `urls.clientToken` → 返回 token（探针 P0：打印 token 前若干位）
- `createInstance`：`paypal.createInstance({ clientToken, components, pageType })`
- `paymentSessionOptions`：`onApprove` / `onCancel` / `onError`
- `onBrandedApplePayClick(session)`：`session.start({}, orderPromise)`，try/catch
- `renderButtons(session)`：插入 `<apple-pay-mark>` + checkout 按钮 + enable 客制按钮，两者绑同一 handler
- 入口：`document.DOMContentLoaded`（币种切换 reload）；`window.load` → 主流程

### 探针清单（feedback：v6 新集成逐对象 inspect；实测后结论记 `docs/debug-log.md`，保留探针代码）

| 编号 | 探查点 | 关注 |
|---|---|---|
| P0 | `getClientToken()` 响应 | token 是否成功取得（打印前若干位，勿全量打印） |
| P1 | `createInstance` 返回 instance | `inspect('instance', instance)` — 是否含 `findEligibleMethods` / `createBasicApplePayOneTimePaymentSession` |
| P2 | `findEligibleMethods()` 返回 eligibility | `isEligible('basic_apple_pay')` 真实返回；是否有 `getDetails` |
| P3 | `createBasicApplePayOneTimePaymentSession()` 返回 session | 是否**同步**返回（参考 V6-8）；proto 是否含 `start` / `canMakePayments` |
| P4 | `session.canMakePayments()` | 返回是否 Promise；真实布尔值 |
| P5 | `session.start()` 入参与行为 | `{}` vs `{ fullPageOverlay:{enabled:true} }`；popup 是否弹出；抛错形态 |
| P6 | `onApprove(data)` | `data` 真实结构，确认 key 为 `orderId`（小写 d） |
| P7 | capture 响应 | `captures[0].status`；打印 transactionId / status / full |
| P8 | `<apple-pay-mark>` 渲染 | brand bundle + defer 时序下是否正常显示 |

---

## 7. 前端风险与已知限制

1. **资格未知**：CN 沙盒账号可能未开通 Basic Apple Pay → `isEligible('basic_apple_pay')` 返回 false，页面显示明确文案。属实验 demo 预期风险，不算 bug。
2. **`brand` bundle + defer 时序**：`<apple-pay-mark>` 依赖 brand bundle；若空白，资格通过后延迟插入（探针 P8）。
3. **session API 形态**：`createBasicApplePayOneTimePaymentSession` 是否同步、`canMakePayments` 是否 Promise、`start` 入参——以探针实测为准，文档写法为默认假设（V6 惯例）。

---

## 8. 实测后更新（2026-08-24，已确认，详见 `docs/debug-log.md`）

浏览器实测通过后，两处前端决策被修正：

1. **账号：CN → HK**——`getClientToken()` 改 fetch HK client-token 端点（后端 `getHKClientToken`），不再是 CN。原因：CN 沙盒商户国家解析出无效 ISO 码 `"C2"`，Apple `ApplePaySession` 构造函数拒绝，是 CN 沙盒账号配置问题，非本 demo bug。第 2 节表格「认证」行的 clientToken 改为 HK 账号来源。
2. **`clientMetadataId`：忽略 → 采纳**——第 3 节 `createInstance` 步骤补充：`onPayPalWebSdkLoaded()` 每次页面加载生成一次 `crypto.randomUUID()`，作为 `clientMetadataId` 一并传入 `paypal.createInstance({ clientToken, clientMetadataId, components, pageType })`（PDF Step 3 "Recommended" 参数，见 `applepay-branded-ecm.js` 第 245 行附近）。

以上两点结合第 8.2 节「资格未知」——HK 账号资格实测通过，Apple Pay sheet 已能正常拉起（用户实测反馈）。P0–P8 探针结论已全部记入 `docs/debug-log.md`。
