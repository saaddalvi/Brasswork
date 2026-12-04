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
