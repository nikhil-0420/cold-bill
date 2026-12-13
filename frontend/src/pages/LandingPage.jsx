import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Footer } from '../components/Footer.jsx';
import {
  ArrowUpRightIcon,
  ClockIcon,
  PinIcon,
  StripIcon,
} from '../components/Icons.jsx';
import { Navbar } from '../components/Navbar.jsx';
import './LandingPage.css';

const STRIP_ITEMS = [
  {
    kind: 'logger',
    title: 'Logger-verified days',
    desc: 'Every day is classified from raw readings',
  },
  {
    kind: 'meter',
    title: 'Stripe usage meters',
    desc: 'One meter event per verified day',
  },
  {
    kind: 'evidence',
    title: 'Evidence-linked invoices',
    desc: 'Each line links to its log',
  },
  {
    kind: 'dispute',
    title: 'Disputes and credit notes',
    desc: 'Re-check a day, reverse it if wrong',
  },
  {
    kind: 'webhook',
    title: 'Replay-safe webhooks',
    desc: 'Duplicate events never double-bill',
  },
];

const HOW_STEPS = [
  {
    num: '1',
    title: 'Log',
    desc: 'Readings every 30 minutes, safe range 2.0 to 8.0 °C.',
  },
  {
    num: '2',
    title: 'Verify',
    desc: 'Each day classified in range, out of range or provisional.',
  },
  {
    num: '3',
    title: 'Bill',
    desc: 'One Stripe meter event per day, two usage-based prices.',
  },
  {
    num: '4',
    title: 'Dispute',
    desc: 'Re-check the logger data, reverse with a Stripe credit note if it fails.',
  },
];

const STRIPE_CARDS = [
  {
    title: 'Billing meters',
    desc: 'Records one idempotent meter event per verified shipment-day.',
  },
  {
    title: 'Usage-based prices',
    desc: 'Prices in-range days at the full rate and out-of-range days at a discount.',
  },
  {
    title: 'Invoices with evidence links',
    desc: 'Attaches logger evidence links to finalized send-invoice bills.',
  },
  {
    title: 'Credit notes',
    desc: 'Reverses upheld disputes directly against the open invoice.',
  },
  {
    title: 'Webhooks with idempotency',
    desc: 'Tracks processed event IDs so replayed deliveries never double-bill.',
  },
];

