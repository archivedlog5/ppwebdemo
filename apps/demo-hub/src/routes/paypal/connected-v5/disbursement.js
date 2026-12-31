const crypto = require('crypto');
const { cpRequest } = require('../../../config/paypal-cp');

// Look up the actual capture through the same CP3/CP4 order API before releasing funds.
module.exports = function disburseOrder(mode) {
  return async (req, res) => {
    const { orderId, merchantId } = req.body || {};
    if (typeof orderId !== 'string' || !orderId.trim() || typeof merchantId !== 'string' || !merchantId.trim()) {
      return res.status(400).json({ error: 'orderId and merchantId are required' });
    }
    try {
      const options = mode === 'cp4' ? { merchantId } : {};
      const order = await cpRequest(`/v2/checkout/orders/${encodeURIComponent(orderId.trim())}`, options);
      if (!order.ok) {
        return res.status(order.status).json({ error: order.data.message || 'Get order failed', details: order.data, debugId: order.debugId });
      }
      const unit = order.data.purchase_units?.[0];
      if (unit?.payee?.merchant_id !== merchantId) {
        return res.status(400).json({ error: 'Order does not belong to the selected merchant', debugId: order.debugId });
      }
      if (unit.payment_instruction?.disbursement_mode !== 'DELAYED') {
        return res.status(400).json({ error: 'Order is not confirmed as DELAYED', debugId: order.debugId });
      }
      const capture = unit.payments?.captures?.find(item => item.status === 'COMPLETED' && item.id);
      if (!capture) {
        return res.status(400).json({ error: 'Order has no completed capture', debugId: order.debugId });
      }
      const referenceId = capture.id;
      // Use a stable request ID on retries for the same capture.
      const requestId = crypto.createHash('sha256').update(`disburse:${referenceId}`).digest('hex').slice(0, 32);
      const payout = await cpRequest('/v1/payments/referenced-payouts-items', {
        method: 'POST',
        body: { reference_id: referenceId, reference_type: 'TRANSACTION_ID' },
        extraHeaders: { 'PayPal-Request-ID': requestId },
      });
      return res.status(payout.status).json({
        orderId: orderId.trim(), referenceId, orderDebugId: order.debugId,
        apiStatus: payout.status, debugId: payout.debugId, response: payout.data,
        ...(!payout.ok ? { error: payout.data.message || 'Disbursement failed' } : {}),
      });
    } catch (error) {
      console.error('[connected-v5] disbursement error:', error.message);
      return res.status(500).json({ error: error.message });
    }
  };
};
