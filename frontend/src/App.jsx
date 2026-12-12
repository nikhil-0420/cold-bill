import { useCallback, useEffect, useState } from 'react';
import { api, USE_MOCK } from './api.js';
import { DisputeResultPanel } from './components/DisputeResultPanel.jsx';
import { InvoicePanel } from './components/InvoicePanel.jsx';
import { ShipmentDetail } from './components/ShipmentDetail.jsx';
import { ShipmentList } from './components/ShipmentList.jsx';
import { TemperatureChart } from './components/TemperatureChart.jsx';
import { WebhookFeed } from './components/WebhookFeed.jsx';
import './App.css';

export default function App() {
  const [view, setView] = useState('shipments');
  const [shipments, setShipments] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [creatingScenario, setCreatingScenario] = useState(null);

  const [selectedId, setSelectedId] = useState(null);
  const [selectedShipment, setSelectedShipment] = useState(null);
  const [selectedDay, setSelectedDay] = useState(1);

  const [readingsPayload, setReadingsPayload] = useState(null);
  const [loadingReadings, setLoadingReadings] = useState(false);

  const [invoice, setInvoice] = useState(null);
  const [loadingInvoice, setLoadingInvoice] = useState(false);
  const [billing, setBilling] = useState(false);
  const [finalizing, setFinalizing] = useState(false);

  const [disputingDay, setDisputingDay] = useState(null);
  const [disputeResult, setDisputeResult] = useState(null);

  const [error, setError] = useState(null);

  const loadShipments = useCallback(async () => {
    try {
      const data = await api.listShipments();
      setShipments(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    api.listShipments()
      .then((data) => {
        if (active) setShipments(data);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoadingList(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const pickInitialDay = (shipment) => {
    const flagged = shipment?.days?.find(
      (d) => d.state === 'out_of_range' || d.state === 'provisional'
    );
    return flagged ? flagged.day : 1;
  };

  const refreshDetailAndInvoice = useCallback(async (id, day = null) => {
    const shipment = await api.getShipment(id);
    setSelectedShipment(shipment);

    const targetDay = day ?? pickInitialDay(shipment);
    setSelectedDay(targetDay);

    setLoadingReadings(true);
    try {
      const readings = await api.getReadings(id, targetDay);
      setReadingsPayload(readings);
    } finally {
      setLoadingReadings(false);
    }

    if (shipment.status !== 'created') {
      setLoadingInvoice(true);
      try {
        const inv = await api.getInvoicePreview(id);
        setInvoice(inv);
      } finally {
        setLoadingInvoice(false);
      }
    } else {
      setInvoice(null);
    }
  }, []);

  const handleSelectShipment = async (id) => {
    setError(null);
    setSelectedId(id);
    setSelectedShipment(null);
    setReadingsPayload(null);
    setInvoice(null);
    setDisputeResult(null);
    setView('detail');
    try {
      await refreshDetailAndInvoice(id);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSelectDay = async (day) => {
    if (!selectedId) return;
    setError(null);
    setSelectedDay(day);
    setLoadingReadings(true);
    try {
      const readings = await api.getReadings(selectedId, day);
      setReadingsPayload(readings);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingReadings(false);
    }
  };

  const handleCreateShipment = async (scenario) => {
    setError(null);
    setCreatingScenario(scenario);
    try {
      const created = await api.createShipment(scenario);
      setShipments((prev) => [created, ...prev]);
      setSelectedId(created.id);
      setInvoice(null);
      setDisputeResult(null);
      setView('detail');
      await refreshDetailAndInvoice(created.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setCreatingScenario(null);
    }
  };

  const handleBillShipment = async () => {
    if (!selectedId) return;
    setError(null);
    setBilling(true);
    try {
      const updated = await api.billShipment(selectedId);
      setSelectedShipment(updated);
      setLoadingInvoice(true);
      const inv = await api.getInvoicePreview(selectedId);
      setInvoice(inv);
    } catch (err) {
      setError(err.message);
    } finally {
      setBilling(false);
      setLoadingInvoice(false);
    }
  };

  const handleFinalizeInvoice = async () => {
    if (!selectedId) return;
    setError(null);
    setFinalizing(true);
    try {
      const finalized = await api.finalizeInvoice(selectedId);
      setInvoice(finalized);
      const updated = await api.getShipment(selectedId);
      setSelectedShipment(updated);
    } catch (err) {
      setError(err.message);
    } finally {
      setFinalizing(false);
    }
  };

  const handleDisputeDay = async (day) => {
    if (!selectedId) return;
    setError(null);
    setDisputingDay(day);
    setSelectedDay(day);
    try {
      const result = await api.disputeDay(selectedId, day);
      setDisputeResult(result);
      await refreshDetailAndInvoice(selectedId, day);
    } catch (err) {
      setError(err.message);
    } finally {
      setDisputingDay(null);
    }
  };

  const selectedDayData = selectedShipment?.days?.find((d) => d.day === selectedDay);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">CB</div>
          <div>
            <div className="brand-title">ColdBill</div>
            <div className="brand-subtitle">
              Temperature-Verified Shipment Billing
            </div>
          </div>
        </div>

        <div className="topbar-right">
          <nav className="nav-tabs">
            <button
              type="button"
              className={`nav-tab ${view !== 'events' ? 'active' : ''}`}
              onClick={() => {
                setView('shipments');
                setSelectedId(null);
                setSelectedShipment(null);
                setInvoice(null);
                setDisputeResult(null);
                loadShipments();
              }}
            >
              Shipments
            </button>
            <button
              type="button"
              className={`nav-tab ${view === 'events' ? 'active' : ''}`}
              onClick={() => setView('events')}
            >
              Live Webhooks
            </button>
          </nav>
          <span className={`mode-pill ${USE_MOCK ? 'mock' : 'live'}`}>
            {USE_MOCK ? 'Mock Data' : 'Live API :8000'}
          </span>
        </div>
      </header>

      <main className="main-content">
        {error && (
          <div className="error-banner" role="alert">
            <span>Error: {error}</span>
            <button
              type="button"
              className="error-dismiss"
              onClick={() => setError(null)}
            >
              Dismiss
            </button>
          </div>
        )}

        {view === 'shipments' && (
          <ShipmentList
            shipments={shipments}
            loading={loadingList}
            creatingScenario={creatingScenario}
            onCreate={handleCreateShipment}
            onSelect={handleSelectShipment}
          />
        )}

        {view === 'detail' && selectedId && (
          <ShipmentDetail
            shipment={selectedShipment}
            selectedDay={selectedDay}
            onSelectDay={handleSelectDay}
            onBack={() => {
              setView('shipments');
              setSelectedId(null);
              setSelectedShipment(null);
              setInvoice(null);
              setDisputeResult(null);
              loadShipments();
            }}
            onBill={handleBillShipment}
            billing={billing}
            onDispute={handleDisputeDay}
            disputingDay={disputingDay}
          >
            <DisputeResultPanel
              result={disputeResult}
              onDismiss={() => setDisputeResult(null)}
            />
            <div className="detail-panels">
              <TemperatureChart
                dayData={selectedDayData}
                readingsPayload={readingsPayload}
                loading={loadingReadings}
              />
              <InvoicePanel
                shipmentStatus={selectedShipment?.status}
                stripe={selectedShipment?.stripe}
                invoice={invoice}
                loading={loadingInvoice}
                finalizing={finalizing}
                onFinalize={handleFinalizeInvoice}
              />
            </div>
          </ShipmentDetail>
        )}

        {view === 'events' && <WebhookFeed onError={setError} />}
      </main>
    </div>
  );
}
