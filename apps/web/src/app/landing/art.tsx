// Landing page drawings (design pages 3-5). All decorative, so hidden from screen readers.

import type { ReactNode } from "react";
import { QrPattern } from "../app/art";

const CX = 200;
// Branch tiers, top to bottom: apex y, bottom y, half width, color.
const TIERS = [
  { a: 58, b: 166, hw: 72, fill: "#2b8f72" },
  { a: 112, b: 253, hw: 104, fill: "#217c62" },
  { a: 180, b: 341, hw: 135, fill: "#1b6b53" },
  { a: 255, b: 428, hw: 161, fill: "#176049" },
];
// Strings of bulbs, top to bottom.
const STRINGS = [
  { y: 138, hw: 32, n: 5 },
  { y: 226, hw: 64, n: 7 },
  { y: 312, hw: 92, n: 9 },
  { y: 396, hw: 108, n: 10 },
].map((s) => ({
  ...s,
  bulbs: Array.from({ length: s.n }, (_, k) => {
    const t = (k / (s.n - 1)) * 2 - 1;
    return { x: CX + t * s.hw, y: s.y + 12 * (1 - t * t) };
  }),
}));
const BULBS = STRINGS.flatMap((s) => s.bulbs);
export const BULB_COUNT = BULBS.length;
const BAUBLES: [number, number, string][] = [
  [180, 197, "#b3162f"],
  [234, 183, "#f3b52f"],
  [146, 272, "#f3b52f"],
  [201, 280, "#b3162f"],
  [248, 274, "#ffffff"],
  [115, 356, "#b3162f"],
  [173, 368, "#ffffff"],
  [234, 363, "#f3b52f"],
  [283, 355, "#b3162f"],
];

function tierPath({ a, b, hw }: { a: number; b: number; hw: number }) {
  const h = b - a;
  const side = (s: 1 | -1) =>
    `C${CX + s * hw * 0.2} ${a + h * 0.5} ${CX + s * hw * 0.6} ${b - h * 0.16} ${CX + s * hw} ${b - 14}`;
  return {
    whole:
      `M${CX} ${a}${side(-1)}Q${CX - hw * 0.7} ${b + 6} ${CX - hw * 0.45} ${b - 4}Q${CX - hw * 0.22} ${b + 12} ${CX} ${b - 1}` +
      `Q${CX + hw * 0.22} ${b + 12} ${CX + hw * 0.45} ${b - 4}Q${CX + hw * 0.7} ${b + 6} ${CX + hw} ${b - 14}` +
      `C${CX + hw * 0.6} ${b - h * 0.16} ${CX + hw * 0.2} ${a + h * 0.5} ${CX} ${a}Z`,
    shade: `M${CX} ${a}${side(1)}Q${CX + hw * 0.7} ${b + 6} ${CX + hw * 0.45} ${b - 4}Q${CX + hw * 0.2} ${b - h * 0.4} ${CX} ${a}Z`,
  };
}

const star = (cx: number, cy: number, r: number, inner = 0.5) =>
  Array.from({ length: 10 }, (_, i) => {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * inner : r;
    // Fixed decimals: server and browser must print the same text.
    return `${(cx + rr * Math.cos(angle)).toFixed(2)},${(cy + rr * Math.sin(angle)).toFixed(2)}`;
  }).join(" ");

