import { Draft } from './Draft.jsx';
import { RuleResults } from './RuleResults.jsx';
import { useApi } from './useApi.js';
import { Value } from './Value.jsx';

function Application({ id }) {
  const { data, error } = useApi(`/api/application?id=${encodeURIComponent(id)}`);
  if (error) return <p className="error">{error}</p>;
  if (!data) return <p>Loading…</p>;
  return (
    <>
      <h2 className="typed">{data.application.applicant.name}</h2>
      <div className="columns">
        <section>
          <h3>Application, as typed</h3>
          <Value value={data.application} />
        </section>
        <div>
          <RuleResults rows={data.rule_checks} />
          <Draft draft={data.draft} />
        </div>
      </div>
    </>
  );
}

export function Detail({ id }) {
  return (
    <>
      <p>
        <a href="#/">← All applications</a>
      </p>
      {/* A new id starts afresh, so one applicant's details never show under another's address. */}
      <Application key={id} id={id} />
    </>
  );
}
