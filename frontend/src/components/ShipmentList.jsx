import { StatusBadge } from './StatusBadge.jsx';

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
          <h2 className="section-title">Shipments</h2>
          <p style={{ color: '#475569', marginTop: 4 }}>
            Select a shipment to inspect temperature logs, bill days, or handle disputes.
          </p>
        </div>

        <div className="btn-group">
          <button
            type="button"
            className="btn btn-success"
            disabled={Boolean(creatingScenario)}
            onClick={() => onCreate('clean')}
          >
            {creatingScenario === 'clean' ? 'Creating...' : '+ Simulate Clean'}
          </button>
          <button
            type="button"
            className="btn btn-warning"
            disabled={Boolean(creatingScenario)}
            onClick={() => onCreate('excursion')}
          >
            {creatingScenario === 'excursion' ? 'Creating...' : '+ Simulate Excursion'}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={Boolean(creatingScenario)}
            onClick={() => onCreate('gap')}
          >
            {creatingScenario === 'gap' ? 'Creating...' : '+ Simulate Gap'}
          </button>
        </div>
      </div>

      {loading && shipments.length === 0 ? (
        <div className="card loading-box">Loading shipments...</div>
      ) : shipments.length === 0 ? (
        <div className="card loading-box">
          No shipments yet. Use one of the Simulate buttons above to create one.
        </div>
      ) : (
        <div className="shipment-grid">
          {shipments.map((s) => (
            <div
              key={s.id}
              className="shipment-card"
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
                  <div className="shipment-meta" style={{ marginTop: 4 }}>
                    <span>ID: {s.id}</span>
                    <span>Scenario: <strong>{s.scenario}</strong></span>
                  </div>
                </div>
                <StatusBadge value={s.status} />
              </div>

              <div className="day-strip">
                {s.days.map((d) => (
                  <div
                    key={d.day}
                    className={`day-pip ${d.state}`}
                    title={`Day ${d.day} (${d.date}): ${d.state}`}
                  >
                    D{d.day}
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
