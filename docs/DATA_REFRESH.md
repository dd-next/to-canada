# Refresh and validate data

The app already includes a [snapshot](../public/data/). Use these commands
when maintaining data. For the web app alone, follow the [quick start](../README.md#run-locally).

## Setup

Run from the repository root with Node.js dependencies installed and a Python
3.12 virtual environment active. Use Linux for publishing snapshots locally.
The [build](../pipeline/build_app_data.py) and [refresh](../pipeline/refresh.py)
scripts use file locks and Linux `renameat2` to swap directories atomically.

```sh
python3 -m pip install -r pipeline/requirements.txt
npm run data:check
```

The default check validates committed files offline. To compare sample values
against the original downloads, run `python3 -I pipeline/check_app_data.py --sources`.
This stricter check fails if the required files are missing from `data/raw/`,
which Git ignores.

## City statistics

| Goal | Command |
| --- | --- |
| Rebuild the app snapshot from [processed files](../data/processed/) | `npm run data:build` |
| Refresh the default domains using cached downloads when available | `npm run data:refresh` |
| Force fresh downloads and include the three weekly city checks | `NORTHWARD_REFRESH=1 npm run data:refresh -- --weekly-cities` |
| Refresh population estimates only | `NORTHWARD_REFRESH=1 npm run data:refresh -- --domains geo` |
| Include census, boundaries and climate in a geography refresh | `NORTHWARD_REFRESH=1 npm run data:refresh -- --domains geo --full-geo` |
| Check publishers for newer releases | `npm run data:freshness` |

Each refresh stages the selected domains, checks publishers online, then builds
and validates a complete snapshot before replacing the previous one. Use
`--domains` to select from the defaults of `geo`, `housing`, `work`, `immigration`,
`regulation` and `study`. Within `geo`, only population updates by default.
The weekly job also checks Victoria, Winnipeg and Halifax independently and
runs [supplementary checks](../pipeline/refresh_supplements.py) after the main refresh.

Routine [Study refreshes](../pipeline/study/README.md) reuse saved Census data.
Use `npm run study:refresh:census` to rebuild the large extracts and
`npm run study:check -- --sources` to verify against downloaded files.
[Licensing rules](PROFESSIONAL_LICENSING.md#implementation-and-review) require
human review before updating their dates.

The [download cache](../pipeline/common/fetch.py) records checksums and locks
each URL. A forced refresh reuses a download within the same run. Derived CSVs
depend on the source bytes and transformation version. If Job Bank or CMHC
discovery fails, check the official catalogue before changing any download URL.

## Schedules and independent feeds

All times are UTC. Each scheduled workflow also supports manual dispatch.

| Dataset | Schedule | Local refresh | Validation |
| --- | --- | --- | --- |
| [City statistics](../.github/workflows/refresh-data.yml) | Monday 10:23 | `npm run data:refresh -- --weekly-cities` | `npm run data:check` |
| [Study](STUDY.md) | With city statistics | `npm run study:refresh` | `npm run study:check` |
| [Immigration updates](../.github/workflows/refresh-ircc-updates.yml) | 00:17, 06:17, 12:17, 18:17 | `npm run updates:refresh` | `npm run updates:check` |
| [Jobs](../.github/workflows/refresh-jobs.yml) | 00:49, 06:49, 12:49, 18:49 | `npm run jobs:refresh` | `npm run jobs:check` |
| [Services](../.github/workflows/refresh-services.yml) | Daily 07:43 | `npm run services:refresh` | `npm run services:check` |
| [LMIA history](../.github/workflows/refresh-lmia.yml) | Wednesday 08:47 | `npm run lmia:refresh` | `npm run lmia:check` |
| [All neighbourhoods](NEIGHBOURHOODS.md#maintenance) | Manual | `npm run neighbourhoods:refresh` | `npm run neighbourhoods:check` |

The [citation monitor](../.github/workflows/manual-source-watch.yml) checks
manual sources and program links on Tuesdays and Fridays at 08:43. See the
[monitor setup](../pipeline/source_watch/README.md) for its separate requirements.

Statistical builds preserve [immigration updates](../pipeline/updates/README.md),
[Jobs](../pipeline/jobs/README.md), [Services](SERVICES.md) and [LMIA history](LMIA.md),
including their separate check and content dates. The workflows share the `northward-data-publication`
concurrency group and pass the exact committed revision to [Pages](../.github/workflows/deploy-pages.yml).

After validating a manual LMIA refresh, run `npm run lmia:docs:update`, then
`npm run lmia:docs:check`. Review both generated summaries with the
[metadata](../public/data/lmia/metadata.json) before committing. The workflow
performs these steps automatically.

## Freshness and recovery

The [publisher report](../public/data/freshness-checks.json) and its
[processed copy](../data/processed/freshness.json) record check results separately
from observation periods, release dates and retrieval times.

- `current` and `newer_available` describe a successful comparison.
- `static` marks a fixed reference. `manual_update_required` needs a source review.
- `unknown` or `failed` means verification was unsuccessful. The command exits with code 2.
  `npm run data:freshness -- --strict` also exits with code 1 for newer releases
  when no check failed.

If a statistical refresh fails, inspect the [refresh report](../public/data/refresh-status.json),
publisher checks and the workflow log. A failed domain, build or validation leaves
the previous core statistics in place. A publisher check or one of the three
weekly city checks can fail while other validated updates publish. Each failed
city retains its previous files. See [source refresh and recovery](SOURCE_REFRESH.md)
for the validation rules and examples.

Fix the source access, parser or edition mapping, run the relevant checks above
and retry the workflow. Preserve the previous snapshot and its retrieval dates.
