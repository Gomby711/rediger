// Small inline SVG icon set — replaces emoji glyphs with a consistent,
// professional icon language (stroke-based, matches the rest of the UI).
const svg = (inner: string, viewBox = "0 0 24 24") =>
  `<svg viewBox="${viewBox}" fill="none" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;

export const icons = {
  close: svg(`<path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`),
  download: svg(
    `<path d="M12 4v11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M7 11l5 5 5-5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 19h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
  ),
  upload: svg(
    `<path d="M12 20V9" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M7 13l5-5 5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 5h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
  ),
  plus: svg(`<path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`),
  minus: svg(`<path d="M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`),
  hand: svg(
    `<path d="M8 12V6a1.5 1.5 0 0 1 3 0v5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M11 11V4.5a1.5 1.5 0 0 1 3 0V11" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M14 11.2V5.5a1.5 1.5 0 0 1 3 0V13" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M8 12l-1.6-1.6a1.4 1.4 0 0 0-2 2L8 16.5c1.2 1.2 2 2.5 5 2.5 3.5 0 5-2 5-5.5V9" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`,
  ),
  reset: svg(
    `<path d="M3 12a9 9 0 1 0 3-6.7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M3 4v5h5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  ),
  lock: svg(
    `<rect x="5" y="11" width="14" height="9" rx="2" stroke="currentColor" stroke-width="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
  ),
  check: svg(`<path d="M5 13l4 4L19 7" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`),
  sun: svg(
    `<circle cx="12" cy="12" r="4" stroke="currentColor" stroke-width="2"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
  ),
  moon: svg(`<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>`),
  command: svg(
    `<path d="M9 3a2 2 0 1 1 2 2v4M15 3a2 2 0 1 0-2 2v4M9 21a2 2 0 1 0 2-2v-4M15 21a2 2 0 1 1-2-2v-4M9 9h6v6H9z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>`,
  ),
  bolt: svg(`<path d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" fill="none"/>`),
  gauge: svg(
    `<path d="M4 15a8 8 0 1 1 16 0" stroke="currentColor" stroke-width="1.6"/><path d="M12 15l3.5-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>`,
  ),
  chevron: svg(`<path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`),
  shield: svg(
    `<path d="M12 3l7 3v5c0 4.5-3 7.5-7 10-4-2.5-7-5.5-7-10V6l7-3Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>`,
  ),
  warning: svg(`<path d="M12 3 2 20h20L12 3Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 10v4.5M12 17.5v.01" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`),
  error: svg(`<circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.8"/><path d="M9 9l6 6M15 9l-6 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`),
  info: svg(`<circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.8"/><path d="M12 11v5.5M12 7.5v.01" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`),
  layers: svg(`<path d="M12 3 2 8l10 5 10-5-10-5Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M2 13l10 5 10-5" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>`),
  grip: svg(`<circle cx="9" cy="6" r="1.4" fill="currentColor"/><circle cx="15" cy="6" r="1.4" fill="currentColor"/><circle cx="9" cy="12" r="1.4" fill="currentColor"/><circle cx="15" cy="12" r="1.4" fill="currentColor"/><circle cx="9" cy="18" r="1.4" fill="currentColor"/><circle cx="15" cy="18" r="1.4" fill="currentColor"/>`),
  up: svg(`<path d="M6 15l6-6 6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`),
  down: svg(`<path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`),
  trash: svg(`<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`),
  eye: svg(`<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.7"/>`),
  file: svg(`<path d="M14 3H6v18h12V7l-4-4Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M14 3v4h4" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>`),
  pages: svg(`<rect x="7" y="3" width="13" height="16" rx="2" stroke="currentColor" stroke-width="1.7"/><path d="M4 7v12a2 2 0 0 0 2 2h10" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>`),
  ruler: svg(`<path d="M3 17 17 3l4 4L7 21l-4-4Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>`),
  stop: svg(`<rect x="6" y="6" width="12" height="12" rx="2" stroke="currentColor" stroke-width="2"/>`),
  zoom: svg(`<circle cx="11" cy="11" r="6.5" stroke="currentColor" stroke-width="1.8"/><path d="M16 16l4.5 4.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`),
} as const;

export type IconName = keyof typeof icons;
