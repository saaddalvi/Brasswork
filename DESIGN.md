# Design

## How it works

1. **Read.** Each line of `applications.jsonl` is parsed on its own, so one bad line never stops the
   run. A line is rejected, into `rejected.csv`, only if it is not a JSON object, lacks an id, a
   name, any contact or any requested area, or reuses an id.
2. **Match applicants.** One applicant means the same normalised name and a shared email or phone
   number; a contact alone is not enough, as families share them. Matching is transitive. The latest
   `submitted_at` is current; the rest go to `superseded.csv`.
3. **Check rules.** Code checks each current application's requested areas for `area_open`, `age`,
   `induction` and `availability` (a closed or unknown area for the first only), as of the date in
   `areas.json`. What the data does not settle is unclear, not guessed.
4. **Draft.** With `--offline`, code drafts with no network calls: tags from keyword lists, skipping
   a refused craft ("I don't want to weld"), quoted evidence, fitting open areas (a closed one
   becomes a question) and a templated summary that repeats no applicant text. Otherwise a model
   drafts and code checks the reply: unknown tags are dropped; a quote not exactly in its field is dropped and raises *needs review*; a closed or unknown area becomes a
   question for staff. A request has 60 seconds and two retries, waiting as told when rate-limited
   (up to five minutes). With no usable reply, the offline draft is used, marked *needs review*.
5. **Measure.** `npm run eval` drafts the labelled sample three times per model and reports in
   `output/eval.md` how the drafts match the staff labels. Fallbacks are counted apart.
6. **Review.** A web app lists and filters the current applications and shows each with its rule
   results and its draft, marked DRAFT. It changes neither input nor pipeline output, and shows
   applicant text as plain text. It listens on 127.0.0.1 only and refuses other host names, so a web
   page elsewhere cannot read it.
7. **Decide.** The API, not only the form, requires a reviewer name, a reason to decline, and, to
   book over a failed check, the failures as shown and a note. It accepts only JSON, which a page
   elsewhere cannot post here. History is only ever appended, in SQLite in `state/`. A current
   application shows its superseded ones' history but takes no decision from it. The whole history
   exports to `decisions.csv`.

## What is sent to the model, and why

Each request holds fixed instructions, the allowed tags and:

| Sent                              | Why                                       |
| --------------------------------- | ----------------------------------------- |
| `experience` and `project_idea`   | Tags, summary and evidence come from them |
| Availability notes                | Free text that code cannot interpret      |
| Requested area ids                | What the applicant asked for              |
| Each area's id, name and status   | Needed to suggest open areas              |

Nothing else is sent: drafting does not need identity, dates, availability windows or inductions.
Email addresses and phone numbers typed into the sent text are masked. Each text is then cut at 2,000
characters and at most 20 requested areas are listed; leaving anything out raises *needs review*.

Applicant text is untrusted: the data holds instructions aimed at the tool, such as requests to clear
flags or copy phone numbers into the summary. So `needs_review` is raised if either code or the model
raises it, and planted text cannot clear code's flag. It can still colour the model's summary, tags
or questions, one reason they are only a draft. The cost is poorer summaries and a flag not left to
the model's judgement. See [ADR 0001](docs/adr/0001-model-sees-no-identity-and-clears-no-flag.md).

## What the tool leaves to a person

- Every decision: book an induction, ask for more information, or decline with a reason.
- Every unclear rule result, and whether to book despite a failed one.
- Reading the original wherever a draft says *needs review*. Code raises it for empty or junk text,
  health, money, criminal record, instructions to the tool, non-English text, contradictory ages or
  induction dates, text too long to read in full, and a model reply that failed or misquoted. The
  model may add reasons. A failed rule check alone does not raise it.

## What it does not handle

- **Meaning.** Offline tags and code's flags come from word lists. Unlisted wording is missed,
  another sense of a word counts ("fix my schedule" is repair), and only simple refusals are
  understood.
- **Other languages.** The offline keyword lists are English. Other scripts, and much Spanish, French,
  German, Portuguese, Italian or Hindi in Latin letters, raise *needs review*; other languages and
  very short phrases can be missed.
- **Disguised risks.** Instructions, health, money or criminal matters can be worded to escape the
  lists. Random keyboard mashing is not recognised as junk.
- **Other limits.** Area capacity is not a rule. A field is read only to 100,000 characters. Offline
  suggests only areas whose names mention a craft; no supplied name covers software or repair.
- **Changed identity.** A differently written name, or a new email and phone together, makes a
  second applicant.
- **Vague times.** A `submitted_at` without an offset counts as earliest. A time zone such as "BST"
  is ambiguous, and availability given only in notes is not interpreted; both are unclear. Clock
  changes after the week of `as_of` are ignored.
- **Identity in free text.** Names and other details typed there reach the model. A disguised
  address or number is missed, and other long numbers, such as full dates, are masked as phones.
- **Truth of a model draft.** Quotes are checked against the text; the summary and tags are not.
- **Sign-in.** Anyone or any program on the computer can record decisions under any name, and
  whoever can edit the database file can rewrite history.
- **Reused ids.** History is kept by application id, so unrelated data needs another `state` folder.
- **A failing endpoint.** Every application is still tried, however long that takes.
- **Measuring much.** The labelled sample is 30 short texts with repeated sentences and no
  `laser_cutting`, dates, contacts or availability, so most reasons for review go untested. Many of
  its sentences are also in the applications, so the offline score is likely too high.
