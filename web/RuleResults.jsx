import { Badge } from './Badge.jsx';

export function RuleResults({ rows }) {
  return (
    <section className="sheet">
      <h3>Rule results</h3>
      <p className="note">Checked by code on the pipeline's as-of date.</p>
      <div className="table">
        <table>
          <thead>
            <tr>
              <th>Area</th>
              <th>Check</th>
              <th>Result</th>
              <th>Detail</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>
                <td>
                  <div className="typed cell">{row.area_id}</div>
                </td>
                <td>{row.check.replaceAll('_', ' ')}</td>
                <td>
                  <Badge tone={row.result}>{row.result}</Badge>
                </td>
                <td className="typed">{row.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
