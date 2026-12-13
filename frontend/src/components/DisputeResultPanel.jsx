import { StatusBadge } from './StatusBadge.jsx';

function formatUsd(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}

export function DisputeResultPanel({ result, onDismiss }) {
  if (!result) return null;

  return (
    <div
      className={`glass-card dispute-result-card ${
        result.outcome === 'upheld' ? 'dispute-upheld' : 'dispute-rejected'
      }`}
    >
      <div className="panel-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <h2 className="panel-title">Dispute Result — Day {result.day}</h2>
          <StatusBadge value={result.outcome} />
        </div>
        <button
          type="button"
          className="cb-btn cb-btn--glass cb-btn--sm"
          onClick={onDismiss}
        >
          Close
        </button>
      </div>

      <p style={{ fontSize: '0.98rem', marginBottom: 14, color: 'var(--text-soft)' }}>
        {result.reason}
      </p>

      <div className="dispute-metrics">
        <div className="metric-box">
          <div className="metric-label">State Transition</div>
          <div className="metric-value" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <StatusBadge value={result.before} />
            <span>&rarr;</span>
            <StatusBadge value={result.after} />
          </div>
        </div>

        <div className="metric-box">
          <div className="metric-label">Out-of-Range Minutes</div>
          <div className="metric-value">{result.out_of_range_minutes} min</div>
        </div>

        <div className="metric-box">
          <div className="metric-label">Credit Note</div>
          <div className="metric-value">
            {result.credit_note
              ? `${formatUsd(result.credit_note.amount_cents)} (${result.credit_note.id})`
              : 'None ($0.00)'}
          </div>
        </div>
      </div>
    </div>
  );
}
