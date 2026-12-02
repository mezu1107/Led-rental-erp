export const formatCurrency = (amount: number): string =>
  `Rs ${Math.round(Number(amount) || 0).toLocaleString('en-PK')}`;

export const formatCompactCurrency = (amount: number): string => {
  const n = Number(amount) || 0;
  if (Math.abs(n) >= 1_000_000) return `Rs ${(n / 1_000_000).toFixed(2)}M`;
  if (Math.abs(n) >= 1_000) return `Rs ${(n / 1_000).toFixed(1)}K`;
  return formatCurrency(n);
};
