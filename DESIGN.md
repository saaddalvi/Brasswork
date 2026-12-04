# Design

Parts marked *(planned)* are decided but not built yet.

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
   summary is a template that repeats no applicant text. *(planned)* Otherwise a model writes the
   draft, and its output is validated: unknown tags are dropped, and an evidence quote must be an exact
   substring of the field it names. If the model keeps failing, the offline draft is used, marked
   *needs review*.
5. **Review** *(planned)*. A web app on the staff member's computer shows the application, the rule
   results and the draft, and records the decision. Decision history is append-only and stored apart
   from the pipeline's output, so a rerun never changes it.

## What is sent to the model, and why *(planned)*

| Sent                                    | Why                                               |
| --------------------------------------- | ------------------------------------------------- |
| `experience` and `project_idea`         | Tags, summary and evidence come from them         |
| Availability notes                      | Free text that code cannot interpret              |
| Requested area ids and the area list    | Needed to suggest areas                           |

Emails and phone numbers inside that text are masked, and long text is cut. Names, contact fields,
date of birth, guardian details and inductions are not sent.

Applicant text is untrusted: the data contains instructions aimed at the tool, such as requests to
clear flags or to copy phone numbers into the summary. For this reason `needs_review` is raised if
either the code or the model raises it, so planted text cannot clear a flag set by code. The cost is
poorer summaries and a flag that is not left to the model's judgement. See
[ADR 0001](docs/adr/0001-model-sees-no-identity-and-clears-no-flag.md).

## What the tool leaves to a person

- Every decision: book an induction, ask for more information, or decline with a reason.
- Every unclear rule result.
- Whether to book despite a failed check *(planned: allowed, after showing it and requiring a note)*.
- Reading the original wherever a draft says *needs review*: empty or junk text, health, money,
  criminal record, instructions to the tool, non-English text or contradictory data (a stated age that
  does not match the date of birth, or an induction dated in the future or before birth). Code finds
  these with word lists and simple tests on the text and dates; *(planned)* a model may add to them.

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
- Names or other identifying details typed inside free text still reach the model *(planned)*; only
  emails and phone numbers are masked.
