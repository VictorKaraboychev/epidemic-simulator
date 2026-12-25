# Epidemic simulator

[![CI and deploy](https://github.com/VictorKaraboychev/epidemic-simulator/actions/workflows/deploy.yml/badge.svg)](https://github.com/VictorKaraboychev/epidemic-simulator/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

**[Open it](https://victorkaraboychev.github.io/epidemic-simulator/)**

Watch an outbreak spread through a contact network of up to a million people. Pathogens from COVID-19 to Ebola are set
from published estimates, every value cited, and you can change any of them, add waning immunity, vaccination or
superspreading, compare the stochastic run with the deterministic reference curve, or run 100 outbreaks at once to see
how much chance alone changes the outcome. Every setting goes into a shareable link.

The science (networks, models, the event-driven run, the reference curve, R₀, pathogens) is the
[epidemic-engine](https://github.com/VictorKaraboychev/epidemic-engine) package; this repository is the interactive
app on top of it.

**Stack:** Vite, React 19, TypeScript, Tailwind CSS v4, [Untitled UI React](https://www.untitledui.com/react) on React
Aria, PixiJS (WebGL) for the network, `use-intl` for copy. The simulation runs in a Web Worker.

## Develop

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # type-check + production build into dist/
npm run lint         # Rules of React, including the React Compiler's checks
npm test             # unit tests (Vitest): the simulator's state, URL state, copy, formats
npm run test:e2e     # browser tests (Playwright)
npm run format       # Prettier
```

## Where things live

| What                                                                                   | Where                                                                                                   |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| The page                                                                               | `src/pages/simulator.tsx`, in `src/components/layout/app-layout.tsx`                                    |
| The simulator's view, one component per part                                           | `src/components/patterns/epidemic-simulator/`                                                           |
| State and actions                                                                      | `src/hooks/use-epidemic-simulation.ts`, over a pure reducer (`src/lib/epidemic/machine.ts`)             |
| Parameters as sliders, layouts, timing, setup                                          | `src/lib/epidemic/simulation-config.ts`                                                                 |
| Running the engine in a Web Worker                                                     | `src/lib/epidemic/engine.ts`, `engine.worker.ts`, `engine-client.ts`                                    |
| Running 100 outbreaks and summing them up                                              | `src/lib/epidemic/ensemble.ts`, `ensemble.worker.ts`, `ensemble-client.ts`, `src/hooks/use-ensemble.ts` |
| Choices on top of the engine (offered pathogens, citation numbering, seeds, dot sizes) | `src/lib/epidemic/catalog.ts`                                                                           |
| All copy (English)                                                                     | `src/i18n/messages/en.json`                                                                             |
| Base components and theme                                                              | `src/components/base/`, `src/styles/`                                                                   |

To update the engine, run `npm install epidemic-engine@latest`; its
[changelog](https://github.com/VictorKaraboychev/epidemic-engine/blob/main/CHANGELOG.md) lists what changed. A new
pathogen there needs its copy here, under `simulator.presets` in `en.json` (`copy.test.ts` checks every pathogen, group
and caveat has some).

## Shareable links

The simulator keeps its settings in the query string, so any setup can be shared, e.g.
`?disease=custom&beta=0.5&recoveryDays=3&deathDays=2.5&ifr=0.05&contacts=6&cases=3&superspreading=1&seed=12345&auto=0`.

| Key                                                  | What it sets                                                                                       |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `disease`                                            | A pathogen's id, or `custom`                                                                       |
| `population`                                         | `all` (everyone, at their own age's fatality where it's published) or a group, e.g. `elderly`      |
| `people`                                             | How many people (only the sizes offered)                                                           |
| `cases`, `infected`                                  | How many start infected; or who, picked by hand (`infected=12,40`)                                 |
| `seed`, `run`                                        | The people, contacts and luck; the Nth replay, each with its own luck                              |
| `superspreading=1`, `waning=1`, `vaccination=1`      | Turn on optional parts of the model                                                                |
| `auto=0`                                             | Turns off auto run                                                                                 |
| `beta`, `recoveryDays`, `ifr`, `contacts` and others | Custom's parameters: each one's `urlKey` in `PARAMETERS` (`src/lib/epidemic/simulation-config.ts`) |

A link reproduces the exact outbreak on screens of the same shape. Invalid values are ignored. The **Share** button
copies such a link for the current setup. The schema lives in `src/hooks/use-simulation-url.ts`; the generic hook is
`src/hooks/use-url-state.ts`.

## Conventions

- Files are kebab-case; React Aria imports are prefixed `Aria*` (Untitled UI convention).
- [React Compiler](https://react.dev/learn/react-compiler) memoizes components and hooks at build time, so don't add `useMemo`, `useCallback` or `memo` for speed. Keep them only where a value's identity matters (an effect dependency, or the simulator's network, whose replacement starts a fresh run). Code has to follow the Rules of React for the compiler to optimize it; `npm run lint` flags what it would skip.
- Components render; logic lives in hooks and plain utilities. Module-level constants are `UPPER_SNAKE_CASE`.

## Deploy

`.github/workflows/deploy.yml` checks every pull request (format, lint, unit and browser tests, build) and publishes
`main` to GitHub Pages under `/epidemic-simulator/` (the build reads the path from `BASE_PATH`).

## Authors

- Victor Karaboychev: design and implementation
- Ziyuan Zhang: epidemiological theory

## License

The code is [MIT](./LICENSE). The pathogens' values are published estimates, cited to their sources in the app; cite
those sources, not this app, if you use them.
