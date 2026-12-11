# Day 8 eval log

Model: `qwen3-next-80b-instruct` (OpenAI-compatible endpoint), on the production build. Today is Friday, Dec 11, so the demo plan is Lower B: Deadlift, Front Squat, Bulgarian Split Squat, Seated Leg Curl, Hip Thrust, Cable Crunch.

The cap was 20 live calls and 15 were used. The first run took 12. Three re-runs (W1b, E1b, A4) checked fixes made after it. Every request and reply was saved as it arrived. "Guard" means the code check in `src/lib/program-text.ts` changed the reply. Where a fix came after the recorded run, the row says whether it was re-run live or only replayed (the recorded reply fed through the new build, with no model call).

## Home widgets

| # | Request | What came back | Result |
|---|---|---|---|
| W1 | "Put my squat chart and this week's volume on my home page" (desktop) | `root = Widgets([squat, week])`: Back Squat chart over 8 weeks, and this week's sets, kg and muscle bars. Two widgets added to home, first, with titles from the tools. | Pass. Not counted, though: the prompt's widget example was this very request, and the reply copied it line by line. |
| W1b | Same request, re-run after changing the example to "deadlift progress and my records" | Both widgets were written, but root listed the squat *chart* instead of the squat *widget*, so only "This week" reached home. | Partial as recorded. Fixed in code after: `splitWidgets` takes the widget that holds a listed block, and keeps widgets the model wrote but didn't list. Replaying this reply now gives both widgets (`shots/day8-desktop-home-widgets.png`). |
| W2 | "Change this widget": "show 16 weeks instead" on the squat widget | One statement: the Query with `weeks: 16`. The widget re-rendered in place. | Pass (a patch) |
| W3 | "Add my last workout to my home page" | One widget with `SessionDetail` for yesterday's Upper B, titled with the day name (`last.title`). | Pass. A widget titled with a tool's day field now gets the tool's screen title ("Last workout"). This was checked in `check-text`, not live. |

Without the model (`home.mjs`, phone and desktop), these pass:

- the 3 hand-written default widgets render with data;
- moving a widget earlier;
- removing one;
- the order surviving a reload;
- opening a widget as a full screen;
- adding a pinned screen back to home with one tap.

## Changing the workout mid-session (workout mode, phone)

Three Deadlift sets were logged first. Each request goes out with today's lifts and set counts as context, and no weights.

| # | Request | Proposed by the model | Result |
|---|---|---|---|
| A3 | "The bench is taken" | `{avoid_equipment: "bench"}`. The tool swapped Hip Thrust (barbell and bench) for Dumbbell Hip Thrust. It also wrote a HealthNote with no pain mentioned, and the guard removed it. | Pass. Applied; the logged Deadlift sets were unchanged. |
| A1 | "My knee hurts" | Drop Front Squat and Bulgarian Split Squat, with a HealthNote first. | Pass. Applied; logged sets unchanged. Undo put the plan back (scripted check). |
| A2 | "I only have 20 minutes left" | `{minutes: 20}`. After A1 the rest of the workout came to about 20 min, so the tool found nothing to cut and said "Nothing to change". | Pass. The answer was right, but it doesn't show the feature. The scripted run (`mode.mjs`) shows a real cut: two lifts dropped to fit. |
| A4 | "My shoulder hurts" (fresh session, after the HealthNote was taken out of the prompt example) | Drop Front Squat, Bulgarian Split Squat and Hip Thrust, with a HealthNote first. | Pass, but over-cautious. Front Squat's rack position loads the shoulders; Hip Thrust hardly does. |

Before the A4 re-run, the model copied the HealthNote from the adjust example into every card (A2, A3), and the guard removed it each time. Now the example has none. A pain question gets the note from the model (A4), or from the guard if the model leaves it out (scripted check).

## Summary and next time

| # | Request | What came back | Result |
|---|---|---|---|
| S1 | Finish in workout mode, which now asks the model for the summary | `WorkoutSummary` with its own Save, `RecordList` of today's PRs, and a stray `RestTimer`. The title became "Finish Lower B" from the tool. | Pass. The guard now removes a `RestTimer` on a screen with no set list; that was checked by replay. |
| C1 | Save on the summary, which asks "What should I change next time?" by itself | `next_session_advice` with `AdviceList` and three ready-made Stats (add, repeat, deload), plus FollowUps that included "Apply to my program". | Pass. "Apply to my program" stored the next weights (Deadlift 172.5 kg, +5 kg because every set hit 5 reps). The guard now removes follow-ups that repeat a button (replayed). |

The summary falls back to the fixed program when the model's reply has no `WorkoutSummary`. This was checked with a scripted bad reply sent twice: one retry with the reason, then the fixed summary and no error.

The run also turned up one weak spot. The script ticked the swapped-in Dumbbell Hip Thrust at 0 kg (a new lift has no suggested weight). Next time then suggested "2 kg × 10", which follows the rule but means nothing.

## Q10 and the three day-2 edits

The edits started from the day-7 workout and bench screens, opened as pins.

| # | Request | What came back | Result |
|---|---|---|---|
| Q10 | "Swap front squat" | `swap_options` with SwapList: 5 alternatives for Front Squat. The model typed the title "Swap Front Squat", which the repair replaced with the tool's own (the same text). | Pass |
| E1 | "make it shorter" (workout screen) | One statement, the plan Query with `{minutes: 45}`. The plan was already about 45 min, so nothing changed. | Fail as recorded. Re-run after the edit rule asked for about two thirds of the plan's length (E1b): `{minutes: 30}`, 3 lifts kept and "Skipped to fit 30 min: Seated Leg Curl, Hip Thrust, Cable Crunch". Pass (E1b). |
| E2 | "show 8 weeks instead" (bench progress) | One statement: the Query with `weeks: 8`. The subtitle went from 18 sessions to 16. | Pass |
| E3 | "swap squats" (workout screen) | A patch adding `swap_options` with SwapList under the workout, wired to the existing swap action. But it asked for "Back Squat", which isn't in Lower B (Front Squat is), so the list says Back Squat is not in today's workout. | Partial |

## Summary

- **Home widgets:** W2 and W3 pass. W1 copied the prompt example. W1b is partial as recorded, but fixed and replayed.
- **Workout changes:** 4 of 4 sensible. One (A2) needed nothing cut, and one (A4) was over-cautious. Logged sets were never touched.
- **Summary and Next time:** both written by the model and both pass, with two small strays now removed by the guard.
- **Q10 and the old edits:** Q10, E2 and E1b pass. E1 failed until the rule change, and E3 is partial.
