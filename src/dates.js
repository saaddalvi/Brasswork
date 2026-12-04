/** Whether the value is a real date written YYYY-MM-DD. Such dates compare correctly as text. */
export function isCalendarDate(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const midnight = new Date(`${day}T00:00:00Z`);
  // Date rolls 31 November over to 1 December, so check that the day survives the round trip.
  return !Number.isNaN(midnight.getTime()) && midnight.toISOString().startsWith(day);
}
