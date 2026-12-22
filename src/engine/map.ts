/**
 * SKYLINE: an original rooftop arena. Every name and shape here is our own.
 * Logical canvas is 1600 x 900; the HUD uses the top 110 px, so the arena lives below it.
 */
export const WORLD = { width: 1600, height: 900, arenaTop: 120 } as const;

export type Point = { x: number; y: number };
export type Zone = {
  id: ZoneId;
  /** The word a teammate shouts. Short on purpose: real callouts are one or two syllables. */
  call: string;
  polygon: Point[];
  /** Where the label is drawn. */
  label: Point;
};

export type ZoneId = 'heli' | 'crane' | 'tank' | 'vents' | 'bridge' | 'sign' | 'garden' | 'stairs';

const P = (x: number, y: number): Point => ({ x, y });

export const ZONES: readonly Zone[] = [
  { id: 'heli', call: 'HELI', label: P(215, 255), polygon: [P(60, 140), P(390, 140), P(390, 370), P(60, 370)] },
  { id: 'crane', call: 'CRANE', label: P(600, 230), polygon: [P(410, 140), P(800, 140), P(800, 330), P(410, 330)] },
  { id: 'tank', call: 'TANK', label: P(1010, 240), polygon: [P(820, 140), P(1190, 140), P(1190, 350), P(820, 350)] },
  { id: 'sign', call: 'SIGN', label: P(1375, 300), polygon: [P(1210, 140), P(1540, 140), P(1540, 470), P(1210, 470)] },
  { id: 'vents', call: 'VENTS', label: P(215, 600), polygon: [P(60, 390), P(390, 390), P(390, 840), P(60, 840)] },
  // BRIDGE is an L-shape so the hit test is a real polygon test, not a box.
  {
    id: 'bridge',
    call: 'BRIDGE',
    label: P(640, 450),
    polygon: [P(410, 350), P(1190, 370), P(1190, 520), P(800, 520), P(800, 600), P(410, 600)],
  },
  { id: 'garden', call: 'GARDEN', label: P(600, 730), polygon: [P(410, 620), P(800, 620), P(800, 840), P(410, 840)] },
  {
    id: 'stairs',
    call: 'STAIRS',
    label: P(1180, 690),
    polygon: [P(820, 540), P(1210, 540), P(1210, 490), P(1540, 490), P(1540, 840), P(820, 840)],
  },
];

export function zoneById(id: ZoneId): Zone {
  const z = ZONES.find((zone) => zone.id === id);
  if (!z) throw new Error(`unknown zone ${id}`);
  return z;
}

/** Even-odd ray casting test. */
export function pointInPolygon(p: Point, poly: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export function zoneAt(p: Point): Zone | undefined {
  return ZONES.find((z) => pointInPolygon(p, z.polygon));
}

export function polygonBounds(poly: readonly Point[]) {
  const xs = poly.map((p) => p.x);
  const ys = poly.map((p) => p.y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

/** A random point well inside a zone (rejection sampling with a margin), so targets never sit on a border. */
export function randomPointIn(zone: Zone, rand: () => number, margin = 34): Point {
  const b = polygonBounds(zone.polygon);
  for (let i = 0; i < 400; i++) {
    const p = P(b.minX + margin + rand() * (b.maxX - b.minX - 2 * margin), b.minY + margin + rand() * (b.maxY - b.minY - 2 * margin));
    const probes = [P(p.x - margin, p.y), P(p.x + margin, p.y), P(p.x, p.y - margin), P(p.x, p.y + margin)];
    if (pointInPolygon(p, zone.polygon) && probes.every((q) => pointInPolygon(q, zone.polygon))) return p;
  }
  return zone.label;
}
