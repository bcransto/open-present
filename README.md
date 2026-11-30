# OpenPresent

A browser-based lesson presenter for a teacher's Mac and classroom panel. It opens a PDF as page
backgrounds, adds text boxes, shapes and show/hide buttons on top, lets the teacher draw ink over
the page, and saves everything in one `.op` lesson file.

It is a static web app for Chrome on macOS. There is no backend.

## Develop

Needs Node 24 (`nvm use` picks it up from `.nvmrc`).

```bash
npm install
npm run dev
```

| Command               | What it does                                             |
| --------------------- | -------------------------------------------------------- |
| `npm run dev`         | Start the dev server                                     |
| `npm run build`       | Build the static site into `dist/`                       |
| `npm run preview`     | Serve the built site locally                             |
| `npm run check`       | Type-check the app, the tests and the config files       |
| `npm test`            | Unit tests (Vitest)                                      |
| `npm run test:render` | Render tests against the built site (Playwright, Chrome) |
| `npm run test:all`    | All of the above                                         |

The first time you run the render tests, install Playwright's browser:

```bash
npx playwright install chromium
```

## Deploy

Every push to `main` runs the checks and tests, then publishes `dist/` to GitHub Pages.
