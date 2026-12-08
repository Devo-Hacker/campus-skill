import { useMemo } from "react";

// A decorative, NOT scannable-for-payment QR look-alike used for the demo
// payment flow. The pattern is generated from the seed, so the same payment
// always shows the same picture, and no real money is ever involved.

const N = 25; // modules per side
const INK = "#1b1740";

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function makeRandom(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function inFinderZone(x, y) {
  return (x < 8 && y < 8) || (x >= N - 8 && y < 8) || (x < 8 && y >= N - 8);
}

function Finder({ x, y }) {
  return (
    <g>
      <rect x={x} y={y} width="7" height="7" fill={INK} />
      <rect x={x + 1} y={y + 1} width="5" height="5" fill="#fff" />
      <rect x={x + 2} y={y + 2} width="3" height="3" fill={INK} />
    </g>
  );
}

export default function FakeQR({ seed = "demo", size = 190 }) {
  const modules = useMemo(() => {
    const rand = makeRandom(hashString(String(seed)));
    const list = [];
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        if (inFinderZone(x, y)) continue;
        if (rand() > 0.52) list.push([x, y]);
      }
    }
    return list;
  }, [seed]);

  return (
    <svg
      viewBox="-2 -2 29 29"
      width={size}
      height={size}
      shapeRendering="crispEdges"
      role="img"
      aria-label="Demo payment QR code. Not a real payment."
    >
      <rect x="-2" y="-2" width="29" height="29" fill="#fff" />
      {modules.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={INK} />
      ))}
      <Finder x={0} y={0} />
      <Finder x={N - 7} y={0} />
      <Finder x={0} y={N - 7} />
    </svg>
  );
}