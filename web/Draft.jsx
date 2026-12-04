import { Badge } from './Badge.jsx';

const WRITERS = {
  llm: (model) => `the model ${model}`,
  offline: () => 'keyword lists and a template, with no model',
  'offline-fallback': () => 'keyword lists and a template, because the model gave no usable draft',
};

function Items({ title, items, children }) {
  return (
    <>
      <h4>{title}</h4>
      {items.length === 0 ? (
        <p className="blank">none</p>
      ) : (
        <ul>
          {items.map((item, index) => (
            <li key={index} className="typed">
              {children(item)}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function Draft({ draft }) {
  const writer = WRITERS[draft.drafted_by]?.(draft.model) ?? draft.drafted_by;
  return (
    <section className="draft">
      <h3>
        <span className="stamp">DRAFT</span> A suggestion, not a decision
      </h3>
      <p className="note">Written by {writer}. It may be wrong: read the application.</p>
      {draft.needs_review && (
        <div className="review-reasons">
          <Badge tone="review">needs review</Badge> Read the original, because:
          <ul>
            {draft.review_reasons.map((reason, index) => (
              <li key={index} className="typed">
                {reason}
              </li>
            ))}
          </ul>
        </div>
      )}
      <h4>Summary</h4>
      <p className="typed">{draft.summary}</p>
      <h4>Tags</h4>
      <p>{draft.tags.join(', ') || <span className="blank">none</span>}</p>
      <Items title="Suggested areas" items={draft.suggested_areas}>
        {(area) => `${area.area_id}: ${area.reason}`}
      </Items>
      <Items title="Evidence" items={draft.evidence}>
        {(item) => `“${item.quote}” (${item.field.replaceAll('_', ' ')})`}
      </Items>
      <Items title="Questions for staff" items={draft.questions_for_staff}>
        {(question) => question}
      </Items>
    </section>
  );
}
