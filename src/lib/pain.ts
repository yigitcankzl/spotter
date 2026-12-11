// Pain or injury -> the movements to leave out. Decided here in code, not by the model: the model (or the
// guard, from the lifter's words) only names the body part, and every tool that lists lifts filters with it.
// ponytail: a fixed map from common coaching practice, not medical advice; extend per body part as needed.

interface LiftLike {
  id: string;
  pattern: string | null;
}

const MAP: Record<string, { patterns: string[]; ids: string[] }> = {
  knee: {
    patterns: ["squat", "lunge", "knee extension"],
    ids: ["sumo-deadlift", "leg-press", "single-leg-press", "hack-squat", "step-up", "leg-press-calf-raise"],
  },
  shoulder: {
    patterns: ["vertical push", "raise", "chest fly"],
    ids: ["dips", "bench-dips", "upright-row", "push-press", "landmine-press", "pull-up", "chin-up", "skull-crusher"],
  },
  "lower back": {
    patterns: ["hinge"],
    ids: ["barbell-row", "underhand-barbell-row", "pendlay-row", "t-bar-row", "meadows-row", "good-morning", "back-squat", "front-squat", "back-extension", "farmer-s-carry"],
  },
  elbow: {
    patterns: ["triceps extension", "curl"],
    ids: ["close-grip-bench-press", "dips", "bench-dips", "chin-up"],
  },
  wrist: {
    patterns: [],
    ids: ["front-squat", "push-up", "weighted-push-up", "close-grip-bench-press", "barbell-curl", "skull-crusher"],
  },
  hip: {
    patterns: ["lunge", "hip extension"],
    ids: ["sumo-deadlift", "bulgarian-split-squat", "deadlift"],
  },
};

const WORDS: [RegExp, string][] = [
  [/\bknees?\b/i, "knee"],
  [/\bshoulders?\b/i, "shoulder"],
  [/\b(lower|low)\s*back\b|\bback (pain|hurts|is sore|tweak)|\blumbar\b/i, "lower back"],
  [/\belbows?\b/i, "elbow"],
  [/\bwrists?\b/i, "wrist"],
  [/\bhips?\b/i, "hip"],
];

const PAIN_WORDS = /\b(pain|hurts?|hurting|sore|ache|aching|injur\w*|tweak\w*|strain\w*|twing\w*|bad|irritat\w*)\b/i;

/** Body parts named in a piece of text ("knee", "my shoulders" -> ["knee", "shoulder"]). */
export function bodyParts(text: string): string[] {
  return [...new Set(WORDS.filter(([re]) => re.test(text)).map(([, part]) => part))];
}

/** Body parts the lifter says hurt: a body part plus a pain word in the same request. */
export function painParts(question: string): string[] {
  return PAIN_WORDS.test(question) ? bodyParts(question) : [];
}

/** True when a lift loads a sore body part. */
export function hurts(lift: LiftLike, parts: string[]): boolean {
  return parts.some((p) => {
    const m = MAP[p];
    return !!m && (m.ids.includes(lift.id) || (!!lift.pattern && m.patterns.includes(lift.pattern)));
  });
}

/** "knee" -> "squats, lunges, leg extensions and the like" for a title or a note. */
export function painLabel(parts: string[]) {
  return parts.join(" and ");
}
