export function formatLkr(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) {
    return 'Unpriced';
  }
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount);
  return `LKR ${formatted}`;
}

export function formatLkrCompact(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) {
    return 'Unpriced';
  }
  if (Math.abs(amount) >= 1_000_000) {
    return `LKR ${(amount / 1_000_000).toFixed(2)}M`;
  }
  if (Math.abs(amount) >= 1_000) {
    return `LKR ${(amount / 1_000).toFixed(1)}K`;
  }
  return formatLkr(amount);
}

export function formatDateShort(isoOrDate: string | null | undefined): string {
  if (!isoOrDate) return '—';
  const dt = new Date(isoOrDate);
  if (Number.isNaN(dt.getTime())) return isoOrDate;
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(dt);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(dt);
}

export function getBadgeTone(
  status: string,
): 'success' | 'warning' | 'danger' | 'info' | 'orange' | 'neutral' {
  const s = status.toLowerCase();
  if (
    s.includes('verified') ||
    s.includes('active') ||
    s.includes('accepted') ||
    s.includes('approved') ||
    s.includes('paidacknowledged') ||
    s.includes('reconciled') ||
    s.includes('acknowledged') ||
    s.includes('sent') ||
    s.includes('resolved') ||
    s === 'pass' ||
    s === 'ready' ||
    s === 'completed' ||
    s === 'published'
  ) {
    return 'success';
  }
  if (
    s.includes('suspend') ||
    s.includes('reject') ||
    s.includes('disput') ||
    s.includes('fail') ||
    s.includes('expired') ||
    s.includes('revok') ||
    s.includes('blocked') ||
    s.includes('reopen') ||
    s.includes('cancel') ||
    s.includes('notselected') ||
    s.includes('unpriced') ||
    s.includes('withdrawn')
  ) {
    return 'danger';
  }
  if (
    s.includes('pending') ||
    s.includes('needs') ||
    s.includes('waiting') ||
    s.includes('appeal') ||
    s.includes('proposed') ||
    s.includes('draft') ||
    s.includes('return') ||
    s.includes('delayed') ||
    s === 'conditional' ||
    s.includes('open')
  ) {
    return 'warning';
  }
  if (
    s.includes('tendering') ||
    s.includes('direct') ||
    s.includes('submitted') ||
    s.includes('inspected') ||
    s.includes('reported') ||
    s.includes('assessed') ||
    s.includes('inprogress') ||
    s.includes('paidsent')
  ) {
    return 'info';
  }
  if (s.includes('handover') || s.includes('handedover') || s.includes('private')) {
    return 'orange';
  }
  return 'neutral';
}
