/**
 * Supabase keep-alive
 * 定期对 demohub.products 做一次轻量 select，避免 Supabase 免费版项目因长时间无访问被暂停（suspended）。
 * 默认每天一次（24h）；可用环境变量 SUPABASE_KEEPALIVE_INTERVAL_MS 覆盖（最小 60 秒）。
 * 由 src/app.js 在加载时启动（standalone 与 gateway 两种运行方式都会生效）。
 */
const { createClient } = require("@supabase/supabase-js");

const DEFAULT_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 h (once a day)
const MIN_INTERVAL_MS = 60 * 1000;

let timer = null;
let client = null;

function intervalMs() {
  const v = parseInt(process.env.SUPABASE_KEEPALIVE_INTERVAL_MS, 10);
  return Number.isFinite(v) && v >= MIN_INTERVAL_MS ? v : DEFAULT_INTERVAL_MS;
}

function getClient() {
  if (!client) {
    client = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
  }
  return client;
}

/** 执行一次 keep-alive 查询（select 1 行 demohub.products） */
async function pingOnce() {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) {
    console.warn("[supabase-keepalive] SUPABASE_URL / SUPABASE_SERVICE_KEY not set, skip ping");
    return { ok: false, skipped: true };
  }
  const started = Date.now();
  try {
    const { data, error } = await getClient()
      .schema("demohub")
      .from("products")
      .select("product_key")
      .limit(1);
    if (error) throw new Error(error.message);
    const rows = Array.isArray(data) ? data.length : 0;
    console.log(`[supabase-keepalive] ping ok (${Date.now() - started}ms, rows=${rows})`);
    return { ok: true, rows };
  } catch (err) {
    console.error("[supabase-keepalive] ping failed:", err.message);
    return { ok: false, error: err.message };
  }
}

function startKeepAlive() {
  if (timer) return timer;
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) return null;
  timer = setInterval(pingOnce, intervalMs());
  if (timer.unref) timer.unref();
  console.log(`[supabase-keepalive] started, every ${Math.round((intervalMs() / 3600000) * 10) / 10} h`);
  return timer;
}

function stopKeepAlive() {
  if (timer) clearInterval(timer);
  timer = null;
}

module.exports = { pingOnce, startKeepAlive, stopKeepAlive, DEFAULT_INTERVAL_MS };
