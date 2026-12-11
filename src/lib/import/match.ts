// Match an exercise name from another app ("Bench Press (Barbell)", "Lat Pulldown - Close Grip (Cable)")
// to Spotter's catalog: exact name, then an alias table, then a fuzzy token match.
// Anything below the fuzzy threshold stays a custom lift (kept, drawn with the generic sketch).

import { CATALOG, type CatalogExercise } from "../catalog";

export type MatchHow = "exact" | "alias" | "fuzzy" | "none";
export interface Match {
  id: string | null;
  how: MatchHow;
  /** 0..1, 1 for exact and alias */
  score: number;
}

const SYNONYMS: [RegExp, string][] = [
  [/\bpull ?ups?\b|\bpullups?\b/g, "pull up"],
  [/\bchin ?ups?\b|\bchinups?\b/g, "chin up"],
  [/\bpush ?ups?\b|\bpushups?\b/g, "push up"],
  [/\bsit ?ups?\b/g, "sit up"],
  [/\bskull ?crushers?\b/g, "skull crusher"],
  [/\btriceps?\b/g, "triceps"],
  [/\bbiceps?\b/g, "biceps"],
  [/\bdb\b/g, "dumbbell"],
  [/\bbb\b/g, "barbell"],
  [/\bkb\b/g, "kettlebell"],
  [/\bez ?bar\b|\bezbar\b|\bez\b/g, "ez bar"],
  [/\bsz ?bar\b/g, "ez bar"],
  [/\brdl\b/g, "romanian deadlift"],
  [/\bohp\b/g, "overhead press"],
  [/\bdips\b/g, "dip"],
  [/\bextensions\b/g, "extension"],
  [/\braises\b/g, "raise"],
  [/\bcurls\b/g, "curl"],
  [/\brows\b/g, "row"],
  [/\bsquats\b/g, "squat"],
  [/\blunges\b/g, "lunge"],
  [/\bflyes|\bflys|\bflies|\bfly\b/g, "fly"],
  [/\bshrugs\b/g, "shrug"],
  [/\bcrunches\b/g, "crunch"],
  [/\bthrusts\b/g, "thrust"],
  [/\bpulldowns\b/g, "pulldown"],
  [/\bpushdowns\b/g, "pushdown"],
  [/\bfarmers?\b|\bfarmer s\b/g, "farmer"],
];

/** "Triceps Pushdown (Cable - Straight Bar)" -> "triceps pushdown cable straight bar" */
export function normName(s: string): string {
  let out = s
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  for (const [re, to] of SYNONYMS) out = out.replace(re, to);
  return out.replace(/\s+/g, " ").trim();
}

/** "Bench Press (Barbell)" -> { base: "bench press", equip: "barbell" } */
export function splitName(raw: string): { base: string; equip: string } {
  const m = raw.match(/^(.*?)\s*\(([^)]*)\)\s*$/);
  return m ? { base: normName(m[1]), equip: normName(m[2]) } : { base: normName(raw), equip: "" };
}