/** The hero tree. `lit` holds the bulbs that are on; the star glows when all are. */
export function GiftTree({ lit, className = "" }: { lit: number[]; className?: string }) {
  const all = lit.length === BULB_COUNT;
  const fade = "transition-opacity duration-500";
  return (
    <svg viewBox="0 0 400 500" className={className} aria-hidden="true">
      <ellipse cx={CX} cy="481" rx="178" ry="13" fill="#dbe8e2" />
      <rect x="180" y="415" width="40" height="64" fill="#7a4a2b" />
      <rect x="200" y="415" width="20" height="64" fill="#633a20" />
      {[...TIERS].reverse().map((t) => {
        const p = tierPath(t);
        return (
          <g key={t.a}>
            <path d={p.whole} fill={t.fill} />
            <path d={p.shade} fill="#062a21" opacity="0.16" />
          </g>
        );
      })}
      {BAUBLES.map(([x, y, fill]) => (
        <g key={`${x}-${y}`}>
          <path d={`M${x} ${y - 20}v10`} stroke="#062a21" strokeWidth="2" />
          <circle cx={x} cy={y} r="11" fill={fill} />
          <circle cx={x - 4} cy={y - 4} r="2.5" fill="white" opacity="0.5" />
        </g>
      ))}
      {STRINGS.map((s) => (
        <path key={s.y} d={`M${CX - s.hw} ${s.y}Q${CX} ${s.y + 24} ${CX + s.hw} ${s.y}`} fill="none" stroke="#0b3b30" strokeWidth="2" />
      ))}
      {BULBS.map((b, i) => (
        <g key={i} data-bulb={i} data-lit={lit.includes(i)}>
          <circle cx={b.x} cy={b.y} r="4.5" fill="#8fb5a6" />
          <g className={fade} opacity={lit.includes(i) ? 1 : 0}>
            {/* Mixed speeds and starting points, so the bulbs don't blink together. */}
            <g className="twinkle" style={{ animationDuration: `${2 + (i % 5) * 0.3}s`, animationDelay: `${-(i % 7) * 0.4}s` }}>
              <circle cx={b.x} cy={b.y} r="10" fill="#f7c548" opacity="0.45" />
              <circle cx={b.x} cy={b.y} r="5" fill="#ffdf7e" />
            </g>
          </g>
        </g>
      ))}
      <circle cx={CX} cy="42" r="40" fill="#f7c548" className={fade} opacity={all ? 0.35 : 0} />
      <polygon points={star(CX, 44, 31)} fill={all ? "#f7c548" : "#d9b65a"} stroke={all ? "#f7c548" : "#d9b65a"} strokeWidth="5" strokeLinejoin="round" />

      {/* Red gift */}
      <rect x="62" y="424" width="82" height="56" fill="#b3162f" />
      <rect x="56" y="412" width="94" height="14" fill="#cc2540" />
      <rect x="97" y="412" width="12" height="68" fill="white" />
      <path d="M103 412c-30 0-32-26-14-24 10 1 14 24 14 24s4-23 14-24c18-2 16 24-14 24z" fill="none" stroke="white" strokeWidth="6" />
      {/* Gold gift with a QR code */}
      <rect x="256" y="404" width="90" height="76" fill="#f3b52f" />
      <rect x="250" y="390" width="102" height="16" fill="#ffc94f" />
      <path d="M301 390c-30 0-32-26-14-24 10 1 14 24 14 24s4-23 14-24c18-2 16 24-14 24z" fill="none" stroke="#b3162f" strokeWidth="6" />
      <rect x="277" y="416" width="48" height="48" rx="3" fill="white" />
      <QrPattern x={281} y={420} size={40} />
    </svg>
  );
}

/** The plain theme's hero: the shop counter with its QR stand. */
export function CounterStand({ paid, className = "" }: { paid: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 400 400" className={className} aria-hidden="true">
      <rect x="20" y="330" width="360" height="70" fill="#0f4a3b" />
      <rect x="0" y="300" width="400" height="30" fill="#17604b" />
      <rect x="64" y="284" width="168" height="16" fill="#0b3b30" />
      <rect x="50" y="10" width="196" height="276" rx="12" fill="white" stroke="#0b3b30" strokeWidth="5" />
      <text x="148" y="54" textAnchor="middle" fontSize="25" fontWeight="600" fill={paid ? "#17604b" : "#0b3b30"} fontFamily="var(--font-jost)">
        {paid ? "Paid" : "Scan to pay"}
      </text>
      <QrPattern x={75} y={72} size={146} />
      <text x="148" y="260" textAnchor="middle" fontSize="18" fill="#0b3b30" fontFamily="var(--font-jost)">
        VietQR
      </text>
      <Steam x={304} y={176} />
      <path d="M278 230h78v40a30 30 0 0 1-30 30h-18a30 30 0 0 1-30-30z" fill="#f3b52f" />
      <path d="M356 240h6a16 16 0 0 1 0 32h-6" fill="none" stroke="#f3b52f" strokeWidth="8" />
    </svg>
  );
}

function Steam({ x, y }: { x: number; y: number }) {
  return (
    <g fill="none" stroke="#9dbbb0" strokeWidth="5" strokeLinecap="round">
      <path d={`M${x} ${y}q7 9 0 18t0 18`} />
      <path d={`M${x + 26} ${y}q7 9 0 18t0 18`} />
    </g>
  );
}

// Product drawings share one box: 160 x 120, standing on y = 116.
const Box = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 160 120" className="mx-auto h-[130px] w-full lg:h-[112px]" aria-hidden="true">
    {children}
  </svg>
);

