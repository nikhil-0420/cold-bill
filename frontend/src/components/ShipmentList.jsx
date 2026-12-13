import { StatusBadge } from './StatusBadge.jsx';

const PIP_LABELS = {
  in_range: 'In',
  out_of_range: 'Out',
  provisional: 'Prov',
};

export function ShipmentList({
  shipments,
  loading,
  creatingScenario,
  onCreate,
  onSelect,
}) {
  return (
    <div>
      <div className="section-header">
        <div>
          <h1 className="app-page-title">Shipments</h1>
          <p className="app-page-subtitle">
            Select a shipment to inspect temperature logs, bill days, or handle disputes.
          </p>
        </div>

        <div className="btn-group">
          <button
            type="button"
            className="cb-btn cb-btn--mint"
            disabled={Boolean(creatingScenario)}
            onClick={() => onCreate('clean')}
          >
            {creatingScenario === 'clean' ? 'Creating...' : '+ Simulate Clean'}
          </button>
          <button
            type="button"
            className="cb-btn cb-btn--rose"
            disabled={Boolean(creatingScenario)}
            onClick={() => onCreate('excursion')}
          >
            {creatingScenario === 'excursion' ? 'Creating...' : '+ Simulate Excursion'}
          </button>
          <button
            type="button"
            className="cb-btn cb-btn--amber"
            disabled={Boolean(creatingScenario)}
            onClick={() => onCreate('gap')}
          >
            {creatingScenario === 'gap' ? 'Creating...' : '+ Simulate Gap'}
          </button>
        </div>
      </div>

      {loading && shipments.length === 0 ? (
        <div className="glass-card loading-box">Loading shipments...</div>
      ) : shipments.length === 0 ? (
        <div className="glass-card loading-box">
          No shipments yet. Use one of the Simulate buttons above to create one.
        </div>
      ) : (
        <div className="shipment-grid">
          {shipments.map((s) => (
            <div
              key={s.id}
              className="glass-card glass-card--interactive shipment-card"
              role="button"
              tabIndex={0}
              onClick={() => onSelect(s.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect(s.id);
                }
              }}
            >
              <div className="shipment-card-top">
                <div>
                  <div className="shipment-name">{s.name}</div>
                  <div className="shipment-meta">
                    <span>ID: <code>{s.id}</code></span>
                    <span>Scenario: <strong>{s.scenario}</strong></span>
                  </div>
                </div>
                <StatusBadge value={s.status} />
              </div>

              <div className="day-strip">
                {s.days.map((d) => (
                  <div
                    key={d.day}
                    className={`day-pip day-pip--${d.state}`}
                    title={`Day ${d.day} (${d.date}): ${d.state}`}
                  >
                    D{d.day} · {PIP_LABELS[d.state] || d.state}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
