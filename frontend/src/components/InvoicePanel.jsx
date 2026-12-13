import { ArrowUpRightIcon } from './Icons.jsx';
import { StatusBadge } from './StatusBadge.jsx';

function formatUsd(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}

export function InvoicePanel({
  shipmentStatus,
  stripe,
  invoice,
  loading,
  finalizing,
  onFinalize,
}) {
  if (shipmentStatus === 'created') {
    return (
      <div className="glass-card panel-card">
        <div className="panel-header">
          <h2 className="panel-title">Stripe Invoice</h2>
          <StatusBadge value="created" />
        </div>
        <p style={{ color: 'var(--text-soft)', fontSize: '0.96rem' }}>
          Click <strong>Bill Shipment</strong> above to classify all 5 days, send Stripe
          meter events, and generate the invoice preview.
        </p>
      </div>
    );
  }

  if (loading && !invoice) {
    return (
      <div className="glass-card panel-card">
        <h2 className="panel-title">Stripe Invoice</h2>
        <div className="loading-box">Loading invoice preview...</div>
      </div>
    );
  }

  if (!invoice) {
    return null;
  }

  const canFinalize = invoice.status === 'preview';
  const isPaid = invoice.status === 'paid';
  // Stripe keeps amount_due at the original figure after payment; a paid invoice owes nothing.
  const amountDueCents = isPaid ? 0 : invoice.amount_due_cents;
  const creditedCents = (invoice.credit_notes || []).reduce(
    (sum, cn) => sum + cn.amount_cents,
    0
  );

  return (
    <div className="glass-card panel-card">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">Stripe Invoice</h2>
          {(stripe?.customer_id || stripe?.invoice_id) && (
            <div className="stripe-ids-mono">
              {stripe?.customer_id && <span>Customer: {stripe.customer_id}</span>}
              {stripe?.customer_id && stripe?.invoice_id && <span> &middot; </span>}
              {stripe?.invoice_id && <span>Invoice: {stripe.invoice_id}</span>}
            </div>
          )}
        </div>
        <StatusBadge value={invoice.status} />
      </div>

      <table className="invoice-table">
        <thead>
          <tr>
            <th>Line Item</th>
            <th className="num">Qty</th>
            <th className="num">Rate</th>
            <th className="num">Amount</th>
          </tr>
        </thead>
        <tbody>
          {invoice.lines.map((line, idx) => (
            <tr key={idx}>
              <td>{line.description}</td>
              <td className="num">{line.quantity}</td>
              <td className="num">{formatUsd(line.unit_amount_cents)}</td>
              <td className="num">
                <strong>{formatUsd(line.amount_cents)}</strong>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="invoice-totals">
        <div className="total-row">
          <span>Invoice Total</span>
          <strong>{formatUsd(invoice.total_cents)}</strong>
        </div>
        {creditedCents > 0 && (
          <div className="total-row credit">
            <span>Credit note</span>
            <strong>-{formatUsd(creditedCents)}</strong>
          </div>
        )}
        <div className="total-row due">
          <span>Amount Due</span>
          <strong>{formatUsd(amountDueCents)}</strong>
        </div>
      </div>

      {invoice.credit_notes && invoice.credit_notes.length > 0 && (
        <div className="credit-notes-box">
          <div style={{ fontWeight: 600, marginBottom: 6, color: '#b9f7dc' }}>
            Credit Notes
          </div>
          {invoice.credit_notes.map((cn) => (
            <div key={cn.id} className="credit-note-row">
              <div>
                <code>{cn.id}</code> — {cn.reason}
              </div>
              <strong style={{ color: '#5EE6A8' }}>
                -{formatUsd(cn.amount_cents)}
              </strong>
            </div>
          ))}
        </div>
      )}

      <div className="invoice-actions">
        {invoice.evidence_url && (
          <a
            href={invoice.evidence_url}
            target="_blank"
            rel="noreferrer"
            className="evidence-link"
          >
            View Logger Evidence &rarr;
          </a>
        )}

        <div className="btn-group">
          {canFinalize && (
            <button
              type="button"
              className="cb-btn cb-btn--rose"
              disabled={finalizing}
              onClick={onFinalize}
            >
              {finalizing ? 'Finalizing...' : 'Finalize Invoice'}
            </button>
          )}

          {invoice.hosted_invoice_url && (
            <a
              href={invoice.hosted_invoice_url}
              target="_blank"
              rel="noreferrer"
              className={`cb-btn ${isPaid ? 'cb-btn--glass' : 'cb-btn--rose'}`}
            >
              <span>{isPaid ? 'View receipt' : 'Pay invoice'}</span>
              <ArrowUpRightIcon size={15} />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
