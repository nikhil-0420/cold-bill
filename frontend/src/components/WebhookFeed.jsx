import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { StatusBadge } from './StatusBadge.jsx';

export function WebhookFeed({ onError }) {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [replayingId, setReplayingId] = useState(null);
  const [replayNotice, setReplayNotice] = useState(null);

  const fetchEvents = useCallback(async () => {
    try {
      const data = await api.listEvents();
      setEvents(data);
    } catch (err) {
      onError(err.message);
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    let active = true;
    const poll = () => {
      api.listEvents()
        .then((data) => {
          if (active) setEvents(data);
        })
        .catch((err) => {
          if (active) onError(err.message);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    };

    poll();
    const timer = setInterval(poll, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [onError]);

  const handleReplay = async (id) => {
    setReplayingId(id);
    setReplayNotice(null);
    try {
      const res = await api.replayEvent(id);
      if (res?.duplicate) {
        setReplayNotice(
          `Replayed ${id} — backend returned { duplicate: true }. No double-processing.`
        );
      }
      await fetchEvents();
    } catch (err) {
      onError(err.message);
    } finally {
      setReplayingId(null);
    }
  };

  return (
    <div>
      <div className="section-header">
        <div>
          <h1 className="app-page-title">Live Stripe Webhook Feed</h1>
          <p className="app-page-subtitle">
            Polling <code>GET /api/events</code> every 3 seconds. Replay any event to verify idempotency.
          </p>
        </div>

        <button
          type="button"
          className="cb-btn cb-btn--glass"
          onClick={fetchEvents}
        >
          Refresh Now
        </button>
      </div>

      {replayNotice && (
        <div className="replay-banner" role="status">
          <span>{replayNotice}</span>
          <button
            type="button"
            className="cb-btn cb-btn--glass cb-btn--sm"
            onClick={() => setReplayNotice(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {loading && events.length === 0 ? (
        <div className="glass-card loading-box">Loading webhook events...</div>
      ) : events.length === 0 ? (
        <div className="glass-card loading-box">
          No webhook events recorded yet. Bill or finalize a shipment to generate events.
        </div>
      ) : (
        <div className="events-list">
          {events.map((evt, idx) => (
            <div key={`${evt.id}-${evt.duplicate ? 'dup' : 'orig'}-${idx}`} className="glass-card event-row">
              <div className="event-main">
                <div className="event-top">
                  <code className="event-type">{evt.type}</code>
                  {evt.duplicate && <StatusBadge value="duplicate" />}
                  <span className="event-time">
                    {new Date(evt.received_at).toLocaleTimeString()}
                  </span>
                </div>
                <div className="event-summary">{evt.summary}</div>
                <div className="event-id">Event ID: <code>{evt.id}</code></div>
              </div>

              <button
                type="button"
                className="cb-btn cb-btn--glass cb-btn--sm"
                disabled={replayingId === evt.id}
                onClick={() => handleReplay(evt.id)}
              >
                {replayingId === evt.id ? 'Replaying...' : 'Replay'}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
