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
| Model drafts                                | Built     |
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

Offline, with no network calls and no settings:

```sh
npm run pipeline -- --input data --output output --offline
```

With a model, after setting the three variables in [Model settings](#model-settings):

```sh
npm run pipeline -- --input data --output output
```

| File in the output folder    | Contents                                                      |
| ---------------------------- | ------------------------------------------------------------- |
| `rejected.csv`               | Lines that cannot be used, with the reason                    |
| `superseded.csv`             | Earlier applications replaced by a later one                  |
| `rule_checks.csv`            | Rule checks for each current application                      |
| `drafts.jsonl`               | One draft per current application                             |
| `current_applications.jsonl` | The current applications' input lines, for the review app     |

With `--offline` the drafts come from keyword lists and a template. Without it a model writes them,
one application at a time, and the run reports its progress. The input files are never changed.

## Model settings

Model drafting reads three environment variables, for any OpenAI-compatible chat completions API.
Without `--offline`, the run stops and names any that is missing. `.env.example` lists them. Never
commit a key.

| Variable       | Meaning                                                    |
| -------------- | ---------------------------------------------------------- |
| `LLM_BASE_URL` | The API's base, such as `http://localhost:11434/v1`        |
| `LLM_MODEL`    | The model's name there                                     |
| `LLM_API_KEY`  | The key; for a local runtime that needs none, any text     |

Set them in the shell, or put them in `.env` (not committed) and let Node load it:

```sh
node --env-file=.env src/cli.js --input data --output output
```

Each request has 60 seconds and is retried twice. A rate-limited request waits as long as the
endpoint asks, up to five minutes. An application the model gives no usable draft for gets the
offline draft instead, with `drafted_by` `offline-fallback` and `needs_review` true; the run says why
and carries on. Requests ask for temperature 0 and a JSON reply; an endpoint that refuses a request
with those settings is sent it again without them. An endpoint that never answers costs up to three minutes per application, so check
the first lines of output.

## Model used

The drafts committed in `output/` come from a local model. The choice is provisional until the
evaluation script compares it with another local model and a hosted one.

| Item       | Value                                      |
| ---------- | ------------------------------------------ |
| Model      | `qwen2.5:3b`, 3.1B parameters, Q4_K_M      |
| Runtime    | Ollama 0.40.19                             |
| Hardware   | Apple M5, 16 GB memory                     |
| Settings   | temperature 0, JSON replies                |

To run it:

```sh
ollama pull qwen2.5:3b
LLM_BASE_URL=http://localhost:11434/v1 LLM_MODEL=qwen2.5:3b LLM_API_KEY=ollama \
  npm run pipeline -- --input data --output output
```

Its tags are weak in places; for example, 3D printing applications are often tagged as another craft.

## Review app

Not built yet.

## More

- [DESIGN.md](DESIGN.md): how it works and its limits
- [GLOSSARY.md](GLOSSARY.md): the terms used in the code and documents
- [docs/adr/](docs/adr/): decisions
- [AI_LOG.md](AI_LOG.md): use of AI tools
- [CHANGELOG.md](CHANGELOG.md)
