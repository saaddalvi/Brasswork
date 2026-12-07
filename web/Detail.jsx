import { useState } from 'react';
import { DecisionForm } from './DecisionForm.jsx';
import { Draft } from './Draft.jsx';
import { History } from './History.jsx';
import { RuleResults } from './RuleResults.jsx';
import { useApi } from './useApi.js';
import { Value } from './Value.jsx';

function Application({ id, reviewer, onReviewer }) {
  const [reads, setReads] = useState(0); // counted up to read the application again
  const { data, error } = useApi(`/api/application?id=${encodeURIComponent(id)}&read=${reads}`);
  if (error) return <p className="error">{error}</p>;
  if (!data) return <p>Loading…</p>;
  return (
    <>
      <h2 className="typed">{data.application.applicant.name}</h2>
      <div className="columns">
        <section className="sheet">
          <h3>Application, as typed</h3>
          <Value value={data.application} />
        </section>
        <div>
          <RuleResults rows={data.rule_checks} />
          <Draft draft={data.draft} />
        </div>
      </div>
      <section className="sheet decision">
        <h3>Decision</h3>
        <History entries={data.decisions} id={id} />
        <DecisionForm
          id={id}
          ruleChecks={data.rule_checks}
          reviewer={reviewer}
          onReviewer={onReviewer}
          onChange={() => setReads((count) => count + 1)}
        />
      </section>
    </>
  );
}

export function Detail({ id, reviewer, onReviewer }) {
  return (
    <>
      <a className="back" href="#/">
        ← All applications
      </a>
      {/* A new id starts afresh, so one applicant's details never show under another's address. */}
      <Application key={id} id={id} reviewer={reviewer} onReviewer={onReviewer} />
    </>
  );
}
