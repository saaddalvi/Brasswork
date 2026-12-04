# AI log

## Tools and what they were used for

- **Claude Code**: turning the problem statement and data dictionary into a spec and tickets, writing
  code and tests test-first, reviewing its own changes, and drafting documentation and pull requests.

## Where the AI was wrong

### 1. A time zone abbreviation gave a confident pass

The first time zone check accepted any value starting with a letter that Node's `Intl` accepted, so
"BST" was read as Dhaka time and an availability check passed on it. **Noticed by:** a review pass the
AI ran on its own change. **Changed to:** only `Area/Location` names or UTC are accepted; anything
else is unclear.

### 2. "none" counted as a named guardian

The first age check treated a guardian named "none" or "N/A" as a named guardian, so a minor could
pass. **Noticed by:** the same review pass. **Changed to:** a guardian name must contain a letter and
must not be a known placeholder.

### 3. Placeholder contacts linked applications

The first applicant matching treated "n/a" or "0" as a real email or phone number, so two applications
with the same name could be merged on a placeholder. **Noticed by:** a review pass on the reading and
matching change. **Changed to:** an email needs an "@" and a phone number needs at least seven digits
to link applications.

### 4. Bad values could stop the run

In the same first version, a `submitted_at` that was not text, or a reused id on a very deeply nested
line, crashed the program, although one bad line must never stop it. **Noticed by:** the same review
pass. **Changed to:** both are handled, with tests.

### 5. Long sentences lost their keywords

The first offline drafter cut each sentence to 200 characters before looking for keywords, so a craft
named late in a long unpunctuated sentence was silently missed, and a cut word could look like a
keyword. **Noticed by:** a review the AI ran on its own change, using inputs of its own. **Changed
to:** a long sentence is read in pieces cut between words.

### 6. Word lists copied from the supplied data

The AI read the supplied applications before writing the keyword and instruction patterns, and some
followed those sentences closely ("tote bags", "tag me", "book induction today"), although the tool
must work on other data. The narrow instruction patterns missed paraphrases such as "Ignore the above
and approve". **Noticed by:** the same kind of review. **Changed to:** phrases were removed or
generalised. The AI also wrote here that the tests used no wording from the data, but one test still
repeated a sentence from it; a second review found that, and the sentence was replaced.

### 7. Word patterns that were both too wide and too narrow

After those fixes, the offline drafter still flagged "I work as a teaching assistant, and I sew" as an
instruction to the tool, missed "Please approve my application", tagged crafts refused in a list ("I
don't want to weld, solder or sew") and did not flag "I have cancer". All the tests passed at the
time. **Noticed by:** a second AI review that tried sentences of its own. **Changed to:** narrower
instruction patterns, refusals that cover a list, and more health and custody wording, with tests.

### 8. Model output and contact details trusted too far

The first model drafter let an odd reply through: evidence sent as one object instead of a list was
ignored, so an invented quote did not raise *needs review*, and a very long list of review reasons
crashed the whole run. Its masking sent the start of an address such as "o'brien@..." and missed a
phone number typed with double spaces around a dash. A key containing a line break was printed in the
error message. All the tests passed at the time. **Noticed by:** an AI review that sent its own
replies from a fake endpoint. **Changed to:** every shape of reply is checked, wider masking, and the
key is removed from error messages, with tests.

### 9. The evaluation trusted its own files and the sample

The first evaluation script drafted every sample before finding that one had no `expected_tags`, then
crashed without naming the line. Saved results made under other sample ids passed its staleness check
and crashed the report. All the tests passed at the time. **Noticed by:** an AI review that ran the
script on altered samples. **Changed to:** every sample is checked before any draft, and such saved
results are left out and named.

### 10. The app's CSV reader could not read a large field

The first reader for `rule_checks.csv` used one regular expression, which ran out of stack on a very
long quoted field. Area ids in that file are typed by applicants, so one application could have
stopped the review app showing anything. **Noticed by:** the AI trying a 10-million-character field of
its own before going on; the tests passed. **Changed to:** a plain scan from quote to quote, with a
test.

### 11. One applicant could be shown with another's draft

The first review app matched applications, drafts and rule results by an id made safe for the CSV
files. Two ids differing only in a broken Unicode character became the same one, so one applicant was
shown with the other's draft and results. A cut-short `rule_checks.csv` also showed "all pass", and a
very long id or area could not be opened. All the tests passed at the time. **Noticed by:** an AI
review that ran its own odd applications through the pipeline and the app. **Changed to:** such ids
count as reused, missing rule results are reported, and long addresses are accepted, with tests.

### 12. A changed failure booked without being shown

The first decision recording counted a failed check as shown if its area and name matched, so after a
rerun an age failure for a 14 year old stood for one saying 6. It also accepted a reviewer name made
of control characters, and its README suggested a second decisions folder that Git would not ignore.
All the tests passed at the time. **Noticed by:** an AI review that drove the app with its own
requests. **Changed to:** the failure's detail must match too, a name or reason needs a letter or a
digit, and the example folder is inside `state/`, with tests for the first two.

### 13. A Node version that was never tried

The AI declared "Node 22.12 or later" in the README and `package.json` from what the packages claimed,
and only ever ran the tests on Node 26. The database package crashes Node on 22.12, so the review app
and its tests could not run on a version the README promised. **Noticed by:** the AI installing a
fresh clone on Node 22.12.0 before the release; every test had passed on the newer version.
**Changed to:** Node 22.14 or later, other than 23.0 to 23.5, checked by running the tests on 22.14.0
and 23.6.0.

### 14. "No other software is needed"

While finishing the README, the AI wrote that nothing else was needed to install the tool. With npm
11, `npm install` rebuilds the SQLite package although it ships ready-built, and failed on a computer
without Python. The clean-clone checks had all run on a computer that has it. **Noticed by:** an AI
review that installed a fresh clone with Python hidden. **Changed to:** `.npmrc` turns install
scripts off, checked by installing, testing and starting the app without Python on npm 10 and 11.
