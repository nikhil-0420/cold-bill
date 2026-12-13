const SAFE_MIN = 2.0;
const SAFE_MAX = 8.0;
const IN_RANGE_CENTS = 4000;
const OUT_OF_RANGE_CENTS = 1000;
const CREDIT_DIFF_CENTS = 3000;

function makeDate(offsetDays) {
  const base = new Date('2026-12-08T00:00:00Z');
  base.setUTCDate(base.getUTCDate() + offsetDays);
  return base.toISOString().slice(0, 10);
}

function generateReadingsForDay(dateStr, mode) {
  if (mode === 'empty') {
    return [];
  }
  const readings = [];
  for (let i = 0; i < 48; i++) {
    const hour = Math.floor(i / 2);
    const min = (i % 2) * 30;
    const t = `${dateStr}T${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}:00Z`;
    // Gentle realistic oscillation between 3.8 C and 5.6 C
    let temp = 4.6 + Math.sin(i * 0.45) * 0.8 + ((i % 3) - 1) * 0.15;

    if (mode === 'excursion_4h' && i >= 20 && i < 28) {
      // 4-hour spike (8 readings) up to ~12.2 C
      temp = 11.4 + Math.sin((i - 20) * 0.5) * 0.9;
    } else if (mode === 'excursion_3h' && i >= 24 && i < 30) {
      // 3-hour spike (6 readings) up to ~11.6 C
      temp = 10.9 + Math.sin((i - 24) * 0.6) * 0.8;
    }

    readings.push({
      t,
      temp_c: Number(temp.toFixed(1)),
    });
  }
  return readings;
}

function countOutOfRangeMinutes(readings) {
  const badCount = readings.filter(
    (r) => r.temp_c < SAFE_MIN || r.temp_c > SAFE_MAX
  ).length;
  return badCount * 30;
}

function buildScenarioShipment(id, name, scenario) {
  const days = [1, 2, 3, 4, 5].map((dayNum) => {
    const date = makeDate(dayNum - 1);
    let mode = 'normal';
    if (scenario === 'excursion' && dayNum === 3) mode = 'excursion_4h';
    if (scenario === 'gap' && dayNum === 4) mode = 'empty';

    const readings = generateReadingsForDay(date, mode);
    const isProvisional = readings.length === 0;
    const outMinutes = isProvisional ? null : countOutOfRangeMinutes(readings);
    const state = isProvisional
      ? 'provisional'
      : outMinutes > 60
        ? 'out_of_range'
        : 'in_range';

    return {
      day: dayNum,
      date,
      state,
      out_of_range_minutes: outMinutes,
      readings_count: readings.length,
      billed_as: null,
      disputed: false,
      evidence_url: `https://coldbill.example/evidence/${id}/day-${dayNum}`,
      _readings: readings,
    };
  });

  return {
    id,
    name,
    scenario,
    status: 'created',
    days,
    stripe: {
      customer_id: null,
      subscription_id: null,
      invoice_id: null,
      hosted_invoice_url: null,
    },
    _creditNotes: [],
    _invoiceStatus: 'preview',
  };
}

let nextSeq = 4;

const seeded = [
  buildScenarioShipment('shp_101', 'Kochi Tiger Prawns -> Rotterdam', 'clean'),
  buildScenarioShipment('shp_102', 'Alleppey Black Pepper -> Hamburg', 'excursion'),
  buildScenarioShipment('shp_103', 'Nilgiri Cut Flowers -> London', 'gap'),
];

const shipmentsStore = new Map(seeded.map((s) => [s.id, s]));

const eventsStore = [
  {
    id: 'evt_seed_001',
    type: 'customer.subscription.created',
    received_at: new Date(Date.now() - 1000 * 60 * 14).toISOString(),
    summary: 'Subscription initialized for Kochi Tiger Prawns (send_invoice)',
    duplicate: false,
  },
];

function serializeShipment(s) {
  return {
    id: s.id,
    name: s.name,
    scenario: s.scenario,
    status: s.status,
    days: s.days.map((d) => ({
      day: d.day,
      date: d.date,
      state: d.state,
      out_of_range_minutes: d.out_of_range_minutes,
      readings_count: d.readings_count,
      billed_as: d.billed_as,
      disputed: d.disputed,
      evidence_url: d.evidence_url,
    })),
    stripe: { ...s.stripe },
  };
}

