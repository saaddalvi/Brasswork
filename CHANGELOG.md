# Changelog

## Unreleased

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
