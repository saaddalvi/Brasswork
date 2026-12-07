import { Badge } from './Badge.jsx';
import { DECISION_STATES } from './decisionLabels.js';
import { useApi } from './useApi.js';

function Filters({ filters, areas, onFilter }) {
  const set = (name, value) => onFilter({ ...filters, [name]: value });
  const checkbox = (name, label) => (
    <label>
      <input
        type="checkbox"
        checked={filters[name]}
        onChange={(event) => set(name, event.target.checked)}
      />
      {label}
    </label>
  );
  // An area chosen before a rerun may be gone; it stays in the list so that it can be seen.
  const choices = filters.area && !areas.includes(filters.area) ? [...areas, filters.area] : areas;
  return (
    <form className="filters" onSubmit={(event) => event.preventDefault()}>
      <label>
        Search
        <input
          type="search"
          value={filters.q}
          placeholder="Name, id, contact or text"
          onChange={(event) => set('q', event.target.value)}
        />
      </label>
      <label>
        Requested area
        <select value={filters.area} onChange={(event) => set('area', event.target.value)}>
          <option value="">Any</option>
          {choices.map((area) => (
            <option key={area} value={area}>
              {area}
            </option>
          ))}
        </select>
      </label>
      <label>
        Decision
        <select value={filters.decision} onChange={(event) => set('decision', event.target.value)}>
          <option value="">Any</option>
          {Object.entries(DECISION_STATES).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {checkbox('needs_review', 'Needs review')}
      {checkbox('fail_or_unclear', 'Has a fail or unclear result')}
    </form>
  );
}

function RuleCounts({ fails, unclear }) {
  if (fails === 0 && unclear === 0) return <Badge tone="pass">all pass</Badge>;
  return (
    <>
      {fails > 0 && <Badge tone="fail">{fails} fail</Badge>}
      {unclear > 0 && <Badge tone="unclear">{unclear} unclear</Badge>}
    </>
  );
}

function Row({ listed }) {
  const { application_id: id, name, requested_areas, tags } = listed;
  return (
    <tr>
      <td>
        <div className="typed cell">
          <a href={`#/application?id=${encodeURIComponent(id)}`}>{name}</a>
          <small>{id}</small>
        </div>
      </td>
      <td>
        <div className="cell">
          {requested_areas.map((area, index) => (
            <span key={index} className="chip typed">
              {area}
            </span>
          ))}
        </div>
      </td>
      <td>{tags.join(', ') || '—'}</td>
      <td>{listed.needs_review && <Badge tone="review">needs review</Badge>}</td>
      <td>
        <RuleCounts fails={listed.fails} unclear={listed.unclear} />
      </td>
      <td className={listed.decision_state === 'undecided' ? 'state' : 'state decided'}>
        {DECISION_STATES[listed.decision_state]}
      </td>
    </tr>
  );
}

function Results({ data }) {
  return (
    <>
      <p role="status" className="count">
        {data.applications.length} of {data.total} current applications
      </p>
      <div className="table results">
        <table>
          <thead>
            <tr>
              <th>Applicant</th>
              <th>Requested areas</th>
              <th>Draft tags</th>
              <th>Draft flag</th>
              <th>Rule results</th>
              <th>Decision</th>
            </tr>
          </thead>
          <tbody>
            {data.applications.map((listed) => (
              <Row key={listed.application_id} listed={listed} />
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function List({ filters, onFilter }) {
  const { data, error } = useApi(`/api/applications?${new URLSearchParams(filters)}`);
  if (!data) return error ? <p className="error">{error}</p> : <p>Loading…</p>;
  // The filters stay on screen beside an error, so that one that caused it can be changed.
  return (
    <>
      <Filters filters={filters} areas={data.areas} onFilter={onFilter} />
      {error ? <p className="error">{error}</p> : <Results data={data} />}
    </>
  );
}
