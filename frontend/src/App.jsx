import { useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api } from './api.js';
import { DisputeResultPanel } from './components/DisputeResultPanel.jsx';
import { Footer } from './components/Footer.jsx';
import { InvoicePanel } from './components/InvoicePanel.jsx';
import { Navbar } from './components/Navbar.jsx';
import { ShipmentDetail } from './components/ShipmentDetail.jsx';
import { ShipmentList } from './components/ShipmentList.jsx';
import { TemperatureChart } from './components/TemperatureChart.jsx';
import { WebhookFeed } from './components/WebhookFeed.jsx';
import { LandingPage } from './pages/LandingPage.jsx';
import './App.css';

function AppShell({ error, onDismissError, children }) {
  return (
    <div className="cb-backdrop app-shell">
      <div className="cb-fluted-layer cb-fluted-layer--calm" aria-hidden="true" />
      <Navbar variant="app" />
      <main className="main-content" style={{ position: 'relative', zIndex: 10 }}>
        {error && (
          <div className="error-banner" role="alert">
            <span>Error: {error}</span>
            <button type="button" className="error-dismiss" onClick={onDismissError}>
              Dismiss
            </button>
          </div>
        )}
        {children}
      </main>
      <Footer />
    </div>
  );
}

function ShipmentDetailRoute({ onError }) {
  const { id } = useParams();
  const navigate = useNavigate();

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

  const pickInitialDay = (shipment) => {
    const flagged = shipment?.days?.find(
      (d) => d.state === 'out_of_range' || d.state === 'provisional'
    );
    return flagged ? flagged.day : 1;
  };

  const refreshDetailAndInvoice = useCallback(async (shipmentId, day = null) => {
    const shipment = await api.getShipment(shipmentId);
    setSelectedShipment(shipment);

    const targetDay = day ?? pickInitialDay(shipment);
    setSelectedDay(targetDay);

    setLoadingReadings(true);
    try {
      const readings = await api.getReadings(shipmentId, targetDay);
      setReadingsPayload(readings);
    } finally {
      setLoadingReadings(false);
    }

    if (shipment.status !== 'created') {
      setLoadingInvoice(true);
      try {
        const inv = await api.getInvoicePreview(shipmentId);
        setInvoice(inv);
      } finally {
        setLoadingInvoice(false);
      }
    } else {
      setInvoice(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve()
      .then(() => refreshDetailAndInvoice(id))
      .catch((err) => {
        if (active) onError(err.message);
      });
    return () => {
      active = false;
    };
  }, [id, refreshDetailAndInvoice, onError]);

  // The invoice is usually paid in another tab (Stripe's hosted page), so poll while it is
  // outstanding and refetch whenever this tab regains focus.
  const shipmentStatus = selectedShipment?.status;
  useEffect(() => {
    if (shipmentStatus !== 'invoiced' && shipmentStatus !== 'closed') return undefined;
    let active = true;
    let inFlight = false;
    const refetch = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const [shipment, inv] = await Promise.all([
          api.getShipment(id),
          api.getInvoicePreview(id),
        ]);
        if (!active) return;
        setSelectedShipment(shipment);
        setInvoice(inv);
      } catch {
        // transient errors are ignored; the next tick retries
      } finally {
        inFlight = false;
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') refetch();
    };
    const timer =
      shipmentStatus === 'invoiced' ? setInterval(refetch, 3000) : null;
    window.addEventListener('focus', refetch);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      if (timer) clearInterval(timer);
      window.removeEventListener('focus', refetch);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [id, shipmentStatus]);

  const handleSelectDay = async (day) => {
    onError(null);
    setSelectedDay(day);
    setLoadingReadings(true);
    try {
      const readings = await api.getReadings(id, day);
      setReadingsPayload(readings);
    } catch (err) {
      onError(err.message);
    } finally {
      setLoadingReadings(false);
    }
  };

  const handleBillShipment = async () => {
    onError(null);
    setBilling(true);
    try {
      const updated = await api.billShipment(id);
      setSelectedShipment(updated);
      setLoadingInvoice(true);
      const inv = await api.getInvoicePreview(id);
      setInvoice(inv);
    } catch (err) {
      onError(err.message);
    } finally {
      setBilling(false);
      setLoadingInvoice(false);
    }
  };

  const handleFinalizeInvoice = async () => {
    onError(null);
    setFinalizing(true);
    try {
      const finalized = await api.finalizeInvoice(id);
      setInvoice(finalized);
      const updated = await api.getShipment(id);
      setSelectedShipment(updated);
    } catch (err) {
      onError(err.message);
    } finally {
      setFinalizing(false);
    }
  };

  const handleDisputeDay = async (day) => {
    onError(null);
    setDisputingDay(day);
    setSelectedDay(day);
    try {
      const result = await api.disputeDay(id, day);
      setDisputeResult(result);
      await refreshDetailAndInvoice(id, day);
    } catch (err) {
      onError(err.message);
    } finally {
      setDisputingDay(null);
    }
  };

  const selectedDayData = selectedShipment?.days?.find((d) => d.day === selectedDay);

  return (
    <ShipmentDetail
      shipment={selectedShipment}
      selectedDay={selectedDay}
      onSelectDay={handleSelectDay}
      onBack={() => navigate('/app')}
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
  );
}

export default function App() {
  const navigate = useNavigate();
  const location = useLocation();
  const [shipments, setShipments] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [creatingScenario, setCreatingScenario] = useState(null);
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
    if (location.pathname !== '/app') return undefined;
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
  }, [location.pathname]);

  const handleCreateShipment = async (scenario) => {
    setError(null);
    setCreatingScenario(scenario);
    try {
      const created = await api.createShipment(scenario);
      setShipments((prev) => [created, ...prev]);
      navigate(`/app/shipments/${created.id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setCreatingScenario(null);
    }
  };

  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route
        path="/app"
        element={
          <AppShell error={error} onDismissError={() => setError(null)}>
            <ShipmentList
              shipments={shipments}
              loading={loadingList}
              creatingScenario={creatingScenario}
              onCreate={handleCreateShipment}
              onSelect={(id) => {
                setError(null);
                navigate(`/app/shipments/${id}`);
              }}
            />
          </AppShell>
        }
      />
      <Route
        path="/app/shipments/:id"
        element={
          <AppShell error={error} onDismissError={() => setError(null)}>
            <ShipmentDetailRoute
              onError={(msg) => {
                setError(msg);
                if (!msg) loadShipments();
              }}
            />
          </AppShell>
        }
      />
      <Route
        path="/app/webhooks"
        element={
          <AppShell error={error} onDismissError={() => setError(null)}>
            <WebhookFeed onError={setError} />
          </AppShell>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
