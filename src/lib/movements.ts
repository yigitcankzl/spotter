// Movement sketches: ink stick figures a coach would draw in the margin of a training log.
// Each pattern is two poses (start, end) built from fixed bone lengths, so a figure never
// stretches between frames, and knees and elbows are placed by two-bone IK.
// The output is plain SVG markup: one renderer for the app (MovementSketch) and the review sheet.

export const PATTERNS = [
  "squat", "hinge", "lunge", "hip-thrust", "bench", "overhead-press", "row", "pull-up",
  "curl", "triceps", "raise", "calf-raise", "leg-press", "knee", "core", "shrug", "carry", "generic",
] as const;
export type Pattern = (typeof PATTERNS)[number];
/** Equipment drawn at the hands: barbell plate, dumbbell, cable line, or nothing. */
export type Kit = "bar" | "db" | "cable" | "none";

type Pt = [number, number];
const G = 92; // ground line
const B = { torso: 25, neck: 3.5, head: 6.3, thigh: 22, shin: 21, upper: 17.5, fore: 16, foot: 8.4 };
const PLATE = 10.5;

const rad = (d: number) => (d * Math.PI) / 180;
const at = (p: Pt, len: number, deg: number): Pt => [p[0] + len * Math.cos(rad(deg)), p[1] + len * Math.sin(rad(deg))];
const add = (p: Pt, x: number, y: number): Pt => [p[0] + x, p[1] + y];
const ang = (a: Pt, b: Pt) => (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
const dist = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Poses that ask a limb to reach further than its bones (reported by sketchProblems). */
const strained: string[] = [];

/** Two-bone IK: the joint between `a` and the end, bent to one side (+1 / -1). */
function limb(a: Pt, target: Pt, l1: number, l2: number, bend: number, what: string): [Pt, Pt] {
  const d = dist(a, target);
  if (d > l1 + l2 + 0.3) strained.push(`${what}: ${d.toFixed(1)} > ${l1 + l2}`);
  const dd = Math.min(Math.max(d, Math.abs(l1 - l2) + 0.01), l1 + l2 - 0.01);
  const A = (Math.acos((l1 * l1 + dd * dd - l2 * l2) / (2 * l1 * dd)) * 180) / Math.PI;
  const mid = at(a, l1, ang(a, target) + bend * A);
  return [mid, at(mid, l2, ang(mid, target))];
}

interface Leg { ankle: Pt; bend?: number; toe?: number; far?: boolean }
interface Arm { hand?: Pt; bend?: number; angles?: [number, number]; far?: boolean }
interface Pose {
  hip: Pt;
  torso: number; // direction hip → shoulder, degrees (−90 = upright, figure faces +x)
  head?: number; // direction neck → head centre (default: along the torso)
  legs: Leg[];
  arms: Arm[];
}
interface Body { hip: Pt; shoulder: Pt; neck: Pt; headC: Pt; hands: Pt[]; elbows: Pt[]; ankles: Pt[]; knees: Pt[] }
type Shape = { cls: string; line?: Pt[]; circle?: [Pt, number] };

function body(p: Pose, out: Shape[], tag: string): Body {
  const shoulder = at(p.hip, B.torso, p.torso);
  const neck = at(shoulder, B.neck, p.torso);
  const headC = at(neck, B.head, p.head ?? p.torso);
  const b: Body = { hip: p.hip, shoulder, neck, headC, hands: [], elbows: [], ankles: [], knees: [] };
  for (const [i, l] of p.legs.entries()) {
    const [knee, ankle] = limb(p.hip, l.ankle, B.thigh, B.shin, l.bend ?? -1, `${tag} leg ${i}`);
    const toeDir = l.toe ?? 17;
    const toe = at(ankle, B.foot, toeDir);
    const heel = at(ankle, 2.8, toeDir + 105);
    out.push({ cls: l.far ? "far" : "ink", line: [p.hip, knee, ankle, toe] }, { cls: l.far ? "far" : "ink", line: [ankle, heel] });
    b.knees.push(knee);
    b.ankles.push(ankle);
  }
  out.push({ cls: "torso", line: [p.hip, shoulder, neck] }, { cls: "head", circle: [headC, B.head] });
  for (const [i, a] of p.arms.entries()) {
    let elbow: Pt, hand: Pt;
    if (a.angles) {
      elbow = at(shoulder, B.upper, a.angles[0]);
      hand = at(elbow, B.fore, a.angles[1]);
    } else [elbow, hand] = limb(shoulder, a.hand!, B.upper, B.fore, a.bend ?? 1, `${tag} arm ${i}`);
    out.push({ cls: a.far ? "far" : "ink", line: [shoulder, elbow, hand] });
    b.hands.push(hand);
    b.elbows.push(elbow);
  }
  return b;
}

/**
 * Front view, for lifts whose motion reads better face-on (presses overhead, curls, raises, shrugs).
 * The right arm is given by angles or an IK target; the left arm mirrors it. `lift` raises the shoulders.
 */
interface FrontArm { angles?: [number, number]; hand?: Pt; bend?: number }
function front(out: Shape[], arm: FrontArm, o: { hipY?: number; lift?: number } = {}): { hands: Pt[]; elbows: Pt[]; shoulders: Pt[]; headC: Pt } {
  const hipY = o.hipY ?? 50, lift = o.lift ?? 0;
  const neck: Pt = [50, hipY - B.torso - B.neck];
  const headC: Pt = [50, neck[1] - B.head];
  const shY = hipY - B.torso + 1 - lift;
  const hands: Pt[] = [], elbows: Pt[] = [], shoulders: Pt[] = [];
  for (const s of [-1, 1]) {
    out.push({ cls: "ink", line: [[50 + 4.5 * s, hipY], [50 + 8 * s, G - 2.5], [50 + 13 * s, G]] });
    const sh: Pt = [50 + 9.5 * s, shY];
    const mirror = (a: number) => (s > 0 ? a : 180 - a);
    let el: Pt, hand: Pt;
    if (arm.angles) {
      el = at(sh, B.upper, mirror(arm.angles[0]));
      hand = at(el, B.fore, mirror(arm.angles[1]));
    } else {
      const t = arm.hand!;
      [el, hand] = limb(sh, s > 0 ? t : [100 - t[0], t[1]], B.upper, B.fore, (arm.bend ?? 1) * s, `front arm ${s}`);
    }
    out.push({ cls: "ink", line: [sh, el, hand] });
    hands.push(hand);
    elbows.push(el);
    shoulders.push(sh);
  }
  // shoulders slope up from the neck when they lift (a shrug)
  out.push({ cls: "ink", line: [shoulders[0], [50, shY - 1.5 - lift * 0.3], shoulders[1]] });
  out.push({ cls: "ink", line: [[45.5, hipY], [54.5, hipY]] }, { cls: "torso", line: [[50, hipY], [50, shY], neck] }, { cls: "head", circle: [headC, B.head] });
  return { hands, elbows, shoulders, headC };
}

// ── Equipment drawn at a point (moves with the pose) ──

function plate(c: Pt, out: Shape[], r = PLATE) {
  out.unshift({ cls: "kit", circle: [c, r] }, { cls: "kit", circle: [c, 1.6] });
}
function dumbbell(c: Pt, out: Shape[], tilt = 0, size = 1) {
  const a = at(c, 4.2 * size, tilt), b = at(c, 4.2 * size, tilt + 180);
  out.push({ cls: "kit", line: [a, b] }, { cls: "kit", circle: [a, 2.3 * size] }, { cls: "kit", circle: [b, 2.3 * size] });
}
/** A barbell seen from the front: the bar through both hands, a plate edge-on at each end. */
function frontBar(hands: Pt[], out: Shape[], h = 9) {
  const [l, r] = hands;
  const a = at(l, 12, ang(r, l)), b = at(r, 12, ang(l, r));
  out.push({ cls: "kit", line: [a, b] });
  for (const e of [a, b]) out.push({ cls: "kit", line: [add(e, -1.6, -h), add(e, 1.6, -h), add(e, 1.6, h), add(e, -1.6, h), add(e, -1.6, -h)] });
}
function load(kit: Kit, c: Pt, out: Shape[], opts: { r?: number; pulley?: Pt; tilt?: number } = {}) {
  if (kit === "bar") plate(c, out, opts.r);
  else if (kit === "db") dumbbell(c, out, opts.tilt);
  else if (kit === "cable" && opts.pulley) out.unshift({ cls: "cable", line: [opts.pulley, c] }, { cls: "kit", line: [add(c, -3, 0), add(c, 3, 0)] });
}

// ── Static kit (does not move) ──

const floor = (x1 = 18, x2 = 82) => `<path class="sk__floor" d="M${x1} ${G + 1}h${x2 - x1}"/>`;
const bench = (x1: number, x2: number, top: number) =>
  `<path class="sk__kit" d="M${x1} ${top}H${x2}M${x1 + 4} ${top}V${G}M${x2 - 4} ${top}V${G}"/>${floor(x1 - 6, x2 + 26)}`;
const pulley = (p: Pt) => `<circle class="sk__kit" cx="${p[0]}" cy="${p[1]}" r="2.6"/>`;

// ── Arrows (red pen): a curved stroke with a head at `to` ──

function arrow(from: Pt, to: Pt, bow = 0): string {
  const mid: Pt = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
  const n = ang(from, to) + 90;
  const ctrl = at(mid, bow, n);
  const back = ang(ctrl, to) + 180;
  const h1 = at(to, 5, back - 32), h2 = at(to, 5, back + 32);
  return `M${f(from)}Q${f(ctrl)} ${f(to)}M${f(h1)}L${f(to)}L${f(h2)}`;
}

interface Built { view: [number, number, number]; kit: string; frames: [Shape[], Shape[]]; arrow: string; hold?: boolean; clip?: boolean }
type Def = (kit: Kit, variant: string) => Built;

const SQUAT: Def = (kit, variant) => {
  const ankle: Pt = [40, G - 2.5];
  const mid = ankle[0] + 3; // bar over mid-foot
  const fr = variant === "front", goblet = variant === "goblet" || (kit === "db" && !fr);
  // bar sits behind the shoulder joint (back squat) or on the front delts (front squat)
  const barOff: Pt = fr ? [5, 2] : goblet ? [3, -1.5] : [-2, 0];
  const torsoFor = (hip: Pt, upright: number) => {
    const c = (mid - barOff[0] - hip[0]) / B.torso;
    return Math.max(-(Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI, upright);
  };
  const frames = ([[41.5, 47.8], [30.5, 74.5]] as Pt[]).map((hip, i) => {
    const out: Shape[] = [];
    const torso = i === 0 ? -88 : torsoFor(hip, -90);
    const sh = at(hip, B.torso, torso);
    const bar = add(sh, barOff[0], barOff[1]);
    // back squat: elbows point down and back, hands on the bar beside the shoulders
    const arm: Arm = fr ? { angles: [torso + 95, torso + 95 + 175] } : goblet ? { angles: [torso + 170, torso - 25] } : { angles: [torso + 203, torso + 13] };
    const b = body({ hip, torso, head: fr ? torso - 14 : undefined, legs: [{ ankle }], arms: [arm] }, out, `squat ${i}`);
    if (goblet) dumbbell(add(b.hands[0], 1, -1), out, 90);
    else if (kit !== "none") plate(bar, out, fr ? 5 : 7);
    return out;
  }) as [Shape[], Shape[]];
  return { view: [0, 0, 100], kit: floor(), frames, arrow: arrow([66, 70], [66, 32], -4) };
};

const HINGE: Def = (kit, variant) => {
  if (variant === "extension") return EXTENSION(kit, variant);
  const ankle: Pt = [40, G - 2.5];
  const mid = ankle[0] + 3;
  const y0 = kit === "db" ? G - 12 : G - PLATE; // load on the floor at the start
  const sh0: Pt = [mid + 2.5, y0 - (B.upper + B.fore - 0.5)];
  const t0 = -24;
  const hip0 = at(sh0, B.torso, t0 + 180);
  const frames = [
    { hip: hip0, torso: t0, head: t0 - 15, hand: [mid, y0] as Pt },
    { hip: [41.8, 47.8] as Pt, torso: -89, head: -90, hand: [mid, 56] as Pt },
  ].map((p, i) => {
    const out: Shape[] = [];
    const b = body({ hip: p.hip, torso: p.torso, head: p.head, legs: [{ ankle }], arms: [{ hand: p.hand, bend: -1 }] }, out, `hinge ${i}`);
    load(kit, b.hands[0], out);
    return out;
  }) as [Shape[], Shape[]];
  return { view: [0, 0, 100], kit: floor(), frames, arrow: arrow([70, 82], [70, 50], -5) };
};

// Back extension: hips on the pad of a 45-degree bench, the torso rises from hanging to in line with the legs.
const EXTENSION: Def = () => {
  const ankle: Pt = [14, 77];
  const legAng = -38;
  const hip = at(ankle, B.thigh + B.shin - 0.2, legAng);
  const frames = [96, legAng].map((t, i) => {
    const out: Shape[] = [];
    body({ hip, torso: t, legs: [{ ankle, toe: legAng - 75 }], arms: [{ angles: [t + 168, t + 12] }] }, out, `extension ${i}`);
    return out;
  }) as [Shape[], Shape[]];
  const pad = at(hip, 4, legAng + 90);
  const plate = at(ankle, 4, legAng + 90);
  return {
    view: [0, 0, 100],
    kit: `<path class="sk__kit" d="M${f(at(pad, 7, legAng + 180))}L${f(at(pad, 5, legAng))}M${f(at(pad, 3, legAng + 180))}L${n(pad[0] - 14)} ${G}M${f(at(plate, 5, legAng - 90))}L${f(at(plate, 4, legAng + 90))}M${f(plate)}L${n(plate[0] + 4)} ${G}"/>${floor(4, 96)}`,
    frames,
    arrow: arrow([88, 70], [88, 34], 6),
  };
};

const LUNGE: Def = (kit) => {
  const frontA: Pt = [60.5, G - 2.5], backA: Pt = [22, G - 7];
  const frames = ([[43, 50.5], [42.5, 68]] as Pt[]).map((hip, i) => {
    const out: Shape[] = [];
    const b = body(
      {
        hip, torso: -89,
        legs: [{ ankle: backA, toe: 38, far: true }, { ankle: frontA }],
        arms: [{ angles: [92, 91] }],
      },
      out, `lunge ${i}`,
    );
    if (kit === "bar") plate(add(b.shoulder, -2, 0), out, 9);
    else if (kit !== "none") dumbbell(b.hands[0], out, 90);
    return out;
  }) as [Shape[], Shape[]];
  return { view: [0, 0, 100], kit: floor(10, 88), frames, arrow: arrow([80, 76], [80, 50], -4) };
};

const HIP_THRUST: Def = (kit) => {
  const sh: Pt = [30, 67];
  const ankle: Pt = [76, G - 2.5];
  const frames = [38, -2].map((t, i) => {
    const out: Shape[] = [];
    const hip = at(sh, B.torso, t);
    const loadAt = add(hip, -1, -6.5);
    const b = body({ hip, torso: t + 180, head: t + 180 + (i ? 40 : 25), legs: [{ ankle }], arms: [{ hand: loadAt, bend: 1 }] }, out, `hip-thrust ${i}`);
    if (kit !== "none") (kit === "db" ? dumbbell(b.hands[0], out) : plate(loadAt, out, 8));
    return out;
  }) as [Shape[], Shape[]];
  return { view: [0, 0, 100], kit: bench(4, 30, 71), frames, arrow: arrow([56, 88], [56, 52], 4) };
};

const BENCH: Def = (kit, variant) => {
  if (variant === "incline") return INCLINE(kit, variant);
  if (variant === "floor") return FLOOR_PRESS(kit, variant);
  const sh: Pt = [27, 67];
  const frames = ([[29, 35.5], [33, 61]] as Pt[]).map((hand, i) => {
    const out: Shape[] = [];
    const b = body({ hip: at(sh, B.torso, 0), torso: 180, head: 200, legs: [{ ankle: [78, G - 2.5] }], arms: [{ hand, bend: -1 }] }, out, `bench ${i}`);
    load(kit, b.hands[0], out, { tilt: 90 });
    return out;
  }) as [Shape[], Shape[]];
  return { view: [0, 0, 100], kit: bench(10, 62, 71.5), frames, arrow: arrow([12, 56], [12, 30], -4) };
};

// Floor press: lying on the floor, knees bent and feet flat; the upper arm comes down to rest on the
// floor (the stop), then the weight is pressed straight up over the chest. No bench.
const FLOOR_PRESS: Def = (kit) => {
  const sh: Pt = [24, 87.5];
  const frames = ([[-80, -88], [6, -96]] as [number, number][]).map((angles, i) => {
    const out: Shape[] = [];
    const b = body({ hip: at(sh, B.torso, 0), torso: 180, head: 196, legs: [{ ankle: [76, G - 2.5], bend: -1 }], arms: [{ angles }] }, out, `floor press ${i}`);
    load(kit, b.hands[0], out, { tilt: 90 });
    return out;
  }) as [Shape[], Shape[]];
  return { view: [0, 0, 100], kit: floor(4, 94), frames, arrow: arrow([10, 82], [10, 56], -4) };
};

// Front-on: the bar starts at the collarbones under the chin and finishes locked out overhead.
// Incline press: the back pad tilted up about 35 degrees, the bar pressed straight up over the upper chest.
const INCLINE: Def = (kit) => {
  const hip: Pt = [50, 70];
  const t = -145;
  const sh = at(hip, B.torso, t);
  const frames = ([add(sh, 2.5, -31.5), at(at(hip, B.torso * 0.8, t), 7, t + 90)] as Pt[]).map((hand, i) => {
    const out: Shape[] = [];
    const b = body({ hip, torso: t, head: t + 25, legs: [{ ankle: [78, G - 2.5] }], arms: [{ hand, bend: -1 }] }, out, `incline ${i}`);
    load(kit, b.hands[0], out, { r: 8, tilt: 90 });
    return out;
  }) as [Shape[], Shape[]];
  const pad = (k: number) => f(at(at(hip, 4.5, t - 90), k, t));
  return {
    view: [0, 0, 100],
    kit: `<path class="sk__kit" d="M${pad(-4)}L${pad(30)}M44 74H62M53 74V${G}M${pad(18)}L28 ${G}"/>${floor(10, 92)}`,
    frames,
    arrow: arrow([8, 44], [10, 16], -4),
  };
};

const OVERHEAD: Def = (kit) => {
  const frames = ([[62, -96], [-72, -86]] as [number, number][]).map((angles, i) => {
    const out: Shape[] = [];
    const b = front(out, { angles });
    if (kit === "db") for (const h of b.hands) dumbbell(h, out, 0, 1.25);
    else if (kit === "bar") frontBar(b.hands, out, 8);
    else out.push({ cls: "kit", line: [add(b.hands[0], -4, 0), add(b.hands[0], 4, 0)] }, { cls: "kit", line: [add(b.hands[1], -4, 0), add(b.hands[1], 4, 0)] });
    void i;
    return out;
  }) as [Shape[], Shape[]];
  return { view: [-10, -24, 120], kit: floor(), frames, arrow: arrow([98, 30], [98, -6], -4) };
};

const ROW: Def = (kit, variant) => {
  if (variant === "seated" || kit === "cable") return SEATED_ROW(kit, variant);
  const ankle: Pt = [40, G - 2.5];
  const sh: Pt = [45.5, 46];
  const t = -32;
  const hip = at(sh, B.torso, t + 180);
  // at the top the bar is just under the torso: 60% of the way up it, one plate radius below
  const top = at(at(hip, B.torso * 0.6, t), 8, t + 90);
  const frames = ([[45, 78.5], top] as Pt[]).map((hand, i) => {
    const out: Shape[] = [];
    const b = body({ hip, torso: t, head: t - 10, legs: [{ ankle }], arms: [{ hand, bend: 1 }] }, out, `row ${i}`);
    load(kit, b.hands[0], out, { r: 6.5, tilt: 90 });
    return out;
  }) as [Shape[], Shape[]];
  return { view: [0, 0, 100], kit: floor(), frames, arrow: arrow([66, 80], [62, 56], 4) };
};

// Seated cable row: feet on the plate, handle pulled to the belly.
const SEATED_ROW: Def = () => {
  const hip: Pt = [30, 79];
  const pul: Pt = [94, 76];
  const frames = ([[66, 62], [50, 64]] as Pt[]).map((hand, i) => {
    const out: Shape[] = [];
    const b = body({ hip, torso: i ? -95 : -78, legs: [{ ankle: [68, 84], toe: -60 }], arms: [{ hand, bend: 1 }] }, out, `seated row ${i}`);
    load("cable", b.hands[0], out, { pulley: pul });
    return out;
  }) as [Shape[], Shape[]];
  return {
    view: [0, 0, 100],
    kit: `<path class="sk__kit" d="M14 82H44M20 82V${G}M38 82V${G}M76 70V${G}"/>${floor(8, 98)}${pulley(pul)}`,
    frames,
    arrow: arrow([76, 50], [56, 50], -4),
  };
};

const PULL_UP: Def = (kit, variant) => {
  if (variant === "pulldown" || kit === "cable") return PULLDOWN(kit, variant);
  const bar: Pt = [45, 2];
  const frames = [0, 1].map((i) => {
    const out: Shape[] = [];
    const sh: Pt = i ? [41, 15] : [42.5, 33.5];
    const hip = at(sh, B.torso, 90 - (i ? 8 : 2));
    const b = body({ hip, torso: -90 + (i ? 8 : 2), head: i ? -100 : -92, legs: [{ ankle: add(hip, -7, 39.5) }], arms: [{ hand: bar, bend: -1 }] }, out, `pull-up ${i}`);
    void b;
    return out;
  }) as [Shape[], Shape[]];
  return { view: [-8, -10, 116], kit: `<path class="sk__kit" d="M22 2H72"/>`, frames, arrow: arrow([72, 62], [72, 34], -4) };
};

const PULLDOWN: Def = () => {
  const hip: Pt = [36, 68.5];
  const pul: Pt = [42, -8];
  const frames = ([[40, 12], [45, 39]] as Pt[]).map((hand, i) => {
    const out: Shape[] = [];
    const b = body({ hip, torso: -100, legs: [{ ankle: [60, G - 2.5] }], arms: [{ hand, bend: i ? -1 : 1 }] }, out, `pulldown ${i}`);
    out.unshift({ cls: "cable", line: [pul, b.hands[0]] }, { cls: "kit", line: [add(b.hands[0], -8, 1.5), add(b.hands[0], 8, 1.5)] });
    return out;
  }) as [Shape[], Shape[]];
  return {
    view: [-8, -14, 116],
    kit: `<path class="sk__kit" d="M22 71H48M34 71V${G}M50 60H66"/>${floor(14, 80)}${pulley(pul)}`,
    frames,
    arrow: arrow([72, 10], [72, 38], 4),
  };
};

// Front-on: elbows pinned at the sides, the forearms fold up (the flexed-arm shape reads at any size).
// Hammer curls hold the dumbbells upright (neutral grip).
const CURL: Def = (kit, variant) => {
  const frames = ([[84, 82], [76, -58]] as [number, number][]).map((angles) => {
    const out: Shape[] = [];
    const b = front(out, { angles });
    if (kit === "bar") frontBar(b.hands, out, 6);
    else if (kit === "cable") {
      out.unshift({ cls: "cable", line: [[50, G - 1], b.hands[0]] }, { cls: "cable", line: [[50, G - 1], b.hands[1]] });
      out.push({ cls: "kit", line: [add(b.hands[0], -4, 0), add(b.hands[1], 4, 0)] });
    } else for (const h of b.hands) dumbbell(h, out, variant === "hammer" ? 90 : 0, 1.3);
    return out;
  }) as [Shape[], Shape[]];
  return { view: [0, 0, 100], kit: floor() + (kit === "cable" ? pulley([50, G - 1]) : ""), frames, arrow: arrow([94, 66], [88, 34], 8) };
};

const TRICEPS: Def = (kit, variant) => {
  if (variant === "dip") return DIP(kit, variant);
  if (variant === "lying") return SKULL(kit, variant);
  if (variant === "kickback") return KICKBACK(kit, variant);
  const overhead = variant === "overhead";
  // front-on: pushdown (elbows at the sides, hands from chest to thighs) or overhead extension
  const poses: [number, number][] = overhead ? [[-78, 122], [-80, -92]] : [[88, -62], [92, 90]];
  const pul: Pt = [50, overhead ? G - 1 : -6];
  const frames = poses.map((angles) => {
    const out: Shape[] = [];
    const b = front(out, { angles });
    const mid: Pt = [(b.hands[0][0] + b.hands[1][0]) / 2, (b.hands[0][1] + b.hands[1][1]) / 2];
    if (kit === "cable") for (const h of b.hands) out.unshift({ cls: "cable", line: [pul, h] });
    if (overhead && kit !== "cable") {
      const db: Shape[] = [];
      dumbbell(mid, db, 90, 1.3);
      out.unshift(...db); // behind the head at the start
    }
    else if (kit === "bar") frontBar(b.hands, out, 5);
    else out.push({ cls: "kit", line: [add(b.hands[0], -3, 0), add(b.hands[1], 3, 0)] });
    return out;
  }) as [Shape[], Shape[]];
  return {
    view: overhead ? [-10, -24, 120] : [0, -8, 108],
    kit: floor() + (kit === "cable" ? pulley(pul) : ""),
    frames,
    arrow: overhead ? arrow([96, 22], [96, -6], -4) : arrow([94, 30], [94, 62], 4),
  };
};

// Dips: hands on parallel bars, the body sinks until the elbows bend back, then presses up.
const DIP: Def = () => {
  const hand: Pt = [48, 52];
  const frames = ([[[46.5, 20.5], -82], [[51, 35], -66]] as [Pt, number][]).map(([sh, t], i) => {
    const out: Shape[] = [];
    const hip = at(sh, B.torso, t + 180);
    body({ hip, torso: t, legs: [{ ankle: add(hip, -13, 27), toe: 60 }], arms: [{ hand, bend: -1 }] }, out, `dip ${i}`);
    return out;
  }) as [Shape[], Shape[]];
  return { view: [0, 0, 100], kit: `<path class="sk__kit" d="M30 52H66M62 52V${G}"/>${floor(20, 86)}`, frames, arrow: arrow([80, 58], [80, 28], -4) };
};

// Skull crusher: lying on a bench, upper arms still, the forearms lower the weight to the forehead.
const SKULL: Def = (kit) => {
  const sh: Pt = [27, 67];
  const frames = [-90, -150].map((fore, i) => {
    const out: Shape[] = [];
    const b = body({ hip: at(sh, B.torso, 0), torso: 180, head: 200, legs: [{ ankle: [78, G - 2.5] }], arms: [{ angles: [-80, fore] }] }, out, `skull ${i}`);
    if (kit === "db") dumbbell(b.hands[0], out, 90, 1.2);
    else plate(b.hands[0], out, 6);
    return out;
  }) as [Shape[], Shape[]];
  return { view: [0, 0, 100], kit: bench(10, 62, 71.5), frames, arrow: arrow([6, 40], [24, 18], -6) };
};

// Kickback: bent over, upper arm along the body, the forearm swings back until the arm is straight.
const KICKBACK: Def = () => {
  const ankle: Pt = [40, G - 2.5];
  const t = -20;
  const sh: Pt = [52, 48];
  const hip = at(sh, B.torso, t + 180);
  const frames = [95, 165].map((fore, i) => {
    const out: Shape[] = [];
    const b = body({ hip, torso: t, head: t - 5, legs: [{ ankle }], arms: [{ angles: [165, fore] }] }, out, `kickback ${i}`);
    dumbbell(b.hands[0], out, 90, 1.2);
    return out;
  }) as [Shape[], Shape[]];
  return { view: [0, 0, 100], kit: floor(), frames, arrow: arrow([30, 74], [8, 56], -6) };
};

const RAISE: Def = (kit) => {
  const frames = ([[80, 86], [-4, 2]] as [number, number][]).map((angles) => {
    const out: Shape[] = [];
    const b = front(out, { angles });
    for (const h of b.hands) {
      if (kit === "cable") out.push({ cls: "kit", line: [add(h, -2, 0), add(h, 2, 0)] });
      else dumbbell(h, out, 90, 1.2);
    }
    return out;
  }) as [Shape[], Shape[]];
  return { view: [0, 0, 100], kit: floor(), frames, arrow: arrow([78, 64], [94, 36], 8) };
};

// Calf raise, drawn close up: the step, the foot and the heel rising, the rest of the lifter above.
const CALF: Def = (kit) => {
  const toe: Pt = [56, 84];
  const frames = [-28, 52].map((footAng, i) => {
    const out: Shape[] = [];
    const ankle = at(toe, B.foot, footAng + 180);
    const hip = add(ankle, 0.5, -41.8);
    const b = body({ hip, torso: -90, legs: [{ ankle, toe: footAng }], arms: [{ angles: [88, 90] }] }, out, `calf ${i}`);
    if (kit === "db") dumbbell(b.hands[0], out, 0, 1.3);
    return out;
  }) as [Shape[], Shape[]];
  return { view: [20, 30, 66], clip: true, kit: `<path class="sk__kit" d="M50 ${G}V84H74V${G}"/>${floor(18, 86)}`, frames, arrow: arrow([34, 88], [34, 66], -4) };
};

const LEG_PRESS: Def = () => {
  const hip: Pt = [38, 75];
  const sled = -45;
  const a0 = at(hip, 27, -36);
  const frames = [0, 15].map((push, i) => {
    const out: Shape[] = [];
    const ankle = at(a0, push, sled);
    const b = body({ hip, torso: -152, head: -140, legs: [{ ankle, toe: sled - 85 }], arms: [{ hand: [44, 79], bend: 1 }] }, out, `leg press ${i}`);
    const sole = at(b.ankles[0], 3, sled);
    out.unshift({ cls: "kit", line: [at(sole, 13, sled - 90), at(sole, 9, sled + 90)] });
    return out;
  }) as [Shape[], Shape[]];
  return {
    view: [0, 0, 100],
    kit: `<path class="sk__kit" d="M8 64L36 80H50M42 80V${G}M60 ${G}L98 54"/>${floor(4, 98)}`,
    frames,
    arrow: arrow([52, 38], [66, 24], -4),
  };
};

const KNEE: Def = (_kit, variant) => {
  const curl = variant === "curl";
  const hip: Pt = [36, 64];
  const ext: Pt = [78, 60.5], bent: Pt = [57, 86];
  const poses = curl ? [ext, bent] : [bent, ext];
  const frames = poses.map((ankle, i) => {
    const out: Shape[] = [];
    const b = body({ hip, torso: -98, legs: [{ ankle, toe: ankle === ext ? -70 : 10 }], arms: [{ hand: [40, 70], bend: 1 }] }, out, `knee ${i}`);
    out.unshift({ cls: "kit", circle: [add(b.ankles[0], curl ? -2.5 : 3.5, curl ? 3 : -3), 3.2] });
    return out;
  }) as [Shape[], Shape[]];
  return {
    view: [0, 0, 100],
    kit: `<path class="sk__kit" d="M20 68H54M30 68V${G}M24 68L22 34"/>${floor(14, 90)}`,
    frames,
    arrow: curl ? arrow([90, 64], [72, 90], -8) : arrow([72, 92], [92, 66], 8),
  };
};

const CORE: Def = (_kit, variant) => {
  if (variant === "hanging") {
    const bar: Pt = [45, 2];
    const sh: Pt = [43, 33.5];
    const hip = at(sh, B.torso, 92);
    const frames = ([add(hip, 0.5, 41.5), add(hip, 20, 17)] as Pt[]).map((ankle, i) => {
      const out: Shape[] = [];
      body({ hip, torso: -88, legs: [{ ankle, bend: -1, toe: i ? 60 : 80 }], arms: [{ hand: bar }] }, out, `hanging ${i}`);
      return out;
    }) as [Shape[], Shape[]];
    return { view: [-8, -10, 116], kit: `<path class="sk__kit" d="M22 2H72"/>`, frames, arrow: arrow([82, 92], [86, 62], 6) };
  }
  if (variant === "crunch") {
    const hip: Pt = [50, G - 5];
    const frames = [-178, -150].map((t, i) => {
      const out: Shape[] = [];
      body({ hip, torso: t, head: t + (i ? -12 : 0), legs: [{ ankle: [76, G - 2.5] }], arms: [{ angles: [t + 140, t + 170] }] }, out, `crunch ${i}`);
      return out;
    }) as [Shape[], Shape[]];
    return { view: [0, 0, 100], kit: floor(8, 92), frames, arrow: arrow([8, 70], [20, 52], 6) };
  }
  // plank: a hold, shown with a red straight-edge along the back
  const sh: Pt = [74, 71.5];
  const t = -12.5;
  const hip = at(sh, B.torso, t + 180);
  const out: Shape[] = [];
  const ankle = at(hip, B.thigh + B.shin - 0.05, t + 180);
  body({ hip, torso: t, head: t + 10, legs: [{ ankle, toe: 75 }], arms: [{ angles: [92, 2] }] }, out, "plank");
  const top = (p: Pt) => at(p, 7, t - 90);
  const edge = `M${f(top(ankle))}L${f(top(sh))}M${f(at(top(ankle), 3, t - 90))}L${f(at(top(ankle), 3, t + 90))}M${f(at(top(sh), 3, t - 90))}L${f(at(top(sh), 3, t + 90))}`;
  return { view: [0, 0, 100], kit: floor(6, 96), frames: [out, out], arrow: edge, hold: true };
};

// Generic: a lifter holding a weight in each hand, with a small shrug.
// Shrug (front-on): bar at the hips, the shoulders rise toward the ears. Upright row: elbows lead the bar up to the chest.
const SHRUG: Def = (kit, variant) => {
  const upright = variant === "upright";
  const frames = [0, 1].map((i) => {
    const out: Shape[] = [];
    const b = upright
      ? front(out, i ? { hand: [57, 31], bend: -1 } : { angles: [86, 88] })
      : front(out, { angles: [88, 90] }, { lift: i ? 6 : 0 });
    if (kit === "bar") frontBar(b.hands, out, 7);
    else for (const h of b.hands) dumbbell(h, out, 90, 1.3);
    return out;
  }) as [Shape[], Shape[]];
  const arrows = upright ? arrow([90, 64], [90, 34], -4) : arrow([30, 28], [30, 14], 0) + arrow([70, 28], [70, 14], 0);
  return { view: [0, 0, 100], kit: floor(), frames, arrow: arrows };
};

// Farmer's carry: walking tall with a heavy weight in each hand.
const CARRY: Def = (kit) => {
  const hip: Pt = [44, 48];
  const frames = ([[[55, G - 2.5], [33, G - 2.5]], [[33, G - 2.5], [55, G - 2.5]]] as Pt[][]).map(([near, far], i) => {
    const out: Shape[] = [];
    const b = body({ hip, torso: -90, legs: [{ ankle: far, far: true }, { ankle: near }], arms: [{ angles: [84, 88] }] }, out, `carry ${i}`);
    if (kit === "bar") plate(b.hands[0], out, 7);
    else dumbbell(add(b.hands[0], 0, 2), out, 0, 1.5);
    return out;
  }) as [Shape[], Shape[]];
  return { view: [0, 0, 100], kit: floor(10, 90), frames, arrow: arrow([66, 40], [92, 40], -3) };
};

// Generic: a lifter holding a weight in each hand (only for lifts no pattern covers).
const GENERIC: Def = (kit) => {
  const frames = [0, 1].map((i) => {
    const out: Shape[] = [];
    const b = body({ hip: [42, 47.8], torso: -90, legs: [{ ankle: [41, G - 2.5] }], arms: [{ angles: [84, i ? 84 : 86] }] }, out, `generic ${i}`);
    if (kit === "bar") plate(b.hands[0], out, 8);
    else dumbbell(b.hands[0], out, 90);
    return out;
  }) as [Shape[], Shape[]];
  return { view: [0, 0, 100], kit: floor(), frames, arrow: "" };
};

const DEFS: Record<Pattern, Def> = {
  squat: SQUAT, hinge: HINGE, lunge: LUNGE, "hip-thrust": HIP_THRUST, bench: BENCH, "overhead-press": OVERHEAD,
  row: ROW, "pull-up": PULL_UP, curl: CURL, triceps: TRICEPS, raise: RAISE, "calf-raise": CALF,
  "leg-press": LEG_PRESS, knee: KNEE, core: CORE, shrug: SHRUG, carry: CARRY, generic: GENERIC,
};

// ── SVG output ──

const n = (v: number) => (Math.round(v * 10) / 10).toString();
const f = (p: Pt) => `${n(p[0])} ${n(p[1])}`;
function d(s: Shape): string {
  if (s.line) return "M" + s.line.map(f).join("L");
  const [[cx, cy], r] = s.circle!;
  return `M${n(cx - r)} ${n(cy)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0`;
}

/** Parses a catalog `sketch` value ("squat", "squat:front", ...) into a pattern and variant. */
export function parseSketch(sketch: string | null | undefined): { pattern: Pattern; variant: string } {
  const [p, v = ""] = (sketch ?? "").split(":");
  return { pattern: (PATTERNS as readonly string[]).includes(p) ? (p as Pattern) : "generic", variant: v };
}

/** Which equipment to draw, from the catalog's equipment list. */
export function kitFor(equipment: string[] = []): Kit {
  if (equipment.some((e) => /barbell|ez bar|smith/i.test(e))) return "bar";
  if (equipment.includes("Dumbbell")) return "db";
  if (equipment.includes("Cable")) return "cable";
  return "none";
}

const SPLINE = ".45 0 .55 1";
/**
 * SVG markup for one sketch. mode "anim" loops start → end (about 1.5 s each way, with a short
 * hold), "start" / "end" draw one frame, "ghost" draws the start pose faintly under the end pose.
 */
export function sketchSvg(sketch: string | null | undefined, kit: Kit, mode: "anim" | "start" | "end" | "ghost" = "anim", label = ""): string {
  const { pattern, variant } = parseSketch(sketch);
  const s = DEFS[pattern](kit, variant);
  const [a, b] = s.frames;
  const paths = a.map((sa, i) => {
    const da = d(sa), db = d(b[i]);
    const cls = `sk__${sa.cls}`;
    if (mode === "start") return `<path class="${cls}" d="${da}"/>`;
    if (mode === "end" || da === db) return `<path class="${cls}" d="${db}"/>`;
    if (mode === "ghost") return `<path class="${cls} sk__ghost" d="${da}"/><path class="${cls}" d="${db}"/>`;
    return `<path class="${cls}" d="${da}"><animate attributeName="d" dur="3.6s" repeatCount="indefinite" calcMode="spline" keyTimes="0;.08;.5;.58;1" keySplines="0 0 1 1;${SPLINE};0 0 1 1;${SPLINE}" values="${da};${da};${db};${db};${da}"/></path>`;
  });
  const [x, y, w] = s.view;
  const title = label ? `<title>${label.replace(/[<&"]/g, "")}</title>` : "";
  const arrow = s.arrow ? `<path class="sk__arrow${s.hold ? " sk__arrow--hold" : ""}" d="${s.arrow}"/>` : "";
  return `<svg class="sk__svg${s.clip ? " sk__svg--clip" : ""}" viewBox="${n(x)} ${n(y)} ${n(w)} ${n(w)}" role="img"${label ? ` aria-label="${label.replace(/[<&"]/g, "")}"` : ' aria-hidden="true"'}>${title}<g class="sk__wobble">${s.kit}${paths.join("")}</g>${arrow}</svg>`;
}

/** Self-check: every pattern and variant builds with matching frames and reachable limbs. */
export function sketchProblems(): string[] {
  strained.length = 0;
  const problems: string[] = [];
  const variants = ["", "front", "goblet", "seated", "pulldown", "curl", "hanging", "crunch", "hammer", "overhead", "dip", "lying", "kickback", "upright", "incline", "extension", "floor"];
  for (const p of PATTERNS)
    for (const kit of ["bar", "db", "cable", "none"] as Kit[])
      for (const v of variants) {
        const s = DEFS[p](kit, v);
        const [a, b] = s.frames;
        if (a.length !== b.length || a.some((x, i) => d(x).replace(/[-\d.]+/g, "") !== d(b[i]).replace(/[-\d.]+/g, "")))
          problems.push(`${p}:${v} ${kit}: frames differ in shape`);
      }
  return [...problems, ...new Set(strained)];
}
