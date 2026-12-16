# ClearSugar 2 • Intelligence demo

[Open the website](https://craigpress.github.io/clearsugar2-demo/)

The demo follows ClearSugar 2’s Intelligence navigation. Choose **New data** to regenerate the fictional fortnight. Nothing connects to a patient, personal server or device.

- [Dashboard](https://craigpress.github.io/clearsugar2-demo/#dashboard) shows the latest reading, selectable chart windows, forecast overlays and glucose statistics.
- [Trends](https://craigpress.github.io/clearsugar2-demo/#day) has Day and Patterns views with a 7 or 14 day glucose profile and hourly insulin charts.
- [Analysis](https://craigpress.github.io/clearsugar2-demo/#analysis) covers meals, corrections, basal rates, carb coverage, pump sites, highs and lows, and overnight glucose. Overnight shows complete nights without inferring medication use.
- [AI Insights](https://craigpress.github.io/clearsugar2-demo/#insights) calculates reports, patterns and answers to sample questions locally. No AI provider is contacted.
- [Meals](https://craigpress.github.io/clearsugar2-demo/#meals) includes date and match filters, fictional meal names and match status, glucose curves and replay links.

| Intelligence section | Views |
| --- | --- |
| [Today](https://craigpress.github.io/clearsugar2-demo/#intelligence/today) | 14-day summary, 24-hour chart, Live playback |
| [Models](https://craigpress.github.io/clearsugar2-demo/#intelligence/models/history) | Recorded forecasts, Historical backtests by hour, event and low warnings, Lab |
| [Replay](https://craigpress.github.io/clearsugar2-demo/#intelligence/replay/review) | Forecast review, Episodes, episode details and Replay at issue time |
| [Patterns](https://craigpress.github.io/clearsugar2-demo/#intelligence/patterns) | Findings, synchronized Timeline and 14-day grid |
| [Data](https://craigpress.github.io/clearsugar2-demo/#intelligence/data) | Coverage, simulation dates and forecast counts |

Select an hour in Historical backtests, then replay one of its examples. The observation stays hidden until you reveal it. The models are five illustrative mathematical methods. These comparisons describe synthetic data only and do not evaluate a deployed clinical model. The three bolus views are fixed fictional screenshots with no dosing or device controls.

## Run locally

Open `index.html` with `demo.js` alongside it. The JavaScript includes the images. To rebuild after editing the standalone JSX or replacing a screenshot, use Node 22, `npm ci --legacy-peer-deps` and `npm run build`. Styles live in `index.html`.

## Credits

The browser source in `demo.jsx` combines the ClearSugar 2 Community demo views, synthetic generator and day chart helpers. The dashboard, Trends patterns, Meals layout and glucose detail, Insights cards, glucose and timeline charts, forecast player, historical error profiles and analysis views are adapted from the ClearSugar 2 web interface. The embedded Geist font uses the SIL Open Font License in index.html. The iOS examples were rendered on macOS from ClearSugar SwiftUI review views using synthetic fixtures. The calculator shown in those images derives from [faBolusCore](https://github.com/faBolus-app/faBolus/tree/6bc06a2b519e22643d2e8402b3b76439c02a73f1/Packages/faBolusCore/Sources/faBolusCore) and James Woglom’s [pumpX2](https://github.com/jwoglom/pumpX2). No delivery code is included. See [AGPL-3.0](LICENSE) and [third-party notices](NOTICES.txt).
