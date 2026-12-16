# ClearSugar 2 • Intelligence demo

[Open the website](https://craigpress.github.io/clearsugar2-demo/)

Choose a meal on Today, inspect the estimate in Replay and reveal what happened over the next two hours. Patterns compares two weeks. Select a row for the full day chart. New fortnight generates another fictional series.

This is a standalone educational simulation. Live plays back generated readings. Models compares two simple baselines on synthetic data. The three iOS views are fixed screenshots with fictional inputs. No sign-in, tracking scripts, patient records, clinical model, pump access or treatment advice.

## Run locally

Open `index.html` with `demo.js` alongside it. The JavaScript includes the images. To rebuild after editing the standalone JSX or replacing a screenshot, use Node 22, `npm ci --legacy-peer-deps` and `npm run build`. Styles live in `index.html`.

## Credits

The browser source in `demo.jsx` combines the ClearSugar 2 Community demo views, synthetic generator and day chart helpers. The iOS examples were rendered on macOS from ClearSugar SwiftUI review views using synthetic fixtures. The calculator shown in those images derives from [faBolusCore](https://github.com/faBolus-app/faBolus/tree/6bc06a2b519e22643d2e8402b3b76439c02a73f1/Packages/faBolusCore/Sources/faBolusCore) and James Woglom’s [pumpX2](https://github.com/jwoglom/pumpX2). No delivery code is included. See [AGPL-3.0](LICENSE) and [third-party notices](NOTICES.txt).
