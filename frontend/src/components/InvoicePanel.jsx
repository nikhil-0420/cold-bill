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
      <div className="card">
        <div className="panel-header">
          <h3 className="panel-title">Stripe Invoice</h3>
          <StatusBadge value="created" />
        </div>
        <p style={{ color: '#475569', fontSize: '0.98rem' }}>
          Click <strong>Bill Shipment</strong> above to classify all 5 days, send Stripe
          meter events, and generate the invoice preview.
        </p>
      </div>
    );
  }

  if (loading && !invoice) {
    return (
      <div className="card">
        <h3 className="panel-title">Stripe Invoice</h3>
        <div className="loading-box">Loading invoice preview...</div>
      </div>
    );
  }

  if (!invoice) {
    return null;
  }

  const canFinalize = invoice.status === 'preview';

  return (
    <div className="card">
      <div className="panel-header">
        <div>
          <h3 className="panel-title">Stripe Invoice</h3>
          {(stripe?.customer_id || stripe?.invoice_id) && (
            <div
              style={{
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                fontSize: '0.82rem',
                color: '#475569',
                marginTop: 4,
              }}
            >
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
        <div className="total-row due">
          <span>Amount Due</span>
          <strong>{formatUsd(invoice.amount_due_cents)}</strong>
        </div>
      </div>

      {invoice.credit_notes && invoice.credit_notes.length > 0 && (
        <div className="credit-notes-box">
          <div style={{ fontWeight: 700, marginBottom: 6 }}>Credit Notes</div>
          {invoice.credit_notes.map((cn) => (
            <div key={cn.id} className="credit-note-row">
              <div>
                <code>{cn.id}</code> — {cn.reason}
              </div>
              <strong style={{ color: '#166534' }}>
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
              className="btn btn-primary"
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
              className="btn btn-success"
              style={{ display: 'inline-block', textDecoration: 'none' }}
            >
              Pay invoice &rarr;
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
