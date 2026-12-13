import { ColdBillLogo } from './Icons.jsx';

export function Footer() {
  return (
    <footer className="cb-footer">
      <div className="cb-footer-brand">
        <ColdBillLogo size={20} />
        <span>ColdBill</span>
      </div>
      <div>Built for Make it Count, Stripe x The Product Folks</div>
      <div>Stripe test mode. No real payments are made.</div>
    </footer>
  );
}
