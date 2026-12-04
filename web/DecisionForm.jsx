import { useState } from 'react';
import { DECISION_LABELS } from './decisionLabels.js';
import { post } from './useApi.js';

const BLANK = { decision: '', reason: '', note: '', tickedFor: '' };

/** The failed checks, shown before a booking over them, and the tick that says they were read. */
function Failures({ rows, ticked, onTick }) {
  return (
    <div className="failures">
      <p>This booking goes against these failed checks:</p>
      <ul>
        {rows.map((row, index) => (
          <li key={index} className="typed">
            {row.area_id}, {row.check.replaceAll('_', ' ')}: {row.detail}
          </li>
        ))}
      </ul>
      <label>
        <input type="checkbox" checked={ticked} onChange={(event) => onTick(event.target.checked)} />
        I have read them. My note says why to book anyway.
      </label>
    </div>
  );
}

/**
 * Where a person records a decision. Nothing is chosen beforehand, and nothing is taken from the
 * draft. The API says what is missing. `onChange` is called when the page should be read again.
 */
export function DecisionForm({ id, ruleChecks, reviewer, onReviewer, onChange }) {
  const [fields, setFields] = useState(BLANK);
  const [reply, setReply] = useState({});
  // A message about the last try goes once the form is changed.
  const changed = () => setReply(({ sending }) => ({ sending }));
  const set = (name, value) => {
    setFields({ ...fields, [name]: value });
    changed();
  };

  const failed = ruleChecks.filter((row) => row.result === 'fail');
  const failures = failed.map(({ area_id, check, detail }) => ({ area_id, check, detail }));
  const booksOverFail = fields.decision === 'book_induction' && failed.length > 0;
  // Ticked for these failures only: if a rerun changes them, they are to be read again.
  const ticked = fields.tickedFor === JSON.stringify(failures);

  async function record(event) {
    event.preventDefault();
    setReply({ sending: true });
    try {
      await post('/api/decisions', {
        application_id: id,
        decision: fields.decision,
        reviewer,
        reason: fields.decision === 'decline' ? fields.reason : '',
        note: fields.note,
        seen_failures: booksOverFail && ticked ? failures : [],
      });
      setFields(BLANK);
      setReply({ done: true });
      onChange();
    } catch (error) {
      setReply({ error: error.message });
      if (error.status === 409) onChange(); // the failed checks on screen are out of date
    }
  }

  return (
    <form className="decide" onSubmit={record}>
      <fieldset>
        <legend>Your decision</legend>
        {Object.entries(DECISION_LABELS).map(([value, label]) => (
          <label key={value}>
            <input
              type="radio"
              name="decision"
              checked={fields.decision === value}
              onChange={() => set('decision', value)}
            />
            {label}
          </label>
        ))}
      </fieldset>
      {booksOverFail && (
        <Failures
          rows={failed}
          ticked={ticked}
          onTick={(tick) => set('tickedFor', tick ? JSON.stringify(failures) : '')}
        />
      )}
      <label>
        Your name
        <input
          value={reviewer}
          onChange={(event) => {
            onReviewer(event.target.value);
            changed();
          }}
        />
      </label>
      {fields.decision === 'decline' && (
        <label>
          Reason for declining (required)
          <textarea value={fields.reason} onChange={(event) => set('reason', event.target.value)} />
        </label>
      )}
      <label>
        Note {booksOverFail ? '(required)' : '(optional)'}
        <textarea value={fields.note} onChange={(event) => set('note', event.target.value)} />
      </label>
      <button disabled={reply.sending}>Record decision</button>
      {reply.error && <p className="error">{reply.error}</p>}
      {reply.done && <p role="status">Recorded.</p>}
    </form>
  );
}
