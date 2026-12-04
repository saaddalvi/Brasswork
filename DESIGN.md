# Design

## How it works

1. **Read.** Each line of `applications.jsonl` is parsed on its own, so one bad line never stops the
   run. A line is rejected only if it is not a JSON object, lacks an id, a name, any contact or any
   requested area, or reuses an earlier application id. The reason goes in `rejected.csv`.
2. **Match applicants.** Two applications are from the same applicant when the normalised names match
   and they share an email or a phone number. A shared contact alone is not enough, because family
   members share them. Matching is transitive. The latest `submitted_at` is current; the others go to
   `superseded.csv`.
3. **Check rules.** Code, not the model, checks every requested area of every current application for
   `area_open`, `age`, `induction` and `availability`, judged on the `as_of` date in `areas.json`.
   Each result is pass, fail or unclear. Where the data does not settle a question, the result is
   unclear rather than a guess.
4. **Draft.** Every current application gets a draft in `drafts.jsonl`. With `--offline`, code writes
   it with no network calls. Tags come from general keyword lists for each craft, skipping a mention
   the applicant refuses ("I don't want to weld"), and each tag quotes the sentence it came from. Open
   areas whose names fit a tag are suggested; a closed one that fits becomes a question for staff. The
   summary is a template that repeats no applicant text. Otherwise a model writes the draft, one
   application at a time, and code checks what comes back: unknown tags are dropped; an evidence quote
   that is not an exact substring of the field it names is dropped and raises *needs review*; a
   suggested area that is closed or unknown becomes a question for staff. A request has 60 seconds and
   two retries, waiting as told when rate-limited (but not beyond five minutes). If no usable reply
   comes, the offline draft is used, marked *needs review*, and the run carries on.
5. **Measure.** `npm run eval` puts each line of the labelled sample through the same drafting step,
   three times per model, and writes `output/eval.md` from the saved results of every model run:
   tag precision and recall, exact matches, `needs_review` against the staff flag, wrong cases,
   changes between runs and draft time. A fallback is counted and listed, never scored as the model's.
6. **Review.** A web app on the staff member's computer lists the current applications, filtered by
   text, requested area, decision state, *needs review* and failed or unclear checks, and shows one
   with its rule results and its draft, marked DRAFT. It reads the pipeline's output and changes none
   of it. Applicant text is shown as plain text. It listens on 127.0.0.1 only and refuses requests
   made under another host name, so a web page elsewhere cannot read it.
7. **Decide.** The API, not just the form, requires a reviewer name, a reason to decline and, to
   book over a failed check, the failures sent back as shown and a note. It accepts only JSON, which
   a page elsewhere cannot post here. History is appended to SQLite in `state/`, apart from the
   output. A current application shows its superseded ones' history but takes no decision from it.

## What is sent to the model, and why

| Sent                                    | Why                                               |
| --------------------------------------- | ------------------------------------------------- |
| `experience` and `project_idea`         | Tags, summary and evidence come from them         |
| Availability notes                      | Free text that code cannot interpret              |
| Requested area ids and the area list    | Needed to suggest areas                           |

Email addresses and phone numbers inside any of that text are masked, and each free-text field is
then cut at 2,000 characters, and at most 20 requested areas are listed; a draft of anything left out
is marked *needs review*. The application id,
names, contact fields, date of birth, guardian details, time zone, availability windows and
inductions are not sent. Of the area list only ids, names and whether each is open are sent.

Applicant text is untrusted: the data contains instructions aimed at the tool, such as requests to
clear flags or to copy phone numbers into the summary. For this reason `needs_review` is raised if
either the code or the model raises it, so planted text cannot clear a flag set by code. A planted
instruction can still colour the model's summary, tags or questions, which is one reason they are only
a draft. The cost is
poorer summaries and a flag that is not left to the model's judgement. See
[ADR 0001](docs/adr/0001-model-sees-no-identity-and-clears-no-flag.md).

## What the tool leaves to a person

- Every decision: book an induction, ask for more information, or decline with a reason.
- Every unclear rule result.
- Whether to book despite a failed check. It is allowed, after showing it and requiring a note.
- Reading the original wherever a draft says *needs review*: empty or junk text, health, money,
  criminal record, instructions to the tool, non-English text or contradictory data (a stated age that
  does not match the date of birth, or an induction dated in the future or before birth). Code finds
  these with word lists and simple tests on the text and dates, and the model may add to them. A
  failed rule check alone does not raise it.

## What it does not handle

- Meaning. Offline tags and flags come from word lists: unlisted wording is missed, a word used in
  another sense is counted, and only simple refusals are understood ("software is my day job, so here
  I only want to weld" is still tagged software). "Fix my work schedule" counts as repair, "print
  posters" as 3D printing, and "make a table" gets no woodworking tag.
- Offline tagging of text that is not in English. Text in other scripts, and much Spanish, French,
  German, Portuguese, Italian or Hindi typed in Latin letters, is marked *needs review*. This rests on
  a short list of common words, so some sentences in those languages, other languages and very short
  phrases are missed.
- Instructions to the tool, or health, money and criminal matters, put in wording the lists do not
  cover. Random keyboard mashing is not recognised as junk either.
- More than the first 100,000 characters of a free-text field. Such a text is marked *needs review*.
- Offline suggestions for areas whose names mention no craft keyword, and for software or repair,
  which no supplied area is named after.
- Area capacity. It is not treated as a rule.
- The same person writing their name differently, or changing both email and phone. These stay two
  applicants.
- A `submitted_at` without a time offset names no instant, so it counts as earlier than any that has
  one.
- Time zones given as abbreviations such as "BST". They are ambiguous, so availability is unclear.
- Clock changes after the week of `as_of`: availability is converted using that week's offsets.
- Availability described only in notes. It is left unclear.
- Names or other identifying details typed inside free text still reach the model; only email
  addresses and phone numbers are masked. An address spelled out ("name at example dot com") or a
  number written in words, or broken up by other characters or long gaps, is missed. Other long
  numbers, such as a full date or "2015 - 2019", are masked as if they were phone numbers.
- Sign-in. Anyone or any program on the computer can open the review app while it runs and record
  decisions under any name. Whoever can edit the database file can rewrite history.
- The same application id in unrelated data. History is kept by id, so use another `state` folder.
- Whether a model's summary is true. Quotes are checked against the text; the summary and tags are not.
- An endpoint that is down or very slow is not given up on: every application is still tried.
- Measuring much. The labelled sample is 30 short texts that repeat sentences, none labelled
  `laser_cutting`, with no dates, contacts or availability, so most reasons for review are untested
  by it. Many of its sentences also appear in the applications, so the offline lists' score on it is
  likely too high.
