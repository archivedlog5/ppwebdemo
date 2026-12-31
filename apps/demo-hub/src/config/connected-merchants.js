/**
 * Connected Path 商户本地存储（第一期用 JSON 文件，接口不变可换 Supabase）
 * 文件：apps/demo-hub/data/connected-merchants.json（.gitignore 忽略；可用 CONNECTED_MERCHANTS_FILE 覆盖）
 * 写入：临时文件 + rename，避免半写损坏。
 */
const fs = require("fs").promises;
const path = require("path");

const DEFAULT_FILE = path.join(__dirname, "../../data/connected-merchants.json");

function dataFile() {
  return process.env.CONNECTED_MERCHANTS_FILE || DEFAULT_FILE;
}

async function readAll() {
  try {
    const raw = await fs.readFile(dataFile(), "utf-8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    if (e.code === "ENOENT" || e instanceof SyntaxError) return [];
    throw e;
  }
}

async function writeAll(list) {
  const file = dataFile();
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(list, null, 2), "utf-8");
  await fs.rename(tmp, file);
}

function normalize(record, existing) {
  const now = new Date().toISOString();
  const base = existing || {
    tracking_id: record.tracking_id,
    merchant_id: null,
    referral_token: null,
    partner_referral_id: null,
    status: "pending",
    payments_receivable: false,
    primary_email_confirmed: false,
    products: [],
    capabilities: [],
    created_at: now,
  };
  const merged = { ...base, ...record, updated_at: now };
  if (merged.merchant_id === undefined) merged.merchant_id = null;
  if (merged.referral_token === undefined) merged.referral_token = null;
  if (merged.partner_referral_id === undefined) merged.partner_referral_id = null;
  if (!Array.isArray(merged.products)) merged.products = [];
  if (!Array.isArray(merged.capabilities)) merged.capabilities = [];
  return merged;
}

async function list() {
  return readAll();
}

async function findByTrackingId(trackingId) {
  const all = await readAll();
  return all.find((m) => m.tracking_id === trackingId) || null;
}

async function findByMerchantId(merchantId) {
  if (!merchantId) return null;
  const all = await readAll();
  return all.find((m) => m.merchant_id === merchantId) || null;
}

async function upsertByTrackingId(record) {
  if (!record || !record.tracking_id) throw new Error("tracking_id required");
  const all = await readAll();
  const idx = all.findIndex((m) => m.tracking_id === record.tracking_id);
  const merged = normalize(record, idx === -1 ? null : all[idx]);
  if (idx === -1) all.push(merged);
  else all[idx] = merged;
  await writeAll(all);
  return merged;
}

async function updateByTrackingId(trackingId, patch) {
  const all = await readAll();
  const idx = all.findIndex((m) => m.tracking_id === trackingId);
  if (idx === -1) return null;
  const merged = normalize({ ...patch, tracking_id: trackingId }, all[idx]);
  all[idx] = merged;
  await writeAll(all);
  return merged;
}

module.exports = {
  list,
  findByTrackingId,
  findByMerchantId,
  upsertByTrackingId,
  updateByTrackingId,
};
