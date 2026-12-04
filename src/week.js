import { normaliseText } from './normalise.js';

// Weekly times, and their conversion between time zones within one particular week.

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const MINUTE = 60 * 1000;
const DAY_MINUTES = 24 * 60;
export const WEEK_MINUTES = 7 * DAY_MINUTES;

/** 0 for Monday to 6 for Sunday, from a full or three-letter day name; otherwise -1. */
function dayIndex(day) {
  const name = normaliseText(day);
  return DAYS.findIndex((full) => name === full || name === full.slice(0, 3));
}

/** Minutes after midnight for "HH:MM", up to "24:00"; otherwise NaN. */
function minuteOfDay(time) {
  const match = /^(\d{1,2}):([0-5]\d)$/.exec(normaliseText(time));
  if (!match) return NaN;
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  return minutes <= DAY_MINUTES ? minutes : NaN;
}

/**
 * A `{ day, from, to }` window as minutes after Monday 00:00, or null if it cannot be read.
 * A window that ends at or before its start time of day runs into the next day.
 */
export function parseWindow(window) {
  const day = dayIndex(window?.day);
  const from = minuteOfDay(window?.from);
  const to = minuteOfDay(window?.to);
  if (day < 0 || Number.isNaN(from) || Number.isNaN(to) || from === to || from === DAY_MINUTES) {
    return null;
  }
  const midnight = day * DAY_MINUTES;
  return { start: midnight + from, end: midnight + to + (to < from ? DAY_MINUTES : 0) };
}

/** A formatter for the IANA time zone, or null if the value does not name one. */
export function zoneClock(timeZone) {
  if (typeof timeZone !== 'string') return null;
  const name = timeZone.trim();
  // Intl also accepts offsets and ambiguous abbreviations ("BST" is read as Dhaka time), so insist
  // on the Area/Location form of an IANA name, or UTC.
  if (name !== 'UTC' && !/^[A-Za-z]+\//.test(name)) return null;
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: name,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
    });
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}

/** What the zone's clocks read at an instant, written as if that reading were UTC (milliseconds). */
function wallTime(instant, clock) {
  const part = Object.fromEntries(clock.formatToParts(instant).map((p) => [p.type, Number(p.value)]));
  return Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute);
}

/** The instant at which the zone's clocks read `wall`. */
function instantOf(wall, clock) {
  const offsetAt = (instant) => wallTime(instant, clock) - instant;
  // The first guess can fall on the wrong side of a clock change, so correct the offset once.
  // A reading that a clock change skips or repeats still gives one of the instants around it.
  return wall - offsetAt(wall - offsetAt(wall));
}

/** Midnight UTC on the Monday of the week containing the date. */
export function mondayOf(date) {
  const midnight = Date.parse(`${date}T00:00:00Z`);
  const daysSinceMonday = (new Date(midnight).getUTCDay() + 6) % 7;
  return midnight - daysSinceMonday * DAY_MINUTES * MINUTE;
}

/**
 * Converts a parsed window from one zone to another, for the week starting at `monday`.
 * The result may start before that week or end after it.
 */
export function convertWindow({ start, end }, monday, fromClock, toClock) {
  const convert = (minute) =>
    (wallTime(instantOf(monday + minute * MINUTE, fromClock), toClock) - monday) / MINUTE;
  const converted = convert(start);
  // Measure the length between instants, so that a clock change in either zone cannot distort it.
  const length =
    (instantOf(monday + end * MINUTE, fromClock) - instantOf(monday + start * MINUTE, fromClock)) /
    MINUTE;
  return { start: converted, end: converted + length };
}
