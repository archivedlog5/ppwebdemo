const TEST_DOMAINS = ['cpmerchant1.cwen5.com', 'cpmerchant2.cwen5.com'];

function merchantDomain(merchant) {
  return merchant.tracking_id === 'demo-20251229-001' ? TEST_DOMAINS[0] : TEST_DOMAINS[1];
}

function isRegistered(data, domain) {
  const entries = data && data.wallet_domains;
  if (!Array.isArray(entries)) return null;
  const names = entries.filter(entry => entry && (!entry.provider_type || entry.provider_type === 'APPLE_PAY'))
    .map(entry => typeof entry === 'string' ? entry : entry.domain_name || entry.name ||
      (typeof entry.domain === 'string' ? entry.domain : entry.domain && entry.domain.name));
  if (names.some(name => typeof name === 'string' && name.toLowerCase() === domain)) return true;
  if (names.some(name => typeof name !== 'string') || data.total_pages > 1 ||
      (Array.isArray(data.links) && data.links.some(link => link.rel === 'next'))) return null;
  return false;
}

module.exports = { TEST_DOMAINS, merchantDomain, isRegistered };
