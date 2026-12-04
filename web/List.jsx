import { Badge } from './Badge.jsx';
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
      {checkbox('needs_review', 'Needs review')}
      {checkbox('flagged', 'Has a fail or unclear result')}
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

function Row({ application }) {
  const { application_id: id, name, requested_areas, tags } = application;
  return (
    <tr>
      <td>
        <div className="typed cell">
          <a href={`#/application?id=${encodeURIComponent(id)}`}>{name}</a>
          <small>{id}</small>
        </div>
      </td>
      <td>
        <div className="typed cell">{requested_areas.join(', ')}</div>
      </td>
      <td>{tags.join(', ') || '—'}</td>
      <td>{application.needs_review && <Badge tone="review">needs review</Badge>}</td>
      <td>
        <RuleCounts fails={application.fails} unclear={application.unclear} />
      </td>
    </tr>
  );
}

export function List({ filters, onFilter }) {
  const { data, error } = useApi(`/api/applications?${new URLSearchParams(filters)}`);
  if (error) return <p className="error">{error}</p>;
  if (!data) return <p>Loading…</p>;
  return (
    <>
      <Filters filters={filters} areas={data.areas} onFilter={onFilter} />
      <p role="status">
        {data.applications.length} of {data.total} current applications
      </p>
      <div className="table">
        <table>
          <thead>
            <tr>
              <th>Applicant</th>
              <th>Requested areas</th>
              <th>Draft tags</th>
              <th>Draft flag</th>
              <th>Rule results</th>
            </tr>
          </thead>
          <tbody>
            {data.applications.map((application) => (
              <Row key={application.application_id} application={application} />
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
