const RIFT_ICO = {
  descent: `<path d="M-13 -9 H13 L0 12 Z" fill="#c45cff" stroke="#1a0a1e" stroke-width="2"/>`,
  mini: `<circle r="15" fill="#3a0e12" stroke="#e5806f" stroke-width="2"/><text text-anchor="middle" dominant-baseline="central" font-size="20" fill="#f0d0c8">☠</text>`,
  boss: `<circle r="17" fill="#2a0a0e" stroke="#f4d48e" stroke-width="2.5"/><text text-anchor="middle" dominant-baseline="central" font-size="20" fill="#f4d48e">♛</text>`,
  chest: `<rect x="-14" y="-9" width="28" height="20" rx="3" fill="#6a4a1e" stroke="#f4d48e" stroke-width="2"/><path d="M-14 -1 H14" stroke="#f4d48e" stroke-width="2"/><rect x="-3" y="-3" width="6" height="6" fill="#f4d48e"/>`,
  open: `<rect x="-14" y="-4" width="28" height="15" rx="3" fill="#3e2c14" stroke="#8a7648" stroke-width="2"/><path d="M-14 -4 L-10 -14 H14 L14 -4" fill="none" stroke="#8a7648" stroke-width="2"/>`,
  beacon: `<circle r="20" fill="#3a2a10" stroke="#f4d48e" stroke-width="2"/><path d="M-5 14 L-3 -10 H3 L5 14 Z" fill="#b8a070" stroke="#3a2a10" stroke-width="2"/><path d="M-6 -10 H6 L0 -17 Z" fill="#f4a43a"/><path d="M-12 12 Q0 6 12 12" stroke="#e8c870" stroke-width="2.5" fill="none"/>`,
  beaconDone: `<circle r="20" fill="#2a2010" stroke="#6a5a3a" stroke-width="2"/><path d="M-5 14 L-4 4 H4 L5 14 Z" fill="#6a5a3a"/><path d="M-12 10 Q0 2 12 10" stroke="#c8a860" stroke-width="3" fill="none"/>`,
  sandStir: `<circle r="16" fill="none" stroke="#e8c870" stroke-width="2" stroke-dasharray="3 3"/><path d="M-9 0 Q-4 -5 0 0 Q4 5 9 0" stroke="#e8c870" stroke-width="2.5" fill="none"/>`,
  brazier: `<circle r="24" fill="#0e1822" stroke="#9ad0ff" stroke-width="2" stroke-dasharray="4 3" opacity=".9"/><image href="assets/field/brazier-off.svg" x="-24" y="-26" width="48" height="48"/>`,
  brazierLit: `<circle r="26" fill="#ff9a30" opacity=".35"/><circle r="24" fill="none" stroke="#ffb040" stroke-width="2.5"/><image href="assets/field/brazier-on.svg" x="-24" y="-28" width="48" height="48"/>`,
  exit: `<ellipse rx="12" ry="16" fill="#2a0a2e" stroke="#c45cff" stroke-width="2.5"/><ellipse rx="6" ry="10" fill="#c45cff" opacity=".55"/>`,
};
Object.assign(RIFT_ICO, {
  keeperGlow: `<circle r="24" fill="#c4ff6a" opacity=".18"/><circle r="20" fill="#1c2a10" stroke="#c4ff6a" stroke-width="2.5"/><path d="M-9 8 Q-4 -2 -8 -12 M0 10 V-13 M9 8 Q4 -2 8 -12 M-8 -4 L-14 -9 M8 -4 L14 -9" stroke="#c4ff6a" stroke-width="2.2" fill="none" stroke-linecap="round"/>`,
  lab: `<rect x="-15" y="-13" width="30" height="26" rx="3" fill="#2a2e38" stroke="#9ad0ff" stroke-width="2"/><rect x="-6" y="-2" width="12" height="15" fill="#11151c" stroke="#9ad0ff" stroke-width="1.5"/><path d="M-11 -8 H11" stroke="#9ad0ff" stroke-width="1.5"/>`,
  sign: `<rect x="-11" y="-12" width="22" height="13" rx="2" fill="#8a6a3a" stroke="#2a1a0a" stroke-width="2"/><path d="M0 1 V13" stroke="#2a1a0a" stroke-width="3"/><path d="M-6 -7 H6 M-6 -4 H3" stroke="#2a1a0a" stroke-width="1.4"/>`,
  roots: `<path d="M-18 14 Q-8 2 -14 -14 M-4 16 Q2 0 -4 -16 M10 16 Q4 2 12 -14 M-14 -2 Q0 -8 14 2 M-16 8 Q0 4 16 10" stroke="#8a5a2e" stroke-width="3.2" fill="none" stroke-linecap="round"/><path d="M-12 -8 Q-2 -2 10 -10" stroke="#5a3a1e" stroke-width="2.5" fill="none"/>`,
});
Object.assign(RIFT_ICO, {
  gcGate: `<rect x="-15" y="-14" width="30" height="28" rx="3" fill="#2a2238" stroke="#c9a35a" stroke-width="2"/><path d="M-8 14 V-2 A8 8 0 0 1 8 -2 V14" fill="#120c1a" stroke="#c9a35a" stroke-width="2"/>`,
  gcOil: `<rect x="-11" y="-12" width="22" height="24" rx="4" fill="#5a4a1a" stroke="#2a1a0a" stroke-width="2"/><path d="M-11 -4 H11 M-11 4 H11" stroke="#2a1a0a" stroke-width="2"/>`,
  gcOilLit: `<circle r="16" fill="#ff7a20" opacity=".4"/><path d="M0 -14 C8 -4 10 2 6 10 C2 14 -6 14 -8 8 C-10 0 -4 -4 0 -14 Z" fill="#ff9a30" stroke="#7a2a00" stroke-width="2"/>`,
  gc_tavern: `<rect x="-13" y="-6" width="26" height="18" fill="#6a4220" stroke="#2a1a0a" stroke-width="2"/><path d="M-15 -6 L0 -16 L15 -6 Z" fill="#8a5a2a" stroke="#2a1a0a" stroke-width="2"/><path d="M-4 12 V2 H4 V12" fill="#2a1a0a"/>`,
  gc_den: `<circle r="14" fill="#3a2430" stroke="#c45c8a" stroke-width="2"/><path d="M-6 -2 Q0 -8 6 -2 M-5 5 Q0 9 5 5" stroke="#c45c8a" stroke-width="2" fill="none"/>`,
  gc_market: `<path d="M-14 -4 H14 L10 -12 H-10 Z" fill="#c9a35a" stroke="#2a1a0a" stroke-width="2"/><rect x="-12" y="-4" width="24" height="14" fill="#8a6a2a" stroke="#2a1a0a" stroke-width="2"/>`,
});
Object.assign(RIFT_ICO, {
  gy_tavern: RIFT_ICO.gc_tavern,
  gy_elder: `<path d="M-15 14 V-2 L0 -16 L15 -2 V14 Z" fill="#6a5a3a" stroke="#e8c98a" stroke-width="2"/><rect x="-4" y="2" width="8" height="12" fill="#2a2016"/><rect x="6" y="-2" width="6" height="6" fill="#ffd27a"/>`,
  gy_coffin: `<path d="M-8 -16 H8 L13 -6 L8 16 H-8 L-13 -6 Z" fill="#3e2c3c" stroke="#b9a0c8" stroke-width="2"/><path d="M0 -9 V6 M-5 -3 H5" stroke="#b9a0c8" stroke-width="2"/>`,
  gy_glow: `<circle r="20" fill="#dff6ff" opacity=".22"><animate attributeName="r" values="14;22;14" dur="1.6s" repeatCount="indefinite"/></circle><circle r="7" fill="#f4fdff" opacity=".95"><animate attributeName="opacity" values=".55;1;.55" dur="1.6s" repeatCount="indefinite"/></circle>`,
  gy_crypt: `<rect x="-16" y="-10" width="32" height="24" fill="#2a2630" stroke="#9a8ac0" stroke-width="2"/><path d="M-18 -10 L0 -20 L18 -10" fill="#3a3448" stroke="#9a8ac0" stroke-width="2"/><rect x="-5" y="2" width="10" height="12" fill="#120e18"/>`,
  gy_cathedral: `<rect x="-14" y="-6" width="28" height="20" fill="#32283c" stroke="#c9a35a" stroke-width="2"/><path d="M0 -22 V-6 M-6 -14 H6" stroke="#c9a35a" stroke-width="2.5"/><path d="M-4 14 V4 A4 4 0 0 1 4 4 V14" fill="#120e18"/>`,
  gy_grave: `<circle r="18" fill="#bfe8ff" opacity=".28"/><path d="M-9 14 V-4 A9 9 0 0 1 9 -4 V14 Z" fill="#9aa4a8" stroke="#dff4ff" stroke-width="2"/><path d="M-4 0 H4 M0 -5 V6" stroke="#2a3038" stroke-width="1.6"/>`,
});
const F3_ICON = {
  altar: `<rect x="-13" y="-2" width="26" height="12" rx="2" fill="#6a6470" stroke="#2a2630" stroke-width="2"/><rect x="-9" y="-9" width="18" height="8" rx="1.5" fill="#857e8c" stroke="#2a2630" stroke-width="2"/><circle cy="-13" r="3" fill="#c45cff" opacity=".7"/>`,
  chest: `<rect x="-13" y="-8" width="26" height="18" rx="3" fill="#6a4a1e" stroke="#f4d48e" stroke-width="2"/><path d="M-13 0 H13" stroke="#f4d48e" stroke-width="2"/><rect x="-3" y="-3" width="6" height="6" fill="#f4d48e"/>`,
  bear: `<path d="M-12 5 L-8 -6 L-4 4 L0 -6 L4 4 L8 -6 L12 5Z" fill="#9aa0a8" stroke="#2a2e34" stroke-width="1.5"/><path d="M-13 7 H13" stroke="#2a2e34" stroke-width="2.5"/>`,
  wire: `<circle cx="-13" r="3" fill="#7a5a34"/><circle cx="13" r="3" fill="#7a5a34"/><path d="M-13 0 H13" stroke="#e8e0c8" stroke-width="1.6" stroke-dasharray="4 2"/>`,
  boulder: `<circle r="14" fill="#8a847a" stroke="#3a362e" stroke-width="2.5"/><path d="M-6 -5 L3 -9 M-9 3 L0 6 M4 -1 L9 4" stroke="#5a564e" stroke-width="1.5" fill="none"/>`,
  patrol: `<circle r="14" fill="#2a1a12" stroke="#c8643a" stroke-width="2.5"/><path d="M-8 6 L0 -9 L8 6Z" fill="#c8643a"/><path d="M-3 3 H3" stroke="#2a1a12" stroke-width="2"/>`,
  hunter: `<circle r="15" fill="#1a1220" stroke="#8a4a5a" stroke-width="2.5"/><path d="M-9 -2 Q0 -9 9 -2 Q0 5 -9 -2Z" fill="#d8a0b0"/><circle r="2.6" cy="-2" fill="#1a1220"/><text y="13" text-anchor="middle" font-size="11" fill="#d8a0b0" font-family="Kelly Slab, Georgia, serif">???</text>`,
};
