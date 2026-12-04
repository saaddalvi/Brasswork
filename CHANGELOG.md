# Changelog

## Unreleased

### Added

- Supplied data files, glossary and first decision record.
- Node package setup with `npm test`.
- `.env.example` listing the model settings.
- Pipeline step that reads `applications.jsonl`, writes unusable lines to `rejected.csv` with the
  reason, and writes each applicant's earlier applications to `superseded.csv`. It is not yet
  exposed as a command.