// Names as Strong and Hevy write them (normalised), and common gym shorthand.
// Keys are matched against the whole name first, then the name without its "(equipment)".
export const ALIASES: Record<string, string> = {
  squat: "back-squat",
  "squat barbell": "back-squat",
  "back squat barbell": "back-squat",
  "high bar squat": "back-squat",
  "low bar squat": "back-squat",
  "pause squat barbell": "paused-squat",
  "pause squat": "paused-squat",
  "box squat barbell": "box-squat",
  "front squat barbell": "front-squat",
  "goblet squat kettlebell": "goblet-squat",
  "goblet squat dumbbell": "goblet-squat",
  "hack squat machine": "hack-squat",
  "hack squat": "hack-squat",
  "squat smith machine": "smith-machine-squat",
  "belt squat machine": "belt-squat",
  "leg press machine": "leg-press",
  "single leg press machine": "single-leg-press",
  "bulgarian split squat dumbbell": "bulgarian-split-squat",
  "split squat dumbbell": "dumbbell-split-squat",
  "lunge dumbbell": "walking-lunge",
  "walking lunge dumbbell": "walking-lunge",
  "lunge barbell": "barbell-lunge",
  "reverse lunge dumbbell": "reverse-lunge",
  "step up dumbbell": "step-up",
  "leg extension machine": "leg-extension",
  "bench press barbell": "bench-press",
  "bench press dumbbell": "dumbbell-bench-press",
  "bench press close grip barbell": "close-grip-bench-press",
  "close grip bench press": "close-grip-bench-press",
  "incline bench press barbell": "incline-bench-press",
  "incline bench press dumbbell": "incline-dumbbell-press",
  "incline press dumbbell": "incline-dumbbell-press",
  "decline bench press barbell": "decline-bench-press",
  "floor press dumbbell": "dumbbell-floor-press",
  "chest press machine": "machine-chest-press",
  "incline bench press smith machine": "smith-incline-press",
  "chest fly dumbbell": "dumbbell-fly",
  "incline chest fly dumbbell": "incline-dumbbell-fly",
  "cable crossover": "cable-fly",
  "chest fly cable": "cable-fly",
  "cable fly crossovers": "cable-fly",
  "low cable fly crossovers": "low-to-high-cable-fly",
  "chest fly machine": "pec-deck",
  "butterfly pec deck": "pec-deck",
  "pec deck machine": "pec-deck",
  "push up": "push-up",
  "push up weighted": "weighted-push-up",
  "chest dip": "dips",
  "triceps dip": "dips",
  dip: "dips",
  "bench dip": "bench-dips",
  "deadlift barbell": "deadlift",
  "sumo deadlift barbell": "sumo-deadlift",
  "rack pull barbell": "rack-pull",
  "romanian deadlift barbell": "romanian-deadlift",
  "romanian deadlift dumbbell": "dumbbell-romanian-deadlift",
  "stiff leg deadlift barbell": "stiff-leg-deadlift",
  "straight leg deadlift barbell": "stiff-leg-deadlift",
  "single leg romanian deadlift dumbbell": "single-leg-rdl",
  "good morning barbell": "good-morning",
  "bent over row barbell": "barbell-row",
  "bent over row": "barbell-row",
  "barbell row": "barbell-row",
  "bent over row underhand barbell": "underhand-barbell-row",
  "pendlay row barbell": "pendlay-row",
  "dumbbell row": "one-arm-dumbbell-row",
  "bent over one arm row dumbbell": "one-arm-dumbbell-row",
  "one arm row dumbbell": "one-arm-dumbbell-row",
  "chest supported incline row dumbbell": "chest-supported-dumbbell-row",
  "t bar row": "t-bar-row",
  "t bar row machine": "t-bar-row",
  "seated row cable": "seated-cable-row",
  "seated cable row v grip cable": "seated-cable-row",
  "seated cable row bar grip": "seated-cable-row",
  "seated row machine": "machine-row",
  "iso lateral row machine": "machine-row",
  "inverted row": "inverted-row",
  "lat pulldown cable": "lat-pulldown",
  "lat pulldown machine": "lat-pulldown",
  "lat pulldown close grip cable": "close-grip-lat-pulldown",
  "lat pulldown wide grip cable": "lat-pulldown",
  "lat pulldown single arm": "single-arm-lat-pulldown",
  "pull up": "pull-up",
  "pull up weighted": "pull-up",
  "pull up assisted": "assisted-pull-up",
  "assisted pull up": "assisted-pull-up",
  "chin up": "chin-up",
  "chin up weighted": "chin-up",
  "straight arm pulldown cable": "straight-arm-pulldown",
  "straight arm pulldown": "straight-arm-pulldown",
  "pullover dumbbell": "dumbbell-pullover",
  "back extension": "back-extension",
  "back extension hyperextension": "back-extension",
  hyperextension: "back-extension",
  "shrug barbell": "barbell-shrug",
  "shrug dumbbell": "dumbbell-shrug",
  "overhead press barbell": "overhead-press",
  "strict military press barbell": "overhead-press",
  "military press": "overhead-press",
  "strict press": "overhead-press",
  "shoulder press barbell": "overhead-press",
  "seated overhead press barbell": "seated-barbell-press",
  "overhead press dumbbell": "dumbbell-shoulder-press",
  "shoulder press dumbbell": "dumbbell-shoulder-press",
  "seated overhead press dumbbell": "dumbbell-shoulder-press",
  "shoulder press machine": "machine-shoulder-press",
  "overhead press machine": "machine-shoulder-press",
  "arnold press dumbbell": "arnold-press",
  "push press barbell": "push-press",
  "landmine press": "landmine-press",
  "lateral raise dumbbell": "lateral-raise",
  "lateral raise cable": "cable-lateral-raise",
  "lateral raise machine": "machine-lateral-raise",
  "front raise dumbbell": "front-raise",
  "front raise barbell": "front-raise",
  "reverse fly dumbbell": "rear-delt-fly",
  "rear delt reverse fly dumbbell": "rear-delt-fly",
  "reverse fly cable": "cable-rear-delt-fly",
  "rear delt reverse fly cable": "cable-rear-delt-fly",
  "rear delt reverse fly machine": "rear-delt-fly",
  "face pull cable": "face-pull",
  "face pull": "face-pull",
  "upright row barbell": "upright-row",
  "upright row cable": "upright-row",
  "biceps curl barbell": "barbell-curl",
  "biceps curl dumbbell": "dumbbell-curl",
  "biceps curl cable": "cable-curl",
  "biceps curl ez bar": "ez-bar-curl",
  "ez bar biceps curl": "ez-bar-curl",
  "curl ez bar": "ez-bar-curl",
  "hammer curl dumbbell": "hammer-curl",
  "hammer curl cable": "hammer-curl",
  "incline curl dumbbell": "incline-dumbbell-curl",
  "preacher curl barbell": "preacher-curl",
  "preacher curl ez bar": "preacher-curl",
  "preacher curl dumbbell": "preacher-curl",
  "preacher curl machine": "preacher-curl",
  "concentration curl dumbbell": "concentration-curl",
  "spider curl dumbbell": "spider-curl",
  "reverse curl barbell": "reverse-curl",
  "reverse curl ez bar": "reverse-curl",
  "triceps pushdown": "triceps-pushdown",
  "triceps pushdown cable straight bar": "triceps-pushdown",
  "triceps pushdown cable": "triceps-pushdown",
  "triceps rope pushdown": "rope-pushdown",
  "triceps pushdown cable rope": "rope-pushdown",
  "triceps pushdown rope": "rope-pushdown",
  "triceps extension cable": "overhead-cable-extension",
  "overhead triceps extension cable": "overhead-cable-extension",
  "triceps extension dumbbell": "overhead-dumbbell-extension",
  "overhead triceps extension dumbbell": "overhead-dumbbell-extension",
  "skull crusher barbell": "skull-crusher",
  "skull crusher ez bar": "skull-crusher",
  "skull crusher dumbbell": "dumbbell-skull-crusher",
  "triceps kickback dumbbell": "triceps-kickback",
  "triceps extension machine": "machine-triceps-extension",
  "hip thrust barbell": "hip-thrust",
  "hip thrust machine": "hip-thrust",
  "hip thrust dumbbell": "dumbbell-hip-thrust",
  "glute bridge barbell": "glute-bridge",
  "glute kickback cable": "cable-glute-kickback",
  "lying leg curl machine": "lying-leg-curl",
  "seated leg curl machine": "seated-leg-curl",
  "leg curl machine": "lying-leg-curl",
  "nordic hamstring curl": "nordic-curl",
  "glute ham raise": "glute-ham-raise",
  "standing calf raise machine": "standing-calf-raise",
  "standing calf raise": "standing-calf-raise",
  "calf raise standing": "standing-calf-raise",
  "standing calf raise smith machine": "standing-calf-raise",
  "standing calf raise barbell": "standing-calf-raise",
  "seated calf raise machine": "seated-calf-raise",
  "seated calf raise plate loaded": "seated-calf-raise",
  "calf press on leg press": "leg-press-calf-raise",
  "calf press machine": "leg-press-calf-raise",
  "standing calf raise dumbbell": "dumbbell-calf-raise",
  "hanging leg raise": "hanging-leg-raise",
  "hanging knee raise": "hanging-knee-raise",
  "lying leg raise": "lying-leg-raise",
  "leg raise": "lying-leg-raise",
  "cable crunch": "cable-crunch",
  "crunch": "crunch",
  "ab wheel": "ab-wheel-rollout",
  "ab wheel rollout": "ab-wheel-rollout",
  "plank": "plank",
  "side plank": "side-plank",
  "pallof press cable": "pallof-press",
  "cable woodchop": "cable-woodchopper",
  "wood chop cable": "cable-woodchopper",
  "russian twist": "russian-twist",
  "farmer walk": "farmer-s-carry",
  "farmer walk dumbbell": "farmer-s-carry",
  "farmer carry": "farmer-s-carry",
  "suitcase carry": "suitcase-carry",
};

