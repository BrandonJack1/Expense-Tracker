export function formatMoney(amount: number, currency = 'USD'): string {
  const formatted = Math.abs(amount).toLocaleString('en-US', {
    style: 'currency',
    currency,
  });
  return amount < 0 ? `-${formatted}` : formatted;
}

export function startOfMonthIso(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`;
}

export function formatDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}
