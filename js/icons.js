// Crisp inline SVG icon library — zero external icon dependencies

const svg = (inner, viewBox = '0 0 24 24', extra = '') =>
  `<svg viewBox="${viewBox}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${inner}</svg>`;

export const Icons = {
  play: svg('<polygon points="6 4 20 12 6 20 6 4" fill="currentColor" stroke="none"/>'),
  arrowRight: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  arrowLeft: svg('<path d="M19 12H5M11 18l-6-6 6-6"/>'),
  back: svg('<path d="M15 18l-6-6 6-6"/>'),
  check: svg('<path d="M20 6L9 17l-5-5" stroke-width="3"/>'),
  cross: svg('<path d="M18 6L6 18M6 6l12 12" stroke-width="2.8"/>'),
  flame: svg('<path d="M12 2c.6 3.6-2 5.4-2 8.2a3.5 3.5 0 0 0 6.8 1.2c.4 1 .7 2 .7 3.1a5.5 5.5 0 0 1-11 0C6.5 9.5 11.2 6.8 12 2z" fill="currentColor" stroke="none"/>'),
  sparkle: svg('<path d="M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2L12 2z" fill="currentColor" stroke="none"/>'),
  trophy: svg('<path d="M6 9H4a2 2 0 0 1-2-2V5h4M18 9h2a2 2 0 0 0 2-2V5h-4M6 4h12v5a6 6 0 0 1-12 0V4zM12 15v4M8 21h8"/>'),
  timer: svg('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/>'),
  bolt: svg('<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" fill="currentColor" stroke="none"/>'),
  heart: svg('<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z" fill="currentColor" stroke="none"/>'),
  flag: svg('<path d="M4 22V4M4 4h12l-2 4 2 4H4" fill="currentColor" fill-opacity="0.28"/>'),
  bookmark: svg('<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/>'),
  bookmarkFill: svg('<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z" fill="currentColor"/>'),
  sign: svg('<path d="M12 2.5l9.5 9.5L12 21.5 2.5 12 12 2.5z" fill="currentColor" fill-opacity="0.22"/><path d="M12 8v5M12 16h.01" stroke-width="2.6"/>'),
  clipboard: svg('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2M9 11h6M9 15h4"/>'),
  garage: svg('<path d="M3 10l9-6 9 6v10H3V10z"/><path d="M7 20v-7h10v7M7 16h10"/>'),
  database: svg('<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>'),
  grid: svg('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'),
  zoom: svg('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3M11 8v6M8 11h6"/>'),
  volumeOn: svg('<path d="M11 5L6 9H2v6h4l5 4V5z" fill="currentColor" fill-opacity="0.22"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a9.5 9.5 0 0 1 0 14"/>'),
  volumeOff: svg('<path d="M11 5L6 9H2v6h4l5 4V5z" fill="currentColor" fill-opacity="0.22"/><path d="M22 9l-6 6M16 9l6 6"/>'),
  sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  moon: svg('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" fill="currentColor" fill-opacity="0.22"/>'),
  refresh: svg('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>'),
  download: svg('<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>'),
  upload: svg('<path d="M12 15V3M7 8l5-5 5 5M4 20h16"/>'),
  trash: svg('<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>'),
  target: svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>'),
  shield: svg('<path d="M12 2l8 4v6c0 5-3.4 9.5-8 10-4.6-.5-8-5-8-10V6l8-4z" fill="currentColor" fill-opacity="0.2"/>'),
  award: svg('<circle cx="12" cy="9" r="6"/><path d="M8.5 14L7 22l5-3 5 3-1.5-8"/>'),
  checkCircle: svg('<circle cx="12" cy="12" r="9"/><path d="M8.5 12.5l2.5 2.5 4.5-5" stroke-width="2.6"/>'),
  edit: svg('<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/>'),
  car: `<svg viewBox="0 0 40 24" fill="none" aria-hidden="true">
    <path d="M5 16L8.5 7.5C9.2 5.9 10.7 5 12.4 5h12.2c1.6 0 3.1.8 4 2.2L32 12l4.5 1.3c1.5.4 2.5 1.8 2.5 3.3V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-1a1 1 0 0 1 2-1z" fill="#10b981" stroke="#ecfdf5" stroke-width="1.6"/>
    <path d="M11 7.5h11.5l3 4.5H9.5l1.5-4.5z" fill="#0f172a"/>
    <circle cx="11" cy="18.5" r="3.6" fill="#0f172a" stroke="#f8fafc" stroke-width="1.8"/>
    <circle cx="29.5" cy="18.5" r="3.6" fill="#0f172a" stroke="#f8fafc" stroke-width="1.8"/>
    <rect x="35" y="13.5" width="3.5" height="2" rx="1" fill="#fde047"/>
  </svg>`
};
