# Supabase SQL：Embedded Path Demo

日期：2026-12-25 · 在 Supabase SQL Editor 里**按顺序**手动执行。公司机无法直连 Supabase，所以 demo 第一期用本地 JSON，这份 SQL 供之后迁移时使用；其中第 2 节（登记产品）要在首页出现卡片前执行。

## 1. 建表

```sql
CREATE TABLE IF NOT EXISTS demohub.embedded_merchants (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id       text        NOT NULL UNIQUE,
  flow              text        NOT NULL CHECK (flow IN ('connect', 'create')),
  profile           text        NOT NULL DEFAULT 'default',
  spoke_account_id  text,
  hub_account_id    text,
  status            text        NOT NULL DEFAULT 'pending'
                                CHECK (status IN ('pending', 'ready', 'not_ready')),
  capabilities      jsonb       NOT NULL DEFAULT '[]'::jsonb,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_embedded_merchants_spoke
  ON demohub.embedded_merchants (spoke_account_id);

CREATE TRIGGER trg_embedded_merchants_updated_at
  BEFORE UPDATE ON demohub.embedded_merchants
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

ALTER TABLE demohub.embedded_merchants ENABLE ROW LEVEL SECURITY;
ALTER TABLE demohub.embedded_merchants FORCE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA demohub TO service_role;
GRANT ALL ON demohub.embedded_merchants TO service_role;
```

说明：
- `flow` 现在只有 `connect` / `create`；场景 B、C 用 `profile` 区分，不需要改表。
- `spoke_account_id`、`hub_account_id` 在 pending 时为空，所以不加 `NOT NULL`；唯一性靠 `external_id`。
- `capabilities` 存接口返回的原样 JSON，结构以沙盒实测为准。
- 表不对匿名角色开放，只由 demo-hub 后端用 service key 读写。依赖 `public.update_updated_at()`（项目已有）。

## 2. 登记产品（首页卡片）

```sql
INSERT INTO demohub.products
  (provider, sdk_version, product_key, display_name, description, enabled, sort_order)
VALUES
  ('paypal', 'embedded-v5', 'onboarding-connect', 'Embedded Path · Connect 接入', '商户用已有 PayPal 账号登录，在 Partner 页面内关联生成 Spoke 账号', true, 1),
  ('paypal', 'embedded-v5', 'onboarding-create',  'Embedded Path · Create 接入',  '商户在 Partner 页面内新建 Hub 和 Spoke 账号',                  true, 2),
  ('paypal', 'embedded-v5', 'checkout',           'Embedded Path · 收款',         '选择已接入商户；单页 radio 切换 7 种支付方式',                   true, 3)
ON CONFLICT (provider, sdk_version, product_key) DO NOTHING;
```

执行后需要**重启 demo-hub** 才会在首页显示（启动时读取一次）。

## 3. 示例数据（可选，用于联调）

把 `spoke_account_id` 换成你的沙盒 Spoke 账号 ID。

```sql
INSERT INTO demohub.embedded_merchants
  (external_id, flow, profile, spoke_account_id, hub_account_id, status, capabilities)
VALUES
  ('ep-20261225-001', 'connect', 'default', 'REPLACE_WITH_SANDBOX_SPOKE_ID', NULL, 'ready',
   '[{"name":"PAY_WITH_PAYPAL","status":"ACTIVE"}]'::jsonb),
  ('ep-20261225-002', 'create', 'default', NULL, NULL, 'pending', '[]'::jsonb)
ON CONFLICT (external_id) DO NOTHING;
```

`capabilities` 的具体结构以沙盒响应为准（探针确认后再校正示例）。

## 4. 回滚

```sql
DROP TABLE IF EXISTS demohub.embedded_merchants;
DELETE FROM demohub.products
 WHERE provider = 'paypal' AND sdk_version = 'embedded-v5';
```
