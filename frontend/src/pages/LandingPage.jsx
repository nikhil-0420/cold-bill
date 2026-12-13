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

export function LandingPage() {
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
          <div className="hero-ribbon hero-ribbon--one" aria-hidden="true" />
          <div className="hero-ribbon hero-ribbon--two" aria-hidden="true" />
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
                    <span className="duration-chip">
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
                    <span className="duration-chip">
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

      <Footer />
    </div>
  );
}
