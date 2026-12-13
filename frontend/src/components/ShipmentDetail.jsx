import { ClockIcon } from './Icons.jsx';
import { StatusBadge } from './StatusBadge.jsx';

const BILLED_AS_LABELS = {
  in_range: 'In range',
  out_of_range: 'Out of range',
};

export function ShipmentDetail({
  shipment,
  selectedDay,
  onSelectDay,
  onBack,
  onBill,
  billing,
  onDispute,
  disputingDay,
  children,
}) {
  if (!shipment) {
    return <div className="glass-card loading-box">Loading shipment details...</div>;
  }

  const canBill = shipment.status === 'created';
  const canDispute = shipment.status === 'invoiced' || shipment.status === 'closed';
  const disputeGateMessage =
    shipment.status === 'created'
      ? 'Bill the shipment first'
      : shipment.status === 'billed'
        ? 'Finalize the invoice first, then dispute a charge'
        : null;

  return (
    <div>
      <div className="detail-header">
        <div>
          <button
            type="button"
            className="cb-btn cb-btn--glass cb-btn--sm"
            onClick={onBack}
            style={{ marginBottom: 12 }}
          >
            &larr; All Shipments
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <h1 className="app-page-title">{shipment.name}</h1>
            <StatusBadge value={shipment.status} />
          </div>
          <p className="app-page-subtitle" style={{ marginTop: 6 }}>
            ID: <code>{shipment.id}</code> &middot; Scenario: <strong>{shipment.scenario}</strong>
            {shipment.stripe?.customer_id && (
              <> &middot; Customer: <code>{shipment.stripe.customer_id}</code></>
            )}
          </p>
        </div>

        <div className="btn-group">
          <button
            type="button"
            className="cb-btn cb-btn--rose"
            disabled={!canBill || billing}
            onClick={onBill}
          >
            {billing
              ? 'Recording Meter Events...'
              : canBill
                ? 'Bill Shipment'
                : 'Billed'}
          </button>
        </div>
      </div>

      {disputeGateMessage && (
        <div className="dispute-gate-notice" role="status">
          {disputeGateMessage}
        </div>
      )}

      <div className="days-grid">
        {shipment.days.map((d) => {
          const isSelected = d.day === selectedDay;
          return (
            <div
              key={d.day}
              className={`glass-card glass-card--interactive day-card ${isSelected ? 'selected' : ''}`}
              role="button"
              tabIndex={0}
              onClick={() => onSelectDay(d.day)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectDay(d.day);
                }
              }}
            >
              <div className="day-card-top">
                <span className="day-number">Day {d.day}</span>
                <StatusBadge value={d.state} />
              </div>

              <div className="day-date-row">
                <span className="day-date">{d.date}</span>
                <span
                  className={`duration-chip ${
                    d.state === 'provisional' || d.out_of_range_minutes === null
                      ? 'duration-chip--amber'
                      : d.out_of_range_minutes > 0
                        ? 'duration-chip--rose'
                        : 'duration-chip--mint'
                  }`}
                >
                  <ClockIcon size={11} />
                  <span>
                    {d.out_of_range_minutes === null
                      ? 'Pending'
                      : `${d.out_of_range_minutes} min`}
                  </span>
                </span>
              </div>

              <div className="day-stats">
                <div>
                  Billed as:{' '}
                  <strong>
                    {d.billed_as ? BILLED_AS_LABELS[d.billed_as] || d.billed_as : 'Not billed yet'}
                  </strong>
                </div>
                <div>
                  Readings: <strong>{d.readings_count}</strong>
                </div>
              </div>

              {d.state === 'provisional' && (
                <div className="provisional-note">
                  No logger data yet, billed provisionally
                </div>
              )}

              <div className="tick-ruler" aria-hidden="true" />

              <div style={{ marginTop: 'auto', paddingTop: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  {d.disputed ? <StatusBadge value="disputed" /> : <span />}
                  <button
                    type="button"
                    className="cb-btn cb-btn--glass cb-btn--sm"
                    disabled={!canDispute || d.disputed || disputingDay === d.day}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDispute(d.day);
                    }}
                  >
                    {disputingDay === d.day
                      ? 'Disputing...'
                      : d.disputed
                        ? 'Disputed'
                        : 'Dispute'}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {children}
    </div>
  );
}
