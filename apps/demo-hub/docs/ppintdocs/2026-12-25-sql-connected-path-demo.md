# Supabase SQL：Connected Path Demo

日期：2026-12-25 · 在 Supabase SQL Editor 里**按顺序**手动执行。公司机无法直连 Supabase，所以 demo 第一期用本地 JSON，这份 SQL 供之后迁移时使用。

## 1. 建表

```sql
CREATE TABLE IF NOT EXISTS demohub.connected_merchants (
  id                       uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tracking_id              text        NOT NULL UNIQUE,
  merchant_id              text,
  referral_token           text,
  partner_referral_id      text,
  status                   text        NOT NULL DEFAULT 'pending'
                                       CHECK (status IN ('pending', 'ready', 'not_ready')),
  payments_receivable      boolean     NOT NULL DEFAULT false,
  primary_email_confirmed  boolean     NOT NULL DEFAULT false,
  products                 jsonb       NOT NULL DEFAULT '[]'::jsonb,
  capabilities             jsonb       NOT NULL DEFAULT '[]'::jsonb,
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_connected_merchants_merchant_id
  ON demohub.connected_merchants (merchant_id);

CREATE TRIGGER trg_connected_merchants_updated_at
  BEFORE UPDATE ON demohub.connected_merchants
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- RLS：只允许 service role 访问（service role 绕过 RLS，不建 policy 即拒绝其他角色）
ALTER TABLE demohub.connected_merchants ENABLE ROW LEVEL SECURITY;
ALTER TABLE demohub.connected_merchants FORCE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA demohub TO service_role;
GRANT ALL ON demohub.connected_merchants TO service_role;
```

说明：
- `merchant_id` 在 `pending` 时为空，所以不加 `NOT NULL`，也不加唯一约束；唯一性靠 `tracking_id`。
- `referral_token` 保存 `action_url` 的 `referralToken`（兼容 `token`），`partner_referral_id` 保存 `self` 链接中的 GET 查询 ID。旧记录允许 `NULL`；重复创建 referral 时更新为最近一次值，保留商户状态。
- `products`、`capabilities` 存 merchant-integrations 响应里的名称和状态，原样 JSON。
- `demohub` schema 已在 Supabase 的 Exposed schemas 里；这张表不对匿名角色开放，只由 demo-hub 后端用 service key 读写。
- 触发器依赖 `public.update_updated_at()`（项目已有）。如果执行报函数不存在，先确认该函数在 `public` schema 下。

### 已存在表的增量迁移

```sql
ALTER TABLE demohub.connected_merchants
  ADD COLUMN IF NOT EXISTS referral_token text,
  ADD COLUMN IF NOT EXISTS partner_referral_id text;
```

## 2. 登记产品（首页卡片）

```sql
INSERT INTO demohub.products
  (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES
  ('paypal', 'connected-v5', 'onboarding',   'Connected Path · Merchant Onboarding', 'Generate the Partner Referrals sign-up link, check merchant status, save onboarded merchants', true, 1),
  ('paypal', 'connected-v5', 'checkout-cp4', 'Connected Path · CP4 Checkout', 'Merchant identified by the PayPal-Auth-Assertion header; 7 payment methods on one page', true, 2),
  ('paypal', 'connected-v5', 'checkout-cp3', 'Connected Path · CP3 Checkout', 'Merchant identified by payee.merchant_id; 7 payment methods on one page', true, 3),
  ('paypal', 'connected-v5', 'webhook-display', 'Connected Path · Webhook Display', 'View Connected Path partner webhook events and signature verification', true, 4)
ON CONFLICT (provider, sdk_version, product_key) DO NOTHING;
```

执行后需要**重启 demo-hub** 才会在首页显示（启动时读取一次）。

## 3. 示例数据（可选，用于联调）

把 `merchant_id` 换成你的沙盒商户 Payer ID（形如 `ABCDEFGHIJKLM`）。

```sql
INSERT INTO demohub.connected_merchants
  (tracking_id, merchant_id, status, payments_receivable, primary_email_confirmed, products, capabilities)
VALUES
  -- 已完成接入、可收款
  ('demo-20261225-001', 'REPLACE_WITH_SANDBOX_MERCHANT_ID', 'ready', true, true,
   '[{"name":"PPCP","vetting_status":"SUBSCRIBED"}]'::jsonb,
   '[{"name":"PAYPAL_CHECKOUT","status":"ACTIVE"}]'::jsonb),
  -- 链接已生成，商户还没回来
  ('demo-20261225-002', NULL, 'pending', false, false, '[]'::jsonb, '[]'::jsonb)
ON CONFLICT (tracking_id) DO NOTHING;
```

`products` 和 `capabilities` 的具体结构以沙盒 merchant-integrations 响应为准（探针确认后再校正示例）。

## 4. 回滚

```sql
DROP TABLE IF EXISTS demohub.connected_merchants;
DELETE FROM demohub.products
 WHERE provider = 'paypal' AND sdk_version = 'connected-v5';
```
