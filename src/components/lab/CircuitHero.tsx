/**
 * Home hero illustration (Batch 3B §3) — a floating logic-circuit board in
 * isometric perspective, pure inline SVG. The composition mirrors the real
 * lesson board: two input switches (A, B) on the left, the AND and XOR gate
 * chips in DIP packages on their sockets, and the output LED on the right,
 * all wired by circuit traces that light up toward the output.
 *
 * Deliberately NOT a 3D scene: lightweight, theme-aware (semantic color
 * vars), respects prefers-reduced-motion (gentle float + signal pulse
 * only). Structured so a future Member 2 hero model can drop into the same
 * layout slot without any page changes.
 */

const TEAL = "var(--color-primary)";
const GREEN = "var(--color-secondary-accent)";
const AMBER = "var(--color-accent-vivid)";
const BOARD = "var(--color-surface-raised)";
const TRACE = "var(--color-primary)";
const SOCKET = "var(--color-surface-hover)";

/** One DIP-style gate chip: body, notch, pins, and the gate symbol. */
function GateChip({
  x,
  y,
  label,
  symbol,
  stroke,
}: {
  x: number;
  y: number;
  label: string;
  symbol: "and" | "xor";
  stroke: string;
}) {
  return (
    <g transform={`translate(${x} ${y})`}>
      {/* pins */}
      {[-6, 0, 6].map((dy) => (
        <g key={dy}>
          <line x1="-13" y1={dy} x2="-9" y2={dy} stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
          <line x1="9" y1={dy} x2="13" y2={dy} stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
        </g>
      ))}
      {/* body */}
      <rect x="-9" y="-10" width="18" height="20" rx="3" fill={BOARD} stroke={stroke} strokeWidth="1.8" />
      {/* notch */}
      <path d="M -2.5 -10 a 3 3 0 0 0 5 0" fill="none" stroke={stroke} strokeWidth="1.4" />
      {/* gate symbol */}
      {symbol === "and" ? (
        <path d="M -3 -4 h 2.5 a 4.5 4.5 0 0 1 0 8 h -2.5 z" fill="none" stroke={stroke} strokeWidth="1.4" />
      ) : (
        <g>
          <path d="M -2 -3.5 h 2 a 4 4 0 0 1 0 7 h -2 z" fill="none" stroke={stroke} strokeWidth="1.3" />
          <path d="M -4 -3.5 q 2.4 3.5 0 7" fill="none" stroke={stroke} strokeWidth="1" />
        </g>
      )}
      {/* label above the chip */}
      <text
        x="0"
        y="-15"
        textAnchor="middle"
        fontSize="7.5"
        fontWeight="700"
        letterSpacing="1.5"
        fill={stroke}
        fontFamily="ui-monospace, monospace"
      >
        {label}
      </text>
    </g>
  );
}

/** Input switch: a toggle lever on a pad, with its label. */
function InputSwitch({ x, y, label, on }: { x: number; y: number; label: string; on: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x="-7" y="-5" width="14" height="10" rx="2" fill={SOCKET} stroke={strokeColor()} strokeWidth="1.4" />
      {/* lever: up when on, down when off */}
      <line
        x1={on ? -3 : 3}
        y1="-5"
        x2={on ? -3 : 3}
        y2="-9"
        stroke={on ? GREEN : strokeColor()}
        strokeWidth="2"
        strokeLinecap="round"
      />
      <text
        x="0"
        y="16"
        textAnchor="middle"
        fontSize="8"
        fontWeight="700"
        fill={strokeColor()}
        fontFamily="ui-monospace, monospace"
      >
        {label}={on ? 1 : 0}
      </text>
    </g>
  );
}
function strokeColor() {
  return "var(--color-text-secondary)";
}

/** Output LED with a soft glow when energized. */
function LedOutput({ x, y, on }: { x: number; y: number; on: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      {on && (
        <>
          <circle r="10" fill={AMBER} opacity="0.16" />
          <circle r="14" fill={AMBER} opacity="0.07" />
        </>
      )}
      <circle r="5" fill={on ? AMBER : SOCKET} stroke={on ? AMBER : strokeColor()} strokeWidth="1.6" />
      {/* rays when on */}
      {on &&
        [0, 45, 90, 135, 180, 225, 270, 315].map((a) => {
          const r = (a * Math.PI) / 180;
          return (
            <line
              key={a}
              x1={Math.cos(r) * 7.5}
              y1={Math.sin(r) * 7.5}
              x2={Math.cos(r) * 10}
              y2={Math.sin(r) * 10}
              stroke={AMBER}
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          );
        })}
      <text
        x="0"
        y="18"
        textAnchor="middle"
        fontSize="8"
        fontWeight="700"
        fill={on ? AMBER : strokeColor()}
        fontFamily="ui-monospace, monospace"
      >
        Y={on ? 1 : 0}
      </text>
    </g>
  );
}