const BY_ID = new Map(CATALOG.map((e) => [e.id, e]));
const BY_NORM = new Map(CATALOG.map((e) => [normName(e.name), e.id]));

const STOP = new Set(["the", "a", "with", "on", "grip", "machine", "cable", "barbell", "dumbbell", "bar", "plate", "loaded", "standing", "seated"]);
const EQUIP_WORDS: Record<string, string> = {
  barbell: "Barbell",
  dumbbell: "Dumbbell",
  cable: "Cable",
  machine: "Machine",
  "smith machine": "Smith machine",
  "ez bar": "EZ bar",
  kettlebell: "Dumbbell",
  "resistance band": "Resistance band",
  band: "Resistance band",
  bodyweight: "Bodyweight",
};

function tokens(s: string) {
  return s.split(" ").filter((w) => w.length > 1 && !STOP.has(w));
}

/** Dice overlap of the significant words, with a nudge for matching equipment. */
function fuzzyScore(base: string, equip: string, ex: CatalogExercise): number {
  const a = tokens(base);
  const b = tokens(normName(ex.name));
  if (!a.length || !b.length) return 0;
  const shared = a.filter((w) => b.includes(w)).length;
  let score = (2 * shared) / (a.length + b.length);
  const want = EQUIP_WORDS[equip] ?? Object.entries(EQUIP_WORDS).find(([k]) => equip.includes(k))?.[1];
  if (want && ex.equipment.includes(want)) score += 0.1;
  else if (want) score -= 0.1;
  return score;
}

