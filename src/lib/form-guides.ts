// Curated form notes for the main lifts. The form_guide tool returns these verbatim,
// so the model never writes coaching claims itself.

export interface FormGuide {
  setup: string;
  steps: string[];
  mistakes: string[];
}

export const FORM_SOURCE = "Spotter form notes: general technique cues written for this app, not personal coaching.";

export const FORM_GUIDES: Record<string, FormGuide> = {
  "back-squat": {
    setup: "Bar on your upper back, feet about shoulder width, toes turned out a little.",
    steps: [
      "Brace: big breath into your belly, then tighten your trunk.",
      "Unrack, take two or three steps back and set your feet.",
      "Sit down and back between your hips, knees tracking over your toes.",
      "Go as deep as you can keep a neutral back, then drive up through the whole foot.",
      "Breathe out at the top, re-brace before the next rep.",
    ],
    mistakes: [
      "Knees caving in on the way up.",
      "Heels lifting off the floor.",
      "Hips shooting up first so the bar ends up over your toes.",
      "Losing the brace at the bottom.",
    ],
  },
  "front-squat": {
    setup: "Bar resting on the front of your shoulders, elbows high, fingertips under the bar.",
    steps: [
      "Brace before you unrack and keep your elbows up the whole time.",
      "Feet about shoulder width, toes slightly out.",
      "Sit straight down, keeping your torso upright.",
      "Push your knees forward and out over your toes.",
      "Drive up and lead with your elbows.",
    ],
    mistakes: [
      "Elbows dropping, so the bar rolls forward.",
      "Leaning the torso forward like a back squat.",
      "Gripping the bar hard with the whole hand when wrists are tight.",
    ],
  },
  "bench-press": {
    setup: "Eyes under the bar, feet flat, shoulder blades pulled back and down, slight arch.",
    steps: [
      "Grip a little wider than shoulder width with your wrists stacked over your elbows.",
      "Unrack with straight arms and bring the bar over your shoulders.",
      "Lower under control to your lower chest, elbows about 45 degrees from your body.",
      "Touch, then press up and slightly back toward your face.",
      "Keep your shoulder blades pinned and your butt on the bench.",
    ],
    mistakes: [
      "Flaring elbows straight out to the sides.",
      "Bouncing the bar off the chest.",
      "Butt lifting off the bench.",
      "Shoulders rolling forward at lockout.",
    ],
  },
  deadlift: {
    setup: "Bar over mid-foot, feet hip width, hands just outside your legs.",
    steps: [
      "Hinge down to the bar and grip it without moving the bar.",
      "Drop your hips until your shins touch the bar, chest up, back flat.",
      "Brace and pull the slack out of the bar.",
      "Push the floor away, keeping the bar against your legs.",
      "Stand tall with hips and knees locked, then lower the same path.",
    ],
    mistakes: [
      "Rounding the lower back off the floor.",
      "Bar drifting away from the legs.",
      "Jerking the bar instead of pulling the slack out.",
      "Leaning back hard at lockout.",
    ],
  },
  "romanian-deadlift": {
    setup: "Start standing with the bar, feet hip width, soft knees.",
    steps: [
      "Push your hips back while the bar slides down your thighs.",
      "Keep your back flat and the bar close to your legs.",
      "Lower until you feel a strong hamstring stretch, usually just below the knee.",
      "Drive your hips forward to stand back up.",
    ],
    mistakes: [
      "Bending the knees so it turns into a squat.",
      "Rounding the back to reach lower.",
      "Letting the bar swing away from the legs.",
    ],
  },
  "overhead-press": {
    setup: "Bar on the front of your shoulders, grip just outside shoulder width, glutes tight.",
    steps: [
      "Brace your trunk and squeeze your glutes.",
      "Tuck your chin back and press the bar straight up.",
      "Once the bar passes your forehead, bring your head through.",
      "Lock out with the bar over your mid-foot, then lower to your shoulders.",
    ],
    mistakes: [
      "Leaning back and turning it into an incline press.",
      "Pressing the bar forward around your face.",
      "Using the legs to push the bar (that is a push press).",
    ],
  },
  "barbell-row": {
    setup: "Hinge forward to about 45 degrees, back flat, bar hanging under your shoulders.",
    steps: [
      "Brace and keep your torso angle fixed.",
      "Pull the bar to your lower ribs, elbows going back.",
      "Squeeze your shoulder blades together at the top.",
      "Lower under control to straight arms.",
    ],
    mistakes: [
      "Standing up more on every rep.",
      "Jerking the weight with the hips.",
      "Pulling to the chest with elbows flared high.",
    ],
  },
  "pull-up": {
    setup: "Hang from the bar with an overhand grip a little wider than shoulder width.",
    steps: [
      "Start from a full hang and pull your shoulders down first.",
      "Pull your elbows toward your ribs until your chin clears the bar.",
      "Keep your legs still and your trunk braced.",
      "Lower all the way to a full hang.",
    ],
    mistakes: [
      "Kicking or swinging to get up.",
      "Half reps that never reach a full hang.",
      "Shrugging the shoulders up to the ears.",
    ],
  },
  "hip-thrust": {
    setup: "Upper back on a bench, bar padded over your hips, feet flat about hip width.",
    steps: [
      "Tuck your chin and keep your ribs down.",
      "Drive through your heels and lift your hips until your thighs are level.",
      "Squeeze your glutes at the top for a moment.",
      "Lower under control without resting on the floor.",
    ],
    mistakes: [
      "Arching the lower back instead of extending the hips.",
      "Feet too far away so the hamstrings take over.",
      "Pushing through the toes.",
    ],
  },
  "bulgarian-split-squat": {
    setup: "Rear foot on a bench, front foot far enough forward that you can drop straight down.",
    steps: [
      "Hold dumbbells at your sides and brace.",
      "Lower your back knee toward the floor.",
      "Keep most of your weight on the front foot.",
      "Drive up through the front heel; finish all reps before switching legs.",
    ],
    mistakes: [
      "Front foot too close, so the heel lifts.",
      "Pushing off the back foot.",
      "Front knee caving inward.",
    ],
  },
  "leg-press": {
    setup: "Back flat against the pad, feet shoulder width in the middle of the platform.",
    steps: [
      "Release the safeties and brace.",
      "Lower the sled until your knees reach about 90 degrees or a bit deeper.",
      "Keep your lower back on the pad.",
      "Press through the whole foot without locking the knees hard.",
    ],
    mistakes: [
      "Going so deep that the lower back lifts off the pad.",
      "Knees caving in.",
      "Snapping the knees into lockout.",
    ],
  },
};
