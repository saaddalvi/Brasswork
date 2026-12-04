import { normalisePhone, normaliseText } from './normalise.js';

const SHORTEST_PHONE = 7; // digits

/** The name-and-contact pairs that identify an application's applicant. */
function identityKeys({ applicant }) {
  const name = normaliseText(applicant.name);
  const email = normaliseText(applicant.email);
  const phone = normalisePhone(applicant.phone);
  const keys = [];
  // Placeholders such as "n/a" or "0" are not contacts, so they must not link two applications.
  if (email.includes('@')) keys.push(JSON.stringify([name, 'email', email]));
  if (phone.length >= SHORTEST_PHONE) keys.push(JSON.stringify([name, 'phone', phone]));
  return keys;
}

/** Groups applications by applicant. Matching is transitive (union-find over shared keys). */
function groupByApplicant(applications) {
  const parent = applications.map((_, index) => index);
  const root = (index) => {
    while (parent[index] !== index) index = parent[index];
    return index;
  };

  const seen = new Map(); // identity key -> index of the first application with it
  applications.forEach((application, index) => {
    for (const key of identityKeys(application)) {
      if (seen.has(key)) parent[root(index)] = root(seen.get(key));
      else seen.set(key, index);
    }
  });

  const groups = new Map();
  applications.forEach((application, index) => {
    const id = root(index);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(application);
  });
  return [...groups.values()];
}

// A date and time with an explicit offset. Without the offset the value names no instant.
const WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;

function isCalendarDate(day) {
  const midnight = new Date(`${day}T00:00:00Z`);
  // Date rolls 31 November over to 1 December, so check that the day survives the round trip.
  return !Number.isNaN(midnight.getTime()) && midnight.toISOString().startsWith(day);
}

/** Milliseconds since the epoch, or -Infinity so that an unreadable time counts as earliest. */
function submittedInstant({ submitted_at }) {
  const readable =
    typeof submitted_at === 'string' &&
    WITH_OFFSET.test(submitted_at) &&
    isCalendarDate(submitted_at.slice(0, 10));
  const instant = readable ? Date.parse(submitted_at) : NaN;
  return Number.isNaN(instant) ? -Infinity : instant;
}

/**
 * Splits applications (in line order) into each applicant's current application and the
 * superseded ones, which are also returned in line order.
 */
export function splitSuperseded(applications) {
  const replacedBy = new Map();
  const current = [];
  for (const group of groupByApplicant(applications)) {
    const latest = group.reduce((best, next) =>
      submittedInstant(next) >= submittedInstant(best) ? next : best,
    );
    current.push(latest);
    for (const application of group) {
      if (application !== latest) replacedBy.set(application, latest.application_id);
    }
  }
  const superseded = applications
    .filter((application) => replacedBy.has(application))
    .map((application) => ({
      application_id: application.application_id,
      replaced_by: replacedBy.get(application),
    }));
  return { current, superseded };
}
