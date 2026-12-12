// Names, times and durations as people read them.

const capitalize = (s = '') => s.charAt(0) + s.slice(1).toLowerCase();

// Cambodian order: family name first. "CHAN Sophea", "ចាន់ សុភា".
export const nameEn = (p) => `${p.lastNameEn} ${capitalize(p.firstNameEn)}`;
export const nameKh = (p) => `${p.lastNameKh} ${p.firstNameKh}`;

// Clock time in Phnom Penh (the services store UTC).
export const time = (iso) =>
  iso
    ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Phnom_Penh' })
    : '';

// "under a second", "42 s", "3 min 5 s", "2 h 10 min", "3 days 4 h"
export function elapsed(fromIso, toIso) {
  const s = (new Date(toIso) - new Date(fromIso)) / 1000;
  if (s < 1) return 'under a second';
  if (s < 60) return `${Math.round(s)} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ${Math.round(s % 60)} s`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ${m % 60} min`;
  return `${Math.floor(h / 24)} days ${h % 24} h`;
}
