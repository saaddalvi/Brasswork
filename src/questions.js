/** The question for staff when an area that is not open was suggested, by `source`. */
export function closedAreaQuestion(source, area) {
  const until = area.closed_until ? ` until ${area.closed_until}` : '';
  return (
    `${source} ${area.name} (${area.area_id}), which is ${area.status}${until}. ` +
    'Should the applicant be told?'
  );
}
