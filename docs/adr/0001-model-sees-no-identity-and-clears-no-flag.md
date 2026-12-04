# The model never sees applicant identity and never clears a review flag

Applicant free text is untrusted: the data contains instructions aimed at the tool, including requests to clear flags and to copy phone numbers into the summary. We send the model only the free text (with emails and phone numbers masked), availability notes, requested area ids and the area list, and `needs_review` is the OR of code checks and the model's own flag. We gave up richer summaries and a fully model-judged flag so that a planted instruction cannot leak personal data or silence a flag.

## Consequences

Names or other identifying details typed inside free text still reach the model. Masking only covers emails and phone numbers.