/** Wire between two points, highlighted when carrying a live signal. */
function Trace({ d, live, delay }: { d: string; live: boolean; delay: number }) {
  return (
    <>
      <path d={d} fill="none" stroke={TRACE} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" opacity="0.45" />
      {live && (
        <path
          d={d}
          fill="none"
          stroke={GREEN}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="6 90"
          className="hero-trace-pulse"
          style={{ animationDelay: `${delay}ms` }}
        />
      )}
    </>
  );
}

/**
 * The full hero. `energized` flips the illustrative signal state (A=1, B=1
 * → G1=1, Y=0 off / A=0 B=1 → Y=1 on) purely for visual life — the values
 * shown match what the real evaluator produces for the same inputs.
 */
export function CircuitHero({ className = "" }: { className?: string }) {
  const aOn = false;
  const bOn = true;
  // Values mirror evaluateCircuit({ a: aOn, b: bOn }):
  const g1 = aOn && bOn ? 1 : 0;
  const y = g1 !== (bOn ? 1 : 0) ? 1 : 0;
  const g1Live = g1 === 1;
  const yLive = y === 1;

  return (
    <div className={`relative h-full w-full ${className}`}>
      <style>{`
        @keyframes hero-float { 0%, 100% { transform: translateY(0) } 50% { transform: translateY(-8px) } }
        @keyframes hero-pulse { 0% { stroke-dashoffset: 96 } 100% { stroke-dashoffset: 0 } }
        .hero-board { animation: hero-float 7s ease-in-out infinite; }
        .hero-trace-pulse { animation: hero-pulse 2.4s linear infinite; }
        @media (prefers-reduced-motion: reduce) {
          .hero-board, .hero-trace-pulse { animation: none; }
        }
      `}</style>
      <svg
        viewBox="0 0 320 220"
        className="h-full w-full"
        fill="none"
        role="img"
        aria-label="Circuit hero illustration"
      >
        {/* Soft spatial shadow under the board */}
        <ellipse cx="160" cy="196" rx="120" ry="14" fill="var(--color-text-primary)" opacity="0.06" />

        <g className="hero-board">
          {/* Isometric board slab */}
          <path
            d="M40 130 L160 66 L280 130 L160 194 Z"
            fill={BOARD}
            stroke={TEAL}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          {/* Board corner mounting holes */}
          {[
            [72, 132],
            [248, 132],
            [112, 108],
            [208, 108],
          ].map(([cx, cy]) => (
            <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="2" fill={SOCKET} stroke={TEAL} strokeWidth="1" />
          ))}

          {/* Traces: switches → AND → XOR → LED */}
          <Trace d="M84 138 L98 130" live={g1Live} delay={0} />
          <Trace d="M84 152 L98 156 L128 150" live={bOn} delay={300} />
          <Trace d="M150 148 L166 138" live={g1Live} delay={600} />
          <Trace d="M186 138 L204 146 L236 142" live={yLive} delay={900} />

          {/* Socket pads under the gates */}
          <ellipse cx="138" cy="148" rx="16" ry="7" fill={SOCKET} stroke={TEAL} strokeWidth="1.2" opacity="0.9" />
          <ellipse cx="176" cy="138" rx="16" ry="7" fill={SOCKET} stroke={TEAL} strokeWidth="1.2" opacity="0.9" />

          {/* The components (raised above the board plane) */}
          <InputSwitch x={84} y={138} label="A" on={aOn} />
          <InputSwitch x={84} y={158} label="B" on={bOn} />
          <GateChip x={138} y={144} label="AND" symbol="and" stroke={TEAL} />
          <GateChip x={176} y={130} label="XOR" symbol="xor" stroke={GREEN} />
          <LedOutput x={238} y={140} on={yLive} />
        </g>
      </svg>
    </div>
  );
}