function buildInvoiceView(s) {
  const inRangeCount = s.days.filter((d) => d.billed_as === 'in_range').length;
  const outRangeCount = s.days.filter((d) => d.billed_as === 'out_of_range').length;
  const lines = [];
  if (inRangeCount > 0) {
    lines.push({
      description: 'In-Range Shipment Day (2.0–8.0 °C verified)',
      quantity: inRangeCount,
      unit_amount_cents: IN_RANGE_CENTS,
      amount_cents: inRangeCount * IN_RANGE_CENTS,
    });
  }
  if (outRangeCount > 0) {
    lines.push({
      description: 'Out-of-Range Shipment Day (Excursion discount)',
      quantity: outRangeCount,
      unit_amount_cents: OUT_OF_RANGE_CENTS,
      amount_cents: outRangeCount * OUT_OF_RANGE_CENTS,
    });
  }
  const total_cents = lines.reduce((acc, l) => acc + l.amount_cents, 0);
  const credited = s._creditNotes.reduce((acc, cn) => acc + cn.amount_cents, 0);
  const amount_due_cents = Math.max(0, total_cents - credited);

  return {
    status: s._invoiceStatus,
    lines,
    total_cents,
    amount_due_cents,
    credit_notes: s._creditNotes.map((cn) => ({ ...cn })),
    hosted_invoice_url: s.stripe.hosted_invoice_url,
    evidence_url: `https://coldbill.example/evidence/${s.id}`,
  };
}

