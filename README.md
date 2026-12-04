# Brasswork intake review

A tool for the staff of Brasswork Makerspace (fictional) who read applications to use the workshop.
Code checks each application against the area rules, a language model drafts a short note, and a
person decides.

## Status

Work in progress.

| Part                                        | State     |
| ------------------------------------------- | --------- |
| Reading and validating applications         | Built     |
| Finding superseded applications             | Built     |
| Rule checks                                 | Built     |
| Pipeline command with offline drafts        | Built     |
| Model drafts                                | Not built |
| Evaluation script                           | Not built |
| Review web app                              | Not built |

## Setup

Requires Node 22 or later. There are no dependencies to install yet.

```sh
git clone https://github.com/saaddalvi/Brasswork.git
cd Brasswork
npm test
```

## Running the pipeline

```sh
npm run pipeline -- --input data --output output --offline
```

| File in the output folder    | Contents                                                      |
| ---------------------------- | ------------------------------------------------------------- |
| `rejected.csv`               | Lines that cannot be used, with the reason                    |
| `superseded.csv`             | Earlier applications replaced by a later one                  |
| `rule_checks.csv`            | Rule checks for each current application                      |
| `drafts.jsonl`               | One draft per current application                             |
| `current_applications.jsonl` | The current applications' input lines, for the review app     |

With `--offline` the drafts come from keyword lists and a template, with no network calls and no key.
Without it the command needs the model settings below, and for now stops, because model drafting is
not built yet. The input files are never changed.

## Model settings

Model drafting is not built yet. It will read `LLM_BASE_URL`, `LLM_MODEL` and `LLM_API_KEY` from the
environment, for any OpenAI-compatible chat completions API. `.env.example` lists the names. Never
commit a key.

## Model used

None yet.

## Review app

Not built yet.

## More

- [DESIGN.md](DESIGN.md): how it works and its limits
- [GLOSSARY.md](GLOSSARY.md): the terms used in the code and documents
- [docs/adr/](docs/adr/): decisions
- [AI_LOG.md](AI_LOG.md): use of AI tools
- [CHANGELOG.md](CHANGELOG.md)
