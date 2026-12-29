/** Human-readable countdown; the inbox is read by someone, not by a machine. */
export function formatCountdown(seconds: number | null): string {
  if (seconds === null) return '';
  if (seconds <= 0) return 'caducada';
  if (seconds < 60) return `caduca en ${seconds} s`;

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `caduca en ${minutes} min`;

  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `caduca en ${hours} h`;
  return `caduca en ${Math.floor(hours / 24)} días`;
}