function delay(ms = 140) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const mockApi = {
  async checkHealth() {
    await delay(50);
    return { ok: true };
  },

  async listShipments() {
    await delay();
    return Array.from(shipmentsStore.values()).map(serializeShipment);
  },

  async createShipment(scenario) {
    await delay();
    const id = `shp_${100 + nextSeq++}`;
    const labels = {
      clean: 'Madurai Jasmine -> Paris',
      excursion: 'Vizag Shrimp -> Antwerp',
      gap: 'Coorg Cardamom -> New York',
    };
    const shipment = buildScenarioShipment(id, labels[scenario] || `Shipment ${id}`, scenario);
    shipmentsStore.set(id, shipment);
    return serializeShipment(shipment);
  },

  async getShipment(id) {
    await delay(80);
    const s = shipmentsStore.get(id);
    if (!s) throw new Error(`Unknown shipment: ${id}`);
    return serializeShipment(s);
  },

  async getReadings(id, day) {
    await delay(80);
    const s = shipmentsStore.get(id);
    if (!s) throw new Error(`Unknown shipment: ${id}`);
    const d = s.days.find((item) => item.day === Number(day));
    if (!d) throw new Error(`Unknown day ${day} for shipment ${id}`);
    return {
      day: d.day,
      safe_min: SAFE_MIN,
      safe_max: SAFE_MAX,
      readings: d._readings.map((r) => ({ ...r })),
    };
  },

  async billShipment(id) {
    await delay(200);
    const s = shipmentsStore.get(id);
    if (!s) throw new Error(`Unknown shipment: ${id}`);
    if (s.status !== 'created') {
      throw new Error(`Shipment ${id} is already ${s.status}`);
    }
    s.days.forEach((d) => {
      d.billed_as = d.state === 'out_of_range' ? 'out_of_range' : 'in_range';
    });
    s.status = 'billed';
    s.stripe.customer_id = `cus_mock_${id}`;
    s.stripe.subscription_id = `sub_mock_${id}`;
    eventsStore.unshift({
      id: `evt_bill_${Date.now()}`,
      type: 'billing.meter_event.summary',
      received_at: new Date().toISOString(),
      summary: `Meter events recorded for ${s.name} (5 days)`,
      duplicate: false,
    });
    return serializeShipment(s);
  },

  async getInvoicePreview(id) {
    await delay(100);
    const s = shipmentsStore.get(id);
    if (!s) throw new Error(`Unknown shipment: ${id}`);
    if (s.status === 'created') {
      throw new Error('Shipment must be billed before previewing invoice');
    }
    return buildInvoiceView(s);
  },

  async finalizeInvoice(id) {
    await delay(220);
    const s = shipmentsStore.get(id);
    if (!s) throw new Error(`Unknown shipment: ${id}`);
    if (s.status !== 'billed') {
      throw new Error(`Cannot finalize shipment in state "${s.status}"`);
    }
    s._invoiceStatus = 'open';
    s.status = 'invoiced';
    s.stripe.invoice_id = `in_mock_${id}`;
    s.stripe.hosted_invoice_url = `https://invoice.stripe.com/i/acct_mock/test_${id}`;
    eventsStore.unshift({
      id: `evt_fin_${Date.now()}`,
      type: 'invoice.finalized',
      received_at: new Date().toISOString(),
      summary: `Invoice ${s.stripe.invoice_id} finalized for ${s.name}`,
      duplicate: false,
    });
    return buildInvoiceView(s);
  },

  async disputeDay(id, day) {
    await delay(220);
    const s = shipmentsStore.get(id);
    if (!s) throw Object.assign(new Error(`Unknown shipment: ${id}`), { error: `Unknown shipment: ${id}` });
    const d = s.days.find((item) => item.day === Number(day));
    if (!d) throw Object.assign(new Error(`Unknown day ${day}`), { error: `Unknown day ${day}` });
    if (d.disputed) {
      throw Object.assign(new Error('Day already disputed'), { error: 'Day already disputed' });
    }
    if (s.status === 'created') {
      throw Object.assign(new Error('Bill the shipment first'), { error: 'Bill the shipment first' });
    }
    if (s.status === 'billed') {
      const msg = 'Finalize the invoice first, then dispute a charge';
      throw Object.assign(new Error(msg), { error: msg });
    }
    if (s.status !== 'invoiced' && s.status !== 'closed') {
      const msg = `Disputes require an invoiced or closed shipment (current: ${s.status})`;
      throw Object.assign(new Error(msg), { error: msg });
    }

    const before = d.state;
    d.disputed = true;

    // Backfill gap logger data on dispute
    if (d.state === 'provisional') {
      d._readings = generateReadingsForDay(d.date, 'excursion_3h');
      d.readings_count = d._readings.length;
      d.out_of_range_minutes = countOutOfRangeMinutes(d._readings);
      d.state = d.out_of_range_minutes > 60 ? 'out_of_range' : 'in_range';
    }

    const outMinutes = d.out_of_range_minutes ?? 0;
    const upheld = before !== 'out_of_range' && d.state === 'out_of_range';

    let credit_note = null;
    if (upheld) {
      credit_note = {
        id: `cn_mock_${id}_d${d.day}`,
        amount_cents: CREDIT_DIFF_CENTS,
        reason: `Day ${d.day} logger backfill confirmed ${outMinutes} min out of range`,
      };
      s._creditNotes.push(credit_note);
      eventsStore.unshift({
        id: `evt_cn_${Date.now()}`,
        type: 'credit_note.created',
        received_at: new Date().toISOString(),
        summary: `Credit note $30.00 issued for ${s.name} Day ${d.day}`,
        duplicate: false,
      });
    }

    return {
      outcome: upheld ? 'upheld' : 'rejected',
      reason: upheld
        ? `Logger sync verified ${outMinutes} min outside 2.0–8.0 °C; $30.00 credit note issued.`
        : `Re-verification confirmed ${outMinutes} min outside 2.0–8.0 °C; original classification stands.`,
      day: d.day,
      before,
      after: d.state,
      out_of_range_minutes: outMinutes,
      credit_note,
    };
  },

  async listEvents() {
    await delay(60);
    return eventsStore.map((e) => ({ ...e }));
  },

  async replayEvent(id) {
    await delay(140);
    const original = eventsStore.find((e) => e.id === id);
    if (!original) throw new Error(`Unknown event: ${id}`);
    eventsStore.unshift({
      id: `${original.id}_replay_${Date.now().toString().slice(-4)}`,
      type: original.type,
      received_at: new Date().toISOString(),
      summary: `Replayed ${original.id} — idempotency guard ignored duplicate`,
      duplicate: true,
    });
    return { duplicate: true };
  },
};
