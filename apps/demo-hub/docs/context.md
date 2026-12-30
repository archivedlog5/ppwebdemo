# demo-hub — Context

## App 定位

支付产品集成演示中心，以最简洁的方式展示 PayPal、Braintree、Stripe、Adyen 等 provider 的不同支付产品如何集成。面向技术开发者（主）、业务决策者（辅）、内部销售同事（辅）。

## 技术栈

| 层级 | 技术 |
|------|------|
| 运行时 | Node.js |
| Web 框架 | Express.js |
| 模板引擎 | EJS |
| 前端 | Vanilla JS（无框架） |
| 数据库 | Supabase（`demohub.products` 产品展示配置） |
| 样式 | 原生 CSS |

## 关键决策

- **三层路由**：`/{provider}/{sdk_version}/{product_key}`；每个产品独立路由文件 + 独立 EJS 视图。
- **EJS/JS 分离**：EJS 只负责 HTML 与 `window.DEMO` 配置注入；SDK 逻辑放 `src/public/js/<provider>/<sdk>/<product>.js`。
- **产品配置**：由 Supabase `demohub.products` 管理；启动时读入内存 Map，配置变更后重启 demo-hub 生效。`product_key` 与代码路由绑定，admin 只读。
- **Braintree SDK 目录**：`sdk_version = 'server-sdk'`（历史文档中的 `web-sdk` 已废弃）。
- **支付 demo**：统一走沙盒；凭证从 `.env` 读取，不 hardcode；不做真实资金操作。
- **Connected-v5 付款页**：CP3 / CP4 共用一个 SDK 加载、资格检查及付款前端；商户切换串行重载，失败可重试；Pay Later 支持 Credit 和 ACDC 检查表单。详细进度见 `docs/progress.md`（2026-12-30）。
- **调试探针**：每个新 demo 的客户端 JS 保留 `inspect()`/console 探针，结论记录到 `docs/debug-log.md`。

## 当前状态（2026-10-22）

- Braintree `server-sdk` 已有 13 个产品，包含 2026-10-20 新增的 `websdk-jsv5-paypal-vault-return-buyer`（PayPal JS v5 Returning Customer Experience）。
- 最新进度见 `docs/progress.md`；待办见 `docs/todos.md`；测试用例见 `docs/test-cases.md`；已知问题见 `docs/debug-log.md`。

## 参考

- App 指南：`../CLAUDE.md`
- 根项目上下文：`../../../docs/context.md`
- 全局进度：`../../../docs/progress.md`
