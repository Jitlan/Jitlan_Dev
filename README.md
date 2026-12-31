# Jitlan_Dev

Personal portfolio site for Jordan Liebling — [jordanliebling.dev](https://jordanliebling.dev).

Static site (plain HTML/CSS/JS, no build step). Everything served lives in `dist/`.

## How it works

A checkered flag, Paint-to-Sample colours (Signal Green by default), coffee, and a
walk in the snow after hours. Pressing the rev counter starts a race. No libraries.

```
dist/
  index.html      all content
  css/main.css    colours (:root), type and layout
  assets/night/ landscape layers, one seamless tile each
  js/main.js      numbered sections:
                    1 paint chips and dark mode (both remembered in localStorage)
                    2 checkered flag, drawn on a 2D canvas
                    3 rev counter
                    4 skill gauges, built from the lists in index.html
                    5 ticker loop (items are in index.html)
                    6 pausing the night walk (the walk itself is CSS)
                    7 drive-by headings: a little 911 uncovers each one
                    8 light bars on the project panels
  js/race/        the racing game, loaded only when someone opens it:
                    main.js     the dialog, input, cameras and game loop
                    track.js    the figure eight (POINTS is the layout)
                    sim.js      driving, rivals, laps; no drawing, so it runs headless
                    render.js   WebGL2: the pixel view and the 3D view
                    models.js   the 911, trees and circuit, built in code
                    textures.js textures and skies, drawn in code
                    hud.js      pixel cockpit and status bar; 3D view's dial and map
                    sound.js    engine and tyres (off until asked for)
```

- **Race:** opens from the rev counter, or from the crossed flags on phones. First person is
  low-resolution with flat sprites; third person is full 3D. The player's car takes the chosen
  paint, and dark mode moves the 3D race to dusk.
- **Skills:** edit the `.stack__group` lists in `index.html`; the gauges add a tick per item.
- **Projects:** `--panel` is the paint, `--fit` is the name's size as a % of the content width (tune it so the
  name fills the width).
- **Site history:** add a line to `.laps` in the footer with each new version.
- With `prefers-reduced-motion`, nothing animates and the ticker becomes a scrollable list.

- **Inner pages:** `about/`, `notes/`, `projects/` and `404.html` are plain HTML sharing `css/pages.css`.
  To add a note, copy an existing one, then update its `<head>` (title, description, canonical, `og:` tags,
  structured data), the list in `notes/index.html` and `sitemap.xml`.

[`resume-garage/`](resume-garage/) is a separate, local-only app. The deploy publishes `dist/` and nothing else.

## Local development

```sh
npm install
node server.js   # serves dist/ at http://localhost:8081
```

## Deployment

Pushing to `master` deploys automatically via GitHub Actions
(`.github/workflows/deploy.yml`), which publishes `dist/` to GitHub Pages.
There is no manual deploy step.

## Tests

Playwright demo/regression specs live in `e2e/demos/`.

```sh
npm i -D @playwright/test && npx playwright install chromium   # one-time setup
npx playwright test                                            # requires server on :8081
```
