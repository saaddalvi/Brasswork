import { DECISION_LABELS } from './decisionLabels.js';

function Entry({ entry, id }) {
  return (
    <tr>
      <td>{new Date(entry.decided_at).toLocaleString()}</td>
      <td>
        <div className="typed cell">{entry.reviewer}</div>
      </td>
      <td>{DECISION_LABELS[entry.decision]}</td>
      <td className="typed">{entry.reason}</td>
      <td className="typed">{entry.note}</td>
      <td>
        {entry.application_id === id ? (
          'this one'
        ) : (
          <div className="typed cell">superseded: {entry.application_id}</div>
        )}
      </td>
    </tr>
  );
}

/** The decisions on an application and on those it supersedes, oldest first. */
export function History({ entries, id }) {
  const latest = entries.findLast((entry) => entry.application_id === id);
  const earlier = entries.some((entry) => entry.application_id !== id);
  return (
    <>
      <p>
        Decision on this application: <strong>{DECISION_LABELS[latest?.decision] ?? 'Undecided'}</strong>
      </p>
      {earlier && (
        <p className="note">
          Decisions on this applicant’s superseded applications are shown. None carries over.
        </p>
      )}
      {entries.length > 0 && (
        <div className="table">
          <table>
            <thead>
              <tr>
                <th>When</th>
                <th>Reviewer</th>
                <th>Decision</th>
                <th>Reason</th>
                <th>Note</th>
                <th>Application</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry, index) => (
                <Entry key={index} entry={entry} id={id} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
