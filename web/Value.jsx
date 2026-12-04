// Shows a value exactly as typed, whatever its shape. Everything is rendered as text: React escapes
// it, and nothing here treats it as HTML, Markdown or a link.

function Fields({ fields }) {
  return (
    <dl>
      {Object.entries(fields).map(([name, value]) => (
        <div key={name}>
          <dt>{name.replaceAll('_', ' ')}</dt>
          <dd>
            <Value value={value} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function Value({ value }) {
  if (value === null) return <span className="blank">none</span>;
  if (value === '') return <span className="blank">empty</span>;
  if (typeof value !== 'object') return <span className="typed">{String(value)}</span>;
  if (Object.keys(value).length === 0) return <span className="blank">none</span>;
  if (!Array.isArray(value)) return <Fields fields={value} />;
  return (
    <ul>
      {value.map((item, index) => (
        <li key={index}>
          <Value value={item} />
        </li>
      ))}
    </ul>
  );
}