export const FUZZY_THRESHOLD = 0.7;

export function matchExercise(raw: string): Match {
  const full = normName(raw);
  const { base, equip } = splitName(raw);
  if (!full) return { id: null, how: "none", score: 0 };
  const equipOk = (id: string) => {
    if (!equip) return true;
    const want = EQUIP_WORDS[equip] ?? Object.entries(EQUIP_WORDS).find(([k]) => equip.includes(k))?.[1];
    return !want || BY_ID.get(id)!.equipment.includes(want);
  };
  // 1. Exact: the whole name, or the equipment in front ("Bench Press (Dumbbell)" -> "Dumbbell Bench Press").
  for (const key of [full, equip ? `${equip} ${base}` : ""]) {
    if (key && BY_NORM.has(key)) return { id: BY_NORM.get(key)!, how: "exact", score: 1 };
  }
  // 2. Alias table, with the equipment.
  for (const key of [full, `${base} ${equip}`.trim()]) {
    const id = ALIASES[key];
    if (id && BY_ID.has(id)) return { id, how: "alias", score: 1 };
  }
  // 3. The name without its equipment, when the equipment agrees ("Bench Press (Barbell)").
  const plain = BY_NORM.get(base) ?? ALIASES[base];
  if (plain && BY_ID.has(plain) && equipOk(plain)) return { id: plain, how: BY_NORM.has(base) ? "exact" : "alias", score: 1 };
  // 3. Fuzzy.
  let best: { id: string; score: number } | null = null;
  for (const ex of CATALOG) {
    const s = fuzzyScore(base, equip, ex);
    if (!best || s > best.score) best = { id: ex.id, score: s };
  }
  if (best && best.score >= FUZZY_THRESHOLD) return { id: best.id, how: "fuzzy", score: Math.min(1, Math.round(best.score * 100) / 100) };
  return { id: null, how: "none", score: best ? Math.max(0, Math.round(best.score * 100) / 100) : 0 };
}
