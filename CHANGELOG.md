# Changelog

## 1.0.0 - 2026-12-07

The final version: model drafting, the evaluation and the review app.

### Added

- Recording decisions in the review app: book an induction, ask for more information or decline,
  with a reviewer name, a reason to decline, and a note to book over a failed check, all required by
  the API. History is append-only, kept in `state/` (`--state` names another folder), and shows a
  superseded application's entries on the current one without carrying a decision forward.
- A decision state filter on the list, including undecided.
- Export of the whole history to `decisions.csv`, guarded against spreadsheet formulas.
- Review web app, started with `npm start`: a list of current applications filtered by text,
  requested area, *needs review* and failed or unclear checks, and a view of each application with
  its rule results and its draft, marked DRAFT. It reads `output/` or the folder named by
  `--output`, says what to run if files are missing, and is served to this computer only.
- Model drafting through any OpenAI-compatible chat completions API, set by `LLM_BASE_URL`,
  `LLM_MODEL` and `LLM_API_KEY`. Email addresses and phone numbers are masked before sending.
- Checks on every model reply: unknown tags, unfound quotes and closed or unknown areas are dropped,
  and code's review flags always stand.
- A 60 second timeout, two retries, waiting when rate-limited, and the offline draft as a fallback
  marked for review.
- `output/` from a run with a local model, `qwen2.5:3b`.
- A screen recording of the review app in use, in `video/`.
- `npm run eval`, which measures the drafting step on the labelled sample and writes
  `output/eval.md` from the saved results of every model run, with fallbacks counted apart.
- Results for two local models and two hosted models, and for the offline drafter. `qwen2.5:3b`
  stays the local model.

### Changed

- Restyled the review app: a header bar, each section on its own panel, area and result labels,
  hazard stripes on the draft and large decision choices, in light and dark.
- Without `--offline`, the command now drafts with the model instead of stopping.
- Needs Node 22.14 or later (not 23.0 to 23.5) and `npm install`, for the review app's packages.
  On older versions the SQLite package that holds decisions crashes Node.
- `npm install` no longer needs Python or build tools: `.npmrc` stops npm running packages' install
  scripts, since the packages ship ready-built.
- The review app also needs `superseded.csv` in the output folder.
- Application ids that differ only in an unpaired surrogate now count as the same reused id, since
  the CSV files cannot tell them apart.
- `DESIGN.md` shortened to two pages, and `README.md` completed for the release.
- `output/` from a new run with `qwen2.5:3b` on a clean clone.

## 0.1.0 - 2026-12-04

The pipeline works end to end in offline mode.

### Added

- Supplied data files, glossary and first decision record.
- `README.md`, `DESIGN.md` and `AI_LOG.md`, covering what is built so far.
- Node package setup with `npm test`.
- `.env.example` listing the model settings.
- Pipeline step that reads `applications.jsonl`, writes unusable lines to `rejected.csv` with the
  reason, and writes each applicant's earlier applications to `superseded.csv`.
- Rule checks (`area_open`, `age`, `induction`, `availability`) for every area each current
  application requests, judged on `as_of` and written to `rule_checks.csv`.
- `npm run pipeline -- --input <folder> --output <folder> --offline` command.
- Offline drafter writing `drafts.jsonl`: tags from keyword lists with simple negation, quoted
  evidence, suggested areas, questions for staff and a template summary.
- Code checks that mark a draft as needing review.
- `current_applications.jsonl` for the review app.
