const LABELS = {
  in_range: 'In Range',
  out_of_range: 'Out of Range',
  provisional: 'Provisional',
  disputed: 'Disputed',
  created: 'Created',
  billed: 'Billed',
  invoiced: 'Invoiced',
  closed: 'Closed',
  preview: 'Preview',
  open: 'Open',
  paid: 'Paid',
  void: 'Void',
  upheld: 'Upheld',
  rejected: 'Rejected',
  duplicate: 'Duplicate',
};

export function StatusBadge({ value }) {
  if (!value) return null;
  const label = LABELS[value] || value;
  return <span className={`badge badge-${value}`}>{label}</span>;
}
