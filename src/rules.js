import { checkAge } from './age.js';
import { checkAvailability } from './availability.js';
import { checkInduction } from './induction.js';
import { result } from './result.js';

function areaOpen(area) {
  if (!area) return result('fail', 'unknown area');
  if (area.status === 'open') return result('pass', 'area is open');
  const until = area.closed_until ? ` until ${area.closed_until}` : '';
  return result('fail', `area is ${area.status}${until}`);
}

function areaIdText(id) {
  if (typeof id === 'string') return id.trim();
  if (id === null) return '';
  // Lists and objects are not converted: a deeply nested one would overflow the stack.
  return typeof id === 'object' ? '(not text)' : String(id);
}

/** The area ids an application asks for, as text, each once. */
export function requestedAreas({ requested_areas }) {
  return [...new Set(requested_areas.map(areaIdText).filter((id) => id !== ''))];
}

/** The rule check rows for each area an application requests. `config` is areas.json. */
export function checkRules(application, config) {
  return requestedAreas(application).flatMap((areaId) => {
    const area = config.areas.find((candidate) => candidate.area_id === areaId);
    const open = areaOpen(area);
    const checks = { area_open: open };
    if (open.result === 'pass') {
      checks.age = checkAge(application, area, config.as_of);
      checks.induction = checkInduction(application, area, config.as_of);
      checks.availability = checkAvailability(application, area, config);
    }
    return Object.entries(checks).map(([check, checked]) => ({
      application_id: application.application_id,
      area_id: areaId,
      check,
      ...checked,
    }));
  });
}
