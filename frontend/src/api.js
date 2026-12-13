import { mockApi } from './mockData.js';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000/api';

function getApiHost() {
  try {
    return new URL(API_BASE).hostname;
  } catch {
    return '';
  }
}

const apiHost = getApiHost();
const isLocalHost = ['localhost', '127.0.0.1', '::1', '[::1]', ''].includes(apiHost);
export const API_HOST_LABEL = isLocalHost ? 'Live API' : `Live API \u00b7 ${apiHost}`;
export const USE_MOCK = (import.meta.env.VITE_USE_MOCK ?? 'true') === 'true';

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  let data;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const message = data && typeof data.error === 'string'
      ? data.error
      : `Request failed (${res.status})`;
    throw new Error(message);
  }

  return data;
}

export const api = {
  checkHealth: () => (USE_MOCK ? mockApi.checkHealth() : request('/health')),

  listShipments: () =>
    USE_MOCK ? mockApi.listShipments() : request('/shipments'),

  createShipment: (scenario) =>
    USE_MOCK
      ? mockApi.createShipment(scenario)
      : request('/shipments', {
          method: 'POST',
          body: JSON.stringify({ scenario }),
        }),

  getShipment: (id) =>
    USE_MOCK ? mockApi.getShipment(id) : request(`/shipments/${encodeURIComponent(id)}`),

  getReadings: (id, day) =>
    USE_MOCK
      ? mockApi.getReadings(id, day)
      : request(`/shipments/${encodeURIComponent(id)}/readings?day=${encodeURIComponent(day)}`),

  billShipment: (id) =>
    USE_MOCK
      ? mockApi.billShipment(id)
      : request(`/shipments/${encodeURIComponent(id)}/bill`, { method: 'POST' }),

  getInvoicePreview: (id) =>
    USE_MOCK
      ? mockApi.getInvoicePreview(id)
      : request(`/shipments/${encodeURIComponent(id)}/invoice-preview`),

  finalizeInvoice: (id) =>
    USE_MOCK
      ? mockApi.finalizeInvoice(id)
      : request(`/shipments/${encodeURIComponent(id)}/finalize`, { method: 'POST' }),

  disputeDay: (id, day) =>
    USE_MOCK
      ? mockApi.disputeDay(id, day)
      : request(`/shipments/${encodeURIComponent(id)}/days/${encodeURIComponent(day)}/dispute`, {
          method: 'POST',
        }),

  listEvents: () => (USE_MOCK ? mockApi.listEvents() : request('/events')),

  replayEvent: (id) =>
    USE_MOCK
      ? mockApi.replayEvent(id)
      : request(`/events/${encodeURIComponent(id)}/replay`, { method: 'POST' }),
};