export function LandingPage() {
  useEffect(() => {
    const els = document.querySelectorAll('.landing-section');
    if (typeof IntersectionObserver === 'undefined') {
      els.forEach((el) => el.classList.add('is-visible'));
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );

    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const scrollToHow = (e) => {
    e.preventDefault();
    document.getElementById('how')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="cb-backdrop">
      <div className="cb-fluted-layer cb-fluted-layer--calm" aria-hidden="true" />

      <div className="landing-wrap">
        <section id="hero" className="hero-frame">
          <div className="hero-flutes" aria-hidden="true" />
          <svg
            className="hero-ribbons-svg"
            viewBox="0 0 1440 820"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="ribbonGradA" x1="0%" y1="0%" x2="100%" y2="35%">
                <stop offset="0%" stopColor="#e8e0fb" stopOpacity="0.1" />
                <stop offset="28%" stopColor="#ffffff" stopOpacity="0.95" />
                <stop offset="56%" stopColor="#F64763" stopOpacity="0.92" />
                <stop offset="100%" stopColor="#896EDE" stopOpacity="0.15" />
              </linearGradient>
              <linearGradient id="ribbonGradB" x1="0%" y1="10%" x2="100%" y2="25%">
                <stop offset="0%" stopColor="#b8a6f0" stopOpacity="0.08" />
                <stop offset="35%" stopColor="#e8e0fb" stopOpacity="0.92" />
                <stop offset="68%" stopColor="#F64763" stopOpacity="0.88" />
                <stop offset="100%" stopColor="#F64763" stopOpacity="0.05" />
              </linearGradient>
              <filter id="ribbonEdge" x="-10%" y="-20%" width="120%" height="140%">
                <feGaussianBlur stdDeviation="2.5" />
              </filter>
              <filter id="ribbonHalo" x="-15%" y="-30%" width="130%" height="160%">
                <feGaussianBlur stdDeviation="16" />
              </filter>
            </defs>

            {/* Soft outer halo layer */}
            <g className="hero-ribbon-group hero-ribbon-group--a" filter="url(#ribbonHalo)" opacity="0.52">
              <path
                d="M -80,145 Q 520,255 1520,470 L 1520,515 Q 520,290 -80,195 Z"
                fill="url(#ribbonGradA)"
              />
            </g>
            <g className="hero-ribbon-group hero-ribbon-group--b" filter="url(#ribbonHalo)" opacity="0.46">
              <path
                d="M -80,265 Q 620,225 1520,395 L 1520,432 Q 620,260 -80,305 Z"
                fill="url(#ribbonGradB)"
              />
            </g>

            {/* Crisp bright edge layer */}
            <g className="hero-ribbon-group hero-ribbon-group--a" filter="url(#ribbonEdge)" opacity="0.95">
              <path
                d="M -80,152 Q 520,262 1520,478 L 1520,494 Q 520,276 -80,172 Z"
                fill="url(#ribbonGradA)"
              />
              <path
                d="M -80,152 Q 520,262 1520,478"
                fill="none"
                stroke="#ffffff"
                strokeWidth="2.5"
                strokeOpacity="0.88"
              />
            </g>
            <g className="hero-ribbon-group hero-ribbon-group--b" filter="url(#ribbonEdge)" opacity="0.92">
              <path
                d="M -80,272 Q 620,232 1520,402 L 1520,416 Q 620,246 -80,288 Z"
                fill="url(#ribbonGradB)"
              />
              <path
                d="M -80,272 Q 620,232 1520,402"
                fill="none"
                stroke="#ffffff"
                strokeWidth="2.2"
                strokeOpacity="0.82"
              />
            </g>
          </svg>
          <div className="hero-orb" aria-hidden="true" />

          <Navbar variant="landing" />

          <div className="hero-body">
            <div className="hero-left">
              <h1 className="hero-headline">
                Bill only for the
                <br />
                cold chain that held.
              </h1>

              <div className="hero-subrow">
                <p className="hero-copy">
                  ColdBill turns temperature-logger data into Stripe usage billing.
                  In-range shipment-days are billed at the full rate, bad days are
                  discounted, and every charge links to its evidence and can be disputed.
                </p>

                <div className="hero-ctas">
                  <Link to="/app" className="cb-btn cb-btn--rose">
                    <span>Open live demo</span>
                    <ArrowUpRightIcon size={16} />
                  </Link>
                  <a
                    href="#how"
                    className="hero-text-link"
                    onClick={scrollToHow}
                  >
                    <span>See how it works</span>
                    <ArrowUpRightIcon size={15} />
                  </a>
                </div>
              </div>
            </div>

            <div className="hero-right">
              <div className="hero-glass-panel" aria-label="Sample shipment telemetry preview">
                <div className="hero-location-row">
                  <PinIcon size={16} />
                  <span>Kochi to Rotterdam, tiger prawns</span>
                </div>

                <div className="hero-subcard">
                  <div className="hero-subcard-top">
                    <span className="hero-day-label">Day 2</span>
                    <span className="cb-badge cb-badge--in_range">In range</span>
                  </div>
                  <div className="hero-times-row">
                    <div className="hero-time-col">
                      <span className="hero-time-caption">Start</span>
                      <span className="hero-time-val">00:00</span>
                    </div>
                    <span className="duration-chip duration-chip--mint">
                      <ClockIcon size={12} />
                      <span>0 min</span>
                    </span>
                    <div className="hero-time-col hero-time-col--end">
                      <span className="hero-time-caption">End</span>
                      <span className="hero-time-val">23:30</span>
                    </div>
                  </div>
                  <div className="tick-ruler" aria-hidden="true" />
                </div>

                <div className="hero-subcard">
                  <div className="hero-subcard-top">
                    <span className="hero-day-label">Day 3</span>
                    <span className="cb-badge cb-badge--out_of_range">Out of range</span>
                  </div>
                  <div className="hero-times-row">
                    <div className="hero-time-col">
                      <span className="hero-time-caption">Start</span>
                      <span className="hero-time-val">12:00</span>
                    </div>
                    <span className="duration-chip duration-chip--rose">
                      <ClockIcon size={12} />
                      <span>4h</span>
                    </span>
                    <div className="hero-time-col hero-time-col--end">
                      <span className="hero-time-caption">End</span>
                      <span className="hero-time-val">16:00</span>
                    </div>
                  </div>
                  <div className="tick-ruler" aria-hidden="true" />
                </div>
              </div>
            </div>
          </div>

          <div className="hero-strip">
            {STRIP_ITEMS.map((item) => (
              <div key={item.title} className="hero-strip-item">
                <StripIcon kind={item.kind} size={20} />
                <div className="hero-strip-title">{item.title}</div>
                <div className="hero-strip-desc">{item.desc}</div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <main className="landing-sections">
        <section id="problem" className="landing-section">
          <div className="section-eyebrow">The Problem</div>
          <h2 className="section-heading">
            Cold-chain buyers pay full price for cargo that warmed up on the way.
          </h2>
          <div className="problem-grid">
            <div className="glass-card glass-card--interactive problem-card">
              <h3>Importers</h3>
              <p>They cannot see what happened in transit, only the final bill.</p>
            </div>
            <div className="glass-card glass-card--interactive problem-card">
              <h3>Exporters</h3>
              <p>They cannot prove the shipment stayed cold when a charge is questioned.</p>
            </div>
          </div>
        </section>

        <section id="how" className="landing-section">
          <div className="section-eyebrow">How It Works</div>
          <h2 className="section-heading">
            Four steps from logger readings to verified billing.
          </h2>
          <div className="steps-track">
            {HOW_STEPS.map((step) => (
              <div key={step.num} className="glass-card glass-card--interactive step-card">
                <div className="step-num">{step.num}</div>
                <h3>{step.title}</h3>
                <p>{step.desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="stripe" className="landing-section">
          <div className="section-eyebrow">Built on Stripe</div>
          <h2 className="section-heading">
            Usage-based billing, evidence-linked invoices, and credit notes.
          </h2>
          <div className="stripe-grid">
            {STRIPE_CARDS.map((card) => (
              <div key={card.title} className="glass-card glass-card--interactive stripe-card">
                <h3>{card.title}</h3>
                <p>{card.desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="sample-invoice" className="landing-section">
          <div className="section-eyebrow">Sample Invoice</div>
          <div className="sample-invoice-wrap">
            <div className="glass-card sample-invoice-card">
              <div className="sample-invoice-row">
                <span>4 in-range days x $40.00</span>
                <strong>$160.00</strong>
              </div>
              <div className="sample-invoice-row">
                <span>1 out-of-range day x $10.00</span>
                <strong>$10.00</strong>
              </div>
              <div className="sample-invoice-total">
                <span>Total</span>
                <span>$170.00</span>
              </div>
              <div className="sample-invoice-note">Sample rates, Stripe test mode</div>
            </div>

            <p className="sample-aside">
              Dispute a day and watch it reverse on the invoice.
            </p>
          </div>
        </section>

        <section className="landing-section">
          <div className="glass-panel cta-band">
            <h2>See a disputed day get reversed, live.</h2>
            <Link to="/app" className="cb-btn cb-btn--rose">
              <span>Open live demo</span>
              <ArrowUpRightIcon size={16} />
            </Link>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
