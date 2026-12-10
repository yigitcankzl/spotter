# Spotter

A strength-training log where every question opens the right screen, not a chat reply.

Ask "What should I do today?" and you get a workout screen with a set table and a rest timer. Ask "How's my bench going?" and you get an e1RM chart with PR markers. Ask "How much did I train this week?" and you get a week strip and sets per muscle group. The model ([OpenUI Lang](https://www.openui.com)) only decides which screen to build and which lifts to show. Every weight, rep, PR and volume number comes from your log through OpenUI `Query` and `Mutation` tools that run in the browser.

Built for the Burn The Chat buildathon (Application track).

![Day 1 screens](shots/day1-sheet.jpg)

## How it works

- **Screens, not messages.** The model writes one OpenUI Lang program per question. It streams into the main view as a full screen with `root = Screen(...)`.
- **Live data, no invented numbers.** Programs read data with `Query("get_today_plan" | "exercise_history" | "weekly_volume" | ...)` and write with `Mutation("log_set", {set: $set})`. Tools are a client-side `toolProvider` over the local log (`src/lib/tools.ts`).
- **Logging sets.** `SetLogger` writes the checked set into the `$set` binding and runs `Action([@Run(logSet), @Run(plan)])`, so the set is saved through the `log_set` mutation and the plan query refetches. The `log_set` tool emits an event that starts the `RestTimer`.
- **Pinned screens.** Pin saves the program text. Opening a pin renders it again with no model call; its queries read your current data.
- **Edits.** With a screen open, the input bar sends the current program and the model replies in edit mode; the patch is merged with `mergeStatements`.
- **Health line.** Any mention of pain or injury adds a fixed `HealthNote` ("If pain persists, see a professional"). Spotter doesn't diagnose.

Custom components (`src/lib/library.tsx`): `Screen`, `Section`, `StatRow`/`Stat`, `Text`, `Note`, `HealthNote`, `FollowUps`, `Button`, `WorkoutProgress`, `SetLogger`, `RestTimer`, `ProgressChart`, `MuscleVolume`, `WeekStrip`, `SessionList`, `RecordList`, `ExerciseCard`. The system prompt is generated from this library (`npm run spec` writes `src/generated/spec.json`) plus tool specs, rules and three example programs (`src/lib/prompt.ts`, `src/lib/examples.ts`).

## What's real and what's demo

| | |
|---|---|
| Training log | **Demo data.** About 8 weeks of generated history for one demo lifter ("Alex") on a 4-day upper/lower split: progressive overload with noise, a bench stall, a missed week of squats, a deload two weeks ago and a bench PR this week. Dates are relative to today. It is labelled "Demo data" in the app and can be reset. |
| Sets you log | Real. Stored in your browser's localStorage, together with the demo history. Nothing is sent to a server. |
| Exercise catalog | Real. 128 common lifts from the [wger](https://wger.de) exercise database (CC-BY-SA 4.0), snapshot in `data/exercises.json`, built by `npm run catalog`. Display names, muscle groups and equipment were corrected by hand for some entries. |
| Screens | Written live by the model for each question. |

## Run it

Requires Node 22+ and an OpenAI-compatible chat completions endpoint.

```bash
npm install
cat > .env <<'EOF'
OPENUI_LLM_API_BASE=https://your-endpoint/v1
OPENUI_LLM_API_KEY=...
OPENUI_LLM_MODEL=your-model
EOF
npm run dev      # http://127.0.0.1:3000
# or
npm run build && npm start
```

The key stays on the server: the browser calls `/api/screen`, which streams the model's reply. Development was done with `qwen3-next-80b-instruct`.

## Known limits (day 1)

- Swapping exercises (`swap_exercise`) exists as a tool but no screen uses it yet.
- Units are kg only; one demo lifter, one program.

## Credits

Exercise data: [wger](https://wger.de), CC-BY-SA 4.0. UI runtime: [OpenUI](https://github.com/thesysdev/openui).
