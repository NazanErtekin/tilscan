// Flat illustrations from the design: the shop's QR stand with a cup (plain theme and
// empty home) and the Christmas tree with gifts (home in the Christmas theme).
// Decorative only, so hidden from screen readers.

// A fixed, made-up QR-like pattern (21 x 21) with the three finder squares.
const CELLS = (() => {
  const n = 21;
  const out: [number, number][] = [];
  const finder = (r: number, c: number) =>
    [0, 14].some((r0) => [0, 14].some((c0) => !(r0 === 14 && c0 === 14) && r >= r0 && r < r0 + 7 && c >= c0 && c < c0 + 7));
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (finder(r, c)) {
        const rr = r % 14, cc = c % 14;
        const ring = rr === 0 || rr === 6 || cc === 0 || cc === 6;
        const core = rr >= 2 && rr <= 4 && cc >= 2 && cc <= 4;
        if (ring || core) out.push([r, c]);
      } else if (((r * 7 + c * 13 + r * c) % 5 === 0) !== ((r + c) % 3 === 0)) {
        out.push([r, c]);
      }
    }
  }
  return out;
})();

export function QrPattern({ x, y, size, color = "#0b3b30" }: { x: number; y: number; size: number; color?: string }) {
  const s = size / 21;
  return (
    <g fill={color}>
      {CELLS.map(([r, c]) => (
        <rect key={`${r}-${c}`} x={x + c * s} y={y + r * s} width={s + 0.2} height={s + 0.2} />
      ))}
    </g>
  );
}

/** QR card on a counter with a yellow cup. `label` is the text on top of the card. */
export function QrStand({ label = "Scan to pay", className = "" }: { label?: string; className?: string }) {
  return (
    <svg viewBox="0 0 300 190" className={className} aria-hidden="true">
      <rect x="20" y="150" width="260" height="12" fill="#17604b" />
      <rect x="40" y="162" width="220" height="22" fill="#062a21" />
      <rect x="70" y="10" width="110" height="140" rx="8" fill="white" />
      <text x="125" y="32" textAnchor="middle" fontSize="13" fontWeight="600" fill="#0b3b30" fontFamily="var(--font-jost)">
        {label}
      </text>
      <QrPattern x={88} y={42} size={74} />
      <text x="125" y="138" textAnchor="middle" fontSize="10" fill="#0b3b30" fontFamily="var(--font-jost)">
        VietQR
      </text>
      <path d="M200 112h46v20a18 18 0 0 1-18 18h-10a18 18 0 0 1-18-18z" fill="#f7c548" />
      <path d="M246 118h6a9 9 0 0 1 0 18h-6" fill="none" stroke="#f7c548" strokeWidth="5" />
    </svg>
  );
}

/** Christmas tree with lights, a star and two gifts (one with a QR). */
export function Tree({ className = "" }: { className?: string }) {
  const tiers = [
    { y: 30, w: 40, h: 34 },
    { y: 52, w: 64, h: 38 },
    { y: 78, w: 88, h: 42 },
    { y: 106, w: 112, h: 44 },
  ];
  return (
    <svg viewBox="0 0 220 190" className={className} aria-hidden="true">
      <ellipse cx="110" cy="178" rx="90" ry="6" fill="#062a21" opacity="0.35" />
      <rect x="102" y="146" width="16" height="30" fill="#6b4226" />
      {tiers.map((t, i) => (
        <path key={i} d={`M110 ${t.y} L${110 + t.w / 2} ${t.y + t.h} L${110 - t.w / 2} ${t.y + t.h} Z`} fill={i % 2 ? "#17604b" : "#2e8b67"} />
      ))}
      {tiers.map((t, i) => (
        <g key={`l${i}`}>
          <path d={`M${110 - t.w / 2 + 8} ${t.y + t.h - 6} Q110 ${t.y + t.h + 2} ${110 + t.w / 2 - 8} ${t.y + t.h - 6}`} fill="none" stroke="#f7c548" strokeWidth="1.5" />
          {[0.2, 0.4, 0.6, 0.8].map((p) => (
            <circle key={p} cx={110 - t.w / 2 + 8 + p * (t.w - 16)} cy={t.y + t.h - 3 + Math.sin(p * Math.PI) * 2} r="2.6" fill="#f7c548" />
          ))}
        </g>
      ))}
      <circle cx="92" cy="98" r="4" fill="#b3162f" />
      <circle cx="128" cy="124" r="4" fill="#b3162f" />
      <circle cx="104" cy="136" r="4" fill="white" />
      <circle cx="120" cy="80" r="3.5" fill="white" />
      <circle cx="110" cy="24" r="14" fill="#f7c548" opacity="0.25" />
      <path d="M110 12l3.5 7.5 8 .9-6 5.4 1.7 8-7.2-4.1-7.2 4.1 1.7-8-6-5.4 8-.9z" fill="#f7c548" />
      <rect x="44" y="150" width="34" height="28" fill="#b3162f" />
      <rect x="58" y="150" width="6" height="28" fill="#f4f8f6" />
      <rect x="138" y="144" width="40" height="34" fill="#f7c548" />
      <rect x="152" y="144" width="6" height="34" fill="#b3162f" opacity="0.8" />
      <rect x="146" y="150" width="24" height="24" fill="white" />
      <QrPattern x={148} y={152} size={20} />
    </svg>
  );
}
