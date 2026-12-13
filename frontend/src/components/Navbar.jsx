import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { API_HOST_LABEL, USE_MOCK } from '../api.js';
import { CloseIcon, ColdBillLogo, MenuIcon, ThermometerIcon } from './Icons.jsx';

export function Navbar({ variant = 'app' }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  const isLanding = variant === 'landing';
  const isWebhooks = location.pathname.startsWith('/app/webhooks');
  const isShipments = location.pathname.startsWith('/app') && !isWebhooks;

  const scrollToSection = (id) => {
    setMenuOpen(false);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <>
      <header className="cb-nav">
        <Link to="/" className="cb-brand">
          <ColdBillLogo size={26} />
          <span>ColdBill</span>
        </Link>

        {isLanding ? (
          <nav className="cb-nav-pill" aria-label="Primary navigation">
            <a
              href="#hero"
              className="cb-nav-link is-active"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('hero');
              }}
            >
              <span className="cb-nav-dot" aria-hidden="true" />
              <span>Home</span>
            </a>
            <a
              href="#how"
              className="cb-nav-link"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('how');
              }}
            >
              <span>How it works</span>
            </a>
            <a
              href="#stripe"
              className="cb-nav-link"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('stripe');
              }}
            >
              <span>Stripe</span>
              <span className="cb-nav-plus" aria-hidden="true">+</span>
            </a>
            <Link to="/app" className="cb-nav-link">
              <span>Demo</span>
            </Link>
          </nav>
        ) : (
          <nav className="cb-nav-pill" aria-label="Application navigation">
            <Link to="/app" className={`cb-nav-link ${isShipments ? 'is-active' : ''}`}>
              {isShipments && <span className="cb-nav-dot" aria-hidden="true" />}
              <span>Shipments</span>
            </Link>
            <Link to="/app/webhooks" className={`cb-nav-link ${isWebhooks ? 'is-active' : ''}`}>
              {isWebhooks && <span className="cb-nav-dot" aria-hidden="true" />}
              <span>Live Webhooks</span>
            </Link>
          </nav>
        )}

        <div className="cb-nav-actions">
          {!isLanding && (
            <span className={`cb-mode-pill ${USE_MOCK ? 'cb-mode-pill--mock' : 'cb-mode-pill--live'}`}>
              {USE_MOCK ? 'Mock Data' : API_HOST_LABEL}
            </span>
          )}

          {isLanding && (
            <Link
              to="/app"
              className="cb-round-btn cb-round-btn--white"
              aria-label="Open live demo"
              title="Open live demo"
            >
              <ThermometerIcon size={20} />
            </Link>
          )}

          <button
            type="button"
            className="cb-round-btn cb-round-btn--dark"
            aria-label="Open menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(true)}
          >
            <MenuIcon size={18} />
          </button>
        </div>
      </header>

      {menuOpen && (
        <div className="cb-mobile-overlay" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <button
            type="button"
            className="cb-round-btn cb-round-btn--dark cb-mobile-close"
            aria-label="Close menu"
            onClick={() => setMenuOpen(false)}
          >
            <CloseIcon size={20} />
          </button>

          <Link
            to="/"
            className={`cb-mobile-link ${location.pathname === '/' ? 'is-active' : ''}`}
            onClick={() => setMenuOpen(false)}
          >
            Home
          </Link>
          <Link
            to="/app"
            className={`cb-mobile-link ${isShipments ? 'is-active' : ''}`}
            onClick={() => setMenuOpen(false)}
          >
            Shipments
          </Link>
          <Link
            to="/app/webhooks"
            className={`cb-mobile-link ${isWebhooks ? 'is-active' : ''}`}
            onClick={() => setMenuOpen(false)}
          >
            Live Webhooks
          </Link>
        </div>
      )}
    </>
  );
}
