# Development and deployment

Start with the [local setup](../README.md#run-locally). CI uses Node.js 22.
The [locked Vite version](../package-lock.json) supports Node.js 20.19+ on
the 20.x line or 22.12 and later.

## Where to make changes

| Area | Files |
| --- | --- |
| React interface | [Routes](../src/App.tsx), [pages](../src/pages/), [components](../src/components/), [charts](../src/charts/) |
| Calculations | [Budget, pay and CRS models](../src/model/), [comparison rules](../src/lib/comparability.ts) |
| Job searches | The [jobs pipeline](../pipeline/jobs/README.md) collects listings from selected boards. [Job Bank searches](../src/adapters/jobs.ts) open on Job Bank. |
| Data | [Python pipelines](../pipeline/) produce [processed files](../data/processed/). The app uses [public/data/](../public/data/) and [supplementary data and loaders](../src/data/). See the [data contract](DATA_CONTRACT.md) and [TypeScript types](../src/types/contract.ts). |

Set `VITE_PRODUCT_NAME` to change the display name in [product configuration](../src/config.ts).
For UI work with [synthetic fixtures](../dev/fixtures/README.md), run
`VITE_DATA_BASE=/__fixtures/ npm run dev`. Fixtures are available only in development.

## Checks

Run commands from the repository root after `npm ci --ignore-scripts`.

| Command | Checks |
| --- | --- |
| `npm run typecheck` | TypeScript |
| `npm run check:model` | Budget, pay, scenarios, [CRS](CRS_CALCULATOR.md), draw history and map layers. Use `npm run check:crs` for CRS alone. |
| `npm run check:planner` | First-year cash flow, careers, family, immigration and saved plans |
| `npm run check:regulation` | Professional licensing badges |
| `npm run check:directories` | Services and LMIA data as consumed by the interface |
| `npm run lmia:docs:check` | Generated coverage summaries in the README and [LMIA documentation](LMIA.md) |
| `npm run data:check` | Committed snapshot, including neighbourhoods and independent directories. Requires the [Python setup](DATA_REFRESH.md#setup). |

The [validation workflow](../.github/workflows/validate.yml) lists the complete
pull request checks, including Python tests, the production build and a
browser check of the planning tools on mobile and desktop.
They run without downloading source datasets. Manual runs can also check live
LMIA releases in an isolated checkout.

## Static hosting

`npm run build` type-checks the app, builds it with Vite, packages
[job descriptions](../scripts/package-job-descriptions.mjs) and generates
[route entry pages](../scripts/spa-fallback.mjs) plus a `404.html` fallback.
Serve the contents of `dist/`. For a subpath, include both slashes when building,
for example `BASE_PATH=/to-canada/ npm run build`.

For GitHub Pages, select **Settings → Pages → Source → GitHub Actions** and
allow the `github-pages` environment to deploy from `main`. The [Pages workflow](../.github/workflows/deploy-pages.yml)
reads the base path from Pages and runs on pushes to `main`. To redeploy manually,
use **Actions → Deploy to GitHub Pages → Run workflow**. After deployment,
the [publication check](../scripts/check-publication.py) verifies the revision,
navigation and budget privacy in Chromium.