function Mug({ color, marshmallows }: { color: string; marshmallows?: boolean }) {
  return (
    <Box>
      <g fill="none" stroke="#9dbbb0" strokeWidth="3.5" strokeLinecap="round">
        <path d="M64 4q6 6 0 12t0 12M90 4q6 6 0 12t0 12" />
      </g>
      <path d="M114 62h6a14 14 0 0 1 0 28h-6" fill="none" stroke={color} strokeWidth="8" />
      <path d="M40 48h76v44a24 24 0 0 1-24 24H64a24 24 0 0 1-24-24z" fill={color} />
      <ellipse cx="78" cy="48" rx="38" ry="10" fill="#5a2a1a" />
      {marshmallows && (
        <g fill="white" stroke="#dbe8e2">
          <rect x="57" y="36" width="15" height="13" rx="3" />
          <rect x="78" y="38" width="15" height="13" rx="3" />
        </g>
      )}
    </Box>
  );
}

function Muffin({ dough, cup, dots }: { dough: string; cup: string; dots: [number, number, string][] }) {
  return (
    <Box>
      <path d="M36 70h88l-11 46H47z" fill={cup} />
      <g stroke="white" strokeWidth="3">
        <path d="M53 70l6 46M70 70l3 46M90 70l-3 46M107 70l-6 46" />
      </g>
      <path d="M32 70c0-28 22-42 48-42s48 14 48 42z" fill={dough} />
      {dots.map(([x, y, c]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="4" fill={c} />
      ))}
    </Box>
  );
}

const Flower = ({ x, y }: { x: number; y: number }) => (
  <g>
    {[0, 1, 2, 3, 4].map((i) => {
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
      return <circle key={i} cx={(x + 11 * Math.cos(angle)).toFixed(2)} cy={(y + 11 * Math.sin(angle)).toFixed(2)} r="9" fill="#f29bb0" />;
    })}
    <circle cx={x} cy={y} r="7" fill="#f7c548" />
  </g>
);

export const CakeArt = () => (
  <Box>
    <path d="M24 88L112 46l24 42z" fill="#fde0db" />
    <rect x="24" y="88" width="112" height="28" fill="#f3b6a9" />
    <rect x="24" y="98" width="112" height="7" fill="#fde0db" />
    <rect x="72" y="36" width="6" height="30" fill="#b3162f" />
    <path d="M75 14q8 10 0 18q-8-8 0-18z" fill="#e0a100" />
    <circle cx="108" cy="48" r="9" fill="#cc2540" />
  </Box>
);

export const LanternArt = () => (
  <Box>
    <g stroke="#17604b" strokeWidth="4" strokeLinecap="round">
      <path d="M52 90l-7 24M50 96l10 18M108 90l7 24M110 96l-10 18" />
    </g>
    <polygon points={star(80, 54, 52)} fill="#f7c548" />
    <polygon points={star(80, 54, 31)} fill="#b3162f" />
    <circle cx="80" cy="54" r="8" fill="white" />
  </Box>
);

export const PanettoneArt = () => (
  <Muffin dough="#c98544" cup="#b3162f" dots={[[58, 52, "#5a2a1a"], [84, 40, "#17604b"], [104, 54, "#5a2a1a"], [76, 60, "#b3162f"]]} />
);
export const ChocolateArt = () => <Mug color="#b3162f" marshmallows />;
export const CoffeeArt = () => <Mug color="#0f4a3b" />;

export const FruitArt = () => (
  <Box>
    <circle cx="44" cy="90" r="26" fill="#ee8a2c" />
    <circle cx="94" cy="88" r="28" fill="#f7c548" />
    <circle cx="70" cy="54" r="24" fill="#e2583e" />
    <path d="M70 32q2-10 9-12" stroke="#17604b" strokeWidth="3.5" strokeLinecap="round" fill="none" />
    <circle cx="130" cy="97" r="19" fill="#7fb069" />
  </Box>
);

export const FlowersArt = () => (
  <Box>
    <g stroke="#5f9e58" strokeWidth="4" fill="none">
      <path d="M80 90V34M76 92Q60 76 48 52M84 92q16-12 28-36" />
    </g>
    <Flower x={80} y={26} />
    <Flower x={46} y={48} />
    <Flower x={114} y={52} />
    <path d="M60 86h40l-9 30H69z" fill="#f7c548" />
  </Box>
);

export const BreadArt = () => (
  <Muffin dough="#c98544" cup="#dba75b" dots={[[58, 52, "#b06a2c"], [80, 42, "#b06a2c"], [102, 52, "#b06a2c"], [76, 58, "#e6b877"]]} />
);
