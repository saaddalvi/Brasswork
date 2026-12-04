import { normaliseText } from './normalise.js';
import { result } from './result.js';
import { WEEK_MINUTES, convertWindow, mondayOf, parseWindow, zoneClock } from './week.js';

const NEEDED = 60; // minutes of overlap between one window and one slot

function overlap(a, b) {
  return Math.min(a.end, b.end) - Math.max(a.start, b.start);
}

/** Whether a window overlaps any weekly slot for long enough, counting across the week's ends. */
function fits(window, slots) {
  return slots.some((slot) =>
    [-WEEK_MINUTES, 0, WEEK_MINUTES].some((shift) => {
      const shifted = { start: slot.start + shift, end: slot.end + shift };
      return overlap(window, shifted) >= NEEDED;
    }),
  );
}

export function checkAvailability({ availability }, area, config) {
  const given = availability ?? {};
  if (typeof given !== 'object' || Array.isArray(given)) return result('unclear', 'availability cannot be read');
  const windows = given.windows ?? [];
  if (!Array.isArray(windows)) return result('unclear', 'the windows list cannot be read');
  if (windows.length === 0) {
    const notes = given.notes ?? '';
    // Notes that are not text still say something, so a person has to read them.
    const noNote = typeof notes === 'string' && normaliseText(notes) === '';
    return noNote
      ? result('fail', 'no availability given')
      : result('unclear', 'no windows; only a note to read');
  }
  const applicantClock = zoneClock(given.timezone);
  if (!applicantClock) return result('unclear', 'time zone is missing or unknown');

  const slotClock = zoneClock(config.slot_timezone);
  const monday = mondayOf(config.as_of);
  const slots = area.open_slots.map(([day, from, to]) => parseWindow({ day, from, to }));
  const parsed = windows.map(parseWindow);
  const passingIndex = parsed.findIndex(
    (window) => window && fits(convertWindow(window, monday, applicantClock, slotClock), slots),
  );
  if (passingIndex >= 0) {
    const { day, from, to } = windows[passingIndex];
    const shown = `${day.trim()} ${from.trim()}-${to.trim()}`;
    return result('pass', `window ${shown} overlaps an open slot by at least ${NEEDED} minutes`);
  }
  if (parsed.includes(null)) return result('unclear', 'a window cannot be read');
  return result('fail', `no window overlaps an open slot by at least ${NEEDED} minutes`);
}
