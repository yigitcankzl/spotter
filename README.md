# Spotter

A strength-training log where the model writes the screens in OpenUI Lang, and every weight in them comes from your own log.

Live demo: **[spotter.yigitcankzl.dev](https://spotter.yigitcankzl.dev)**

| Home: every block is a widget | A sore knee mid-workout | The summary, matched to your history |
|---|---|---|
| ![Home with the Today widget](shots/day10-home.png) | ![The change card beside the set rows](shots/day10-change-card.png) | ![Workout summary compared with the imported workout](shots/day10-summary.png) |

- **Your program, written for you.** Say how you train, paste your routine, or import a Strong or Hevy export; the model writes the program as a screen you can edit by tapping (no model call) or by asking.
- **Home is yours.** Today's workout, charts, records: each is a stored OpenUI program that re-runs its Queries with fresh data. "Add to home" works on any screen; a pencil changes any widget.
- **Workout mode for the gym.** One lift at a time, big set rows, rest countdown, plates per side, kg or lb, offline. When something changes ("knee is sore today", typed or said through the mic), the model proposes a change card; code decides which lifts a sore knee, shoulder or back rules out.
- **Every weight comes from your log.** Tools that run in the browser compute every weight, PR, comparison and next-time call. The model writes the layout and the program's sets × reps; a guard checks every reply in code before it is shown and asks once more if it is broken.
- **Finish, then next time.** The summary is written while you log the last sets, compares with the last time you did that workout (imported ones too), and leads to next session's weights.

## Run it

Needs Node 22+ and an OpenAI-compatible chat completions endpoint.

```bash
npm install
cat > .env <<'EOF'
OPENUI_LLM_API_BASE=https://your-endpoint/v1
OPENUI_LLM_API_KEY=...
OPENUI_LLM_MODEL=your-model
EOF
npm run dev      # http://127.0.0.1:3000  (or: npm run build && npm start)
node scripts/check-text.ts && node scripts/check-program.ts && node scripts/check-import.ts   # the checks
```

The demo opens with 8 weeks of generated history (labelled as demo data); "Start fresh" or an import replaces it. Your log is stored in the browser; the model gets only the context a question needs (your program's days, today's lifts, a summary of your workouts). How it works, what the model writes and what the code decides, and the known limits: [docs/HOW-IT-WORKS.md](docs/HOW-IT-WORKS.md). Test runs: [docs/evals-day10.md](docs/evals-day10.md).

Built for the Burn The Chat buildathon (Application track). Exercise data: [wger](https://wger.de), CC-BY-SA 4.0. UI runtime: [OpenUI](https://github.com/thesysdev/openui). Fonts: Kalam and Atkinson Hyperlegible Next, SIL OFL. Strong and Hevy are trademarks of their owners; Spotter only reads the CSV files they export.
