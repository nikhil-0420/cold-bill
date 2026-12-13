import { Navbar } from '../components/Navbar.jsx';
import { Footer } from '../components/Footer.jsx';

export function LandingPage() {
  return (
    <div className="cb-backdrop">
      <div className="cb-fluted-layer" aria-hidden="true" />
      <Navbar variant="landing" />
      <main style={{ position: 'relative', zIndex: 10 }}>
        <section id="hero" style={{ minHeight: '85dvh', padding: '40px 32px' }}>
          <h1>Bill only for the cold chain that held.</h1>
        </section>
      </main>
      <Footer />
    </div>
  );
}
