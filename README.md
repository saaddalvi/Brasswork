# Brasswork intake review

A tool for the staff of Brasswork Makerspace (fictional) who read applications to use the workshop.
Code checks each application against the area rules, a language model drafts a short note, and a
person decides.

## Setup

Requires Node 22.14 or later, other than 23.0 to 23.5: on older versions the database package that
holds decisions crashes Node. No other software is needed for offline mode or the review app: the
packages ship ready-built, and [.npmrc](.npmrc) stops npm running their install scripts, which would
otherwise ask for Python and build tools.

```sh
git clone https://github.com/saaddalvi/Brasswork.git
cd Brasswork
npm install
npm test
```

The repository's `output/` folder already holds a run with a model, so `npm start` shows the
[review app](#review-app) straight after setup. Running the pipeline into `output` replaces it.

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

## Evaluating the drafting step

One command drafts every line of `data/labelled_sample.jsonl` three times, with the pipeline's own
drafting step, and compares the drafts with the staff member's labels. The model comes from the same
three variables as the pipeline's:

```sh
npm run eval                                    # the model in the three variables
node --env-file=.env src/eval-cli.js            # the same, with the variables in .env
npm run eval -- --offline                       # the keyword lists, with no network calls
```

`--data` and `--output` name other folders; they default to `data` and `output`. Each model's results
are saved in `output/eval/`, and [output/eval.md](output/eval.md) is rewritten from all of them, so
models run one at a time appear together. Running a model again replaces its results. Delete a file
there to drop a model. Results made with other samples, areas or prompt are left out and named, but a
change to the drafting code is not detected: run every model again after one.

## Model used

The drafts committed in `output/` come from a model run on this computer, `qwen2.5:3b`.

| Item            | Value                                                                      |
| --------------- | -------------------------------------------------------------------------- |
| Model           | `qwen2.5:3b` from the Ollama library (id `357c53fb659c`), an instruct model |
| Parameters      | 3.1 billion                                                                |
| Quantisation    | Q4_K_M                                                                     |
| Runtime         | Ollama 0.40.19, through its OpenAI-compatible API                          |
| Hardware        | Apple M5 (10-core CPU, 8-core GPU), 16 GB memory; the model ran on the GPU |
| Settings        | temperature 0, JSON replies                                                |
| Time per draft  | median 6.94 s, slowest 13.51 s, on the labelled sample                     |
| Whole run       | all 205 current applications in about 20 minutes, with no fallbacks        |

To run it, with Ollama running:

```sh
ollama pull qwen2.5:3b
LLM_BASE_URL=http://localhost:11434/v1 LLM_MODEL=qwen2.5:3b LLM_API_KEY=ollama \
  npm run pipeline -- --input data --output output
```

Its tags are weak: it often adds software, electronics or woodworking, and misses 3D printing,
metalwork and repair. Read the original rather than trust a tag.

### Comparison

Copied from [output/eval.md](output/eval.md), which `npm run eval` wrote. The other local model is
`llama3.2:3b` (3.2B parameters, Q4_K_M, same runtime and hardware). The hosted models are
`openai/gpt-oss-120b` on Groq's free tier and `gemini-3.5-flash-lite` on Google's Gemini API.

| Model                   | Where  | Drafts scored | Fallbacks | Tag precision | Tag recall | Exact tag match | needs_review agreement | Median draft time |
| ----------------------- | ------ | ------------- | --------- | ------------- | ---------- | --------------- | ---------------------- | ----------------- |
| `qwen2.5:3b`            | local  | 90 of 90      | 0         | 0.61          | 0.71       | 0.43            | 0.97                   | 6.94 s            |
| `llama3.2:3b`           | local  | 84 of 90      | 6         | 0.40          | 0.82       | 0.14            | 0.93                   | 6.75 s            |
| `openai/gpt-oss-120b`   | Groq   | 88 of 90      | 2         | 0.81          | 0.98       | 0.75            | 1.00                   | 2.37 s            |
| `gemini-3.5-flash-lite` | Gemini | 88 of 90      | 2         | 0.72          | 0.98       | 0.43            | 1.00                   | 4.06 s            |
| offline keyword lists   | local  | 90 of 90      | 0         | 0.91          | 0.98       | 0.83            | 1.00                   | 0.00 s            |

- **Local choice.** `qwen2.5:3b` was picked over `llama3.2:3b` for higher precision, far more exact
  matches and no fallbacks, at a similar speed. It misses more tags: `llama3.2:3b` has the higher
  recall, but gets it by adding many wrong ones. `llama3.2:3b` timed out on the same two samples in
  every run.
- **Hosted.** Both hosted models find more of the tags than the local ones and are faster, but
  applicant text leaves the computer. `openai/gpt-oss-120b` has the higher precision and exact match;
  `gemini-3.5-flash-lite` often adds electronics or software and matches exactly no more often than
  `qwen2.5:3b`. Each had two fallbacks: Groq refused for its rate limit (HTTP 429), Gemini was
  unavailable (HTTP 503). Waiting between attempts is not counted in draft time.
- **Rate limits.** The Gemini run was limited to 15 requests a minute, so it was made by a script
  outside the repository that called the same evaluation and paused between drafts. `npm run eval`
  does not pace requests.
- **Offline lists.** Their high score should not be expected on other data. The sample is small, many
  of its sentences also appear in `applications.jsonl`, and the lists were written with an AI that
  had read that file.

## Review app

[Screen recording of the review app in use](video/Brasswork-video-3min.mp4) (3 minutes, with sound).

After a pipeline run, offline or with a model:

```sh
npm start
```

This builds the web app and serves it with its API from one process at
<http://127.0.0.1:3000>. It listens to this computer only, because the output holds applicants'
personal details. Ctrl+C stops it.

It reads the `output` folder and keeps decisions in the `state` folder, both relative to where it
runs. To use other folders, or another port:

```sh
npm start -- --output other-folder --state state/other --port 3001
```

The list shows every current application and filters by text (name, id, email, phone however
spaced, experience, project idea, availability notes, and the draft's summary and tags), requested
area, decision state (including undecided), *needs review*, and any fail or unclear rule result.
Opening one shows the application as typed, its rule results, its draft, marked **DRAFT**, and its
decisions. Applicant text is shown as plain text.

If the folder lacks a file the app needs (`current_applications.jsonl`, `drafts.jsonl`,
`rule_checks.csv` or `superseded.csv`), or a draft or rule result is missing from one, the page says
which and what to run. The files are read afresh on each request, so after a rerun reload the page;
there is no need to restart. The app changes no file of the input or the output.

### Recording decisions

At the foot of an application, choose *book an induction*, *ask for more information* or *decline*,
give your name, and press **Record decision**. Declining needs a reason. A name, reason or note must
hold a letter or a digit to count. Booking when a check has
failed shows the failed checks, and needs a tick that they were read and a note. The API refuses a
decision that lacks any of these.

Every decision is added to a history in `state/decisions.db` (SQLite, not committed); nothing in the
app changes or removes one. The latest entry is the application's decision. The pipeline never
touches this folder, so rerunning it keeps the history. If an applicant applies again, their earlier
applications' decisions show on the current one, which stays undecided until a person decides.

**Export all decisions**, at the top of every page, downloads `decisions.csv` with the whole history:
`application_id`, `decided_at` (UTC), `reviewer`, `decision` (`book_induction`,
`ask_for_information` or `decline`), `reason`, `note` and `is_latest` (`true` on the latest entry of
each application id). Wherever a spreadsheet could read a formula, at the start of a field or after a
semicolon, tab or line break within one, an apostrophe is written before it.

History is kept by application id. Use a different `--state` folder for unrelated data, so that an id
used in both does not show one person's history on another. Keep it inside `state/`, such as
`state/other`: other folders are not ignored by Git.

## More

- [DESIGN.md](DESIGN.md): how it works and its limits
- [GLOSSARY.md](GLOSSARY.md): the terms used in the code and documents
- [docs/adr/](docs/adr/): decisions
- [AI_LOG.md](AI_LOG.md): use of AI tools
- [CHANGELOG.md](CHANGELOG.md)
