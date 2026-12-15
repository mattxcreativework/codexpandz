const GRADIENTS = [
  'linear-gradient(135deg, #7c5cff, #4f8cff)',
  'linear-gradient(135deg, #4f8cff, #22d3ee)',
  'linear-gradient(135deg, #f472b6, #7c5cff)',
  'linear-gradient(135deg, #34d399, #22d3ee)',
  'linear-gradient(135deg, #f59e0b, #f472b6)',
  'linear-gradient(135deg, #22d3ee, #7c5cff)'
];

export function initials(name: string | null | undefined, email: string): string {
  const base = name?.trim() || email.split('@')[0] || '?';
  const parts = base.split(/[\s._-]+/).filter(Boolean);

  const letters =
    (parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[1]?.[0] ?? '' : '');

  return (letters || base.slice(0, 2)).toUpperCase();
}

export function avatarGradient(seed: string): string {
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) % 997;
  }
  return GRADIENTS[hash % GRADIENTS.length] ?? GRADIENTS[0]!;
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  }).format(new Date(iso));
}

const relative = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' });

export function timeAgo(iso: string): string {
  const diffMs = Date.now() - Date.parse(iso);
  const minutes = Math.round(diffMs / 60_000);

  if (minutes < 1) return 'agora mesmo';
  if (minutes < 60) return relative.format(-minutes, 'minute');

  const hours = Math.round(minutes / 60);
  if (hours < 24) return relative.format(-hours, 'hour');

  const days = Math.round(hours / 24);
  if (days < 30) return relative.format(-days, 'day');

  return formatDate(iso);
}

export function greeting(date = new Date()): string {
  const hour = date.getHours();
  if (hour < 12) return 'Bom dia';
  if (hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

export function displayName(name: string | null | undefined, email: string): string {
  if (name && name.trim()) return name.trim();
  const local = email.split('@')[0] ?? 'usuário';
  return local.charAt(0).toUpperCase() + local.slice(1);
}
