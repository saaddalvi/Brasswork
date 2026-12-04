import { isFallback, isRight, score } from './score.js';

// The Markdown of eval.md, worked out entirely from saved results.

/** "0.50 (3/6)", or "–" when there is nothing to divide by. */
function ratio(part, whole) {
  return whole === 0 ? '–' : `${(part / whole).toFixed(2)} (${part}/${whole})`;
}

function table(header, rows) {
  const line = (cells) => `| ${cells.join(' | ')} |`;
  return [line(header), line(header.map(() => '---')), ...rows.map(line)].join('\n');
}

function tagTable({ tags, allTags }) {
  const rows = [...tags, allTags].map(({ tag, correct, added, missed }) => [
    tag,
    correct,
    added,
    missed,
    ratio(correct, correct + added),
    ratio(correct, correct + missed),
  ]);
  return table(['Tag', 'Correct', 'Wrongly added', 'Missed', 'Precision', 'Recall'], rows);
}

function flagTable({ flags }) {
  return table(
    ['', 'Draft: needs review', 'Draft: no review'],
    [
      ['Staff: needs review', flags.both, flags.staffOnly],
      ['Staff: no review', flags.draftOnly, flags.neither],
    ],
  );
}

/** Text from outside the report, made safe to put in a table cell. */
function cell(text) {
  return String(text).replace(/\s+/g, ' ').replace(/[\\`*_[\]<>|#&]/g, '\\$&');
}

/** The runs, counted from 1, whose results for one sample pass `keep`, with those results. */
function runsWhere(runs, sampleId, keep) {
  return runs.flatMap((results, index) =>
    results
      .filter((result) => result.sample.sample_id === sampleId && keep(result))
      .map((result) => ({ run: index + 1, result })),
  );
}

const sampleIds = (runs) => (runs[0] ?? []).map(({ sample }) => sample.sample_id);

const distinct = (values) => [...new Set(values)];

function fallbackPart(runs) {
  const results = runs.flat();
  const count = results.filter(isFallback).length;
  if (count === 0) return [`None of the ${results.length} drafts is an offline fallback.`];
  const rows = sampleIds(runs).flatMap((id) => {
    const found = runsWhere(runs, id, isFallback);
    if (found.length === 0) return [];
    const why = distinct(found.map(({ result }) => result.failure));
    return [[cell(id), found.map(({ run }) => run).join(', '), cell(why.join('; '))]];
  });
  return [
    `**${count} of ${results.length} drafts are offline fallbacks, because the model gave no ` +
      `usable draft. They are left out of the figures below, which cover only the other ${results.length - count}.**`,
    table(['Sample', 'Runs', 'Why'], rows),
  ];
}

const yesNo = (flag) => (flag ? 'yes' : 'no');

const tagList = (tags) => cell(tags.join(', ') || 'none');

/** One row for each different wrong draft of a sample, with the runs that gave it. */
function failingRows(runs) {
  return sampleIds(runs).flatMap((id) => {
    const rows = new Map(); // what was drafted -> the row
    const wrong = (result) => !isFallback(result) && !isRight(result);
    for (const { run, result } of runsWhere(runs, id, wrong)) {
      const { sample, draft } = result;
      const drafted = JSON.stringify([draft.tags, draft.needs_review]);
      if (!rows.has(drafted)) rows.set(drafted, { sample, draft, found: [] });
      rows.get(drafted).found.push(run);
    }
    return [...rows.values()].map(({ sample, draft, found }) => [
      cell(id),
      found.join(', '),
      tagList(sample.expected_tags),
      tagList(draft.tags),
      yesNo(sample.expected_needs_review),
      yesNo(draft.needs_review),
    ]);
  });
}

function failingPart(runs) {
  const rows = failingRows(runs);
  if (rows.length === 0) return 'No scored draft differs from the labels.';
  const header = ['Sample', 'Runs', 'Expected tags', 'Drafted tags', 'Staff review', 'Draft review'];
  return table(header, rows);
}

function runTable(runs) {
  const rows = runs.map((results, index) => {
    const figures = score(results.filter((result) => !isFallback(result)));
    const { correct, added, missed } = figures.allTags;
    return [
      index + 1,
      figures.scored,
      results.length - figures.scored,
      ratio(correct, correct + added),
      ratio(correct, correct + missed),
      ratio(figures.exact, figures.scored),
      ratio(figures.flagsRight, figures.scored),
      medianTime(results),
    ];
  });
  const header = [
    'Run', 'Drafts scored', 'Fallbacks', 'Tag precision', 'Tag recall', 'Exact tag match',
    'needs_review agreement', 'Median draft time',
  ];
  return table(header, rows);
}

/** How many of the samples drafted at least twice did not get the same `value` every time. */
function differing(runs, what, value) {
  const compared = sampleIds(runs)
    .map((id) => ({ id, found: runsWhere(runs, id, (result) => !isFallback(result)) }))
    .filter(({ found }) => found.length > 1);
  const changed = compared.filter(
    ({ found }) => distinct(found.map(({ result }) => value(result.draft))).length > 1,
  );
  const named = changed.length > 0 ? ` (${changed.map(({ id }) => cell(id)).join(', ')})` : '';
  return `Samples whose ${what} differed between runs: ${changed.length} of ${compared.length}${named}`;
}

/** The typed text of every sample that any model got wrong. */
function textPart(evaluations) {
  const failing = new Map(); // sample_id -> sample
  for (const result of evaluations.flatMap(({ runs }) => runs.flat())) {
    if (!isFallback(result) && !isRight(result)) failing.set(result.sample.sample_id, result.sample);
  }
  if (failing.size === 0) return [];
  const rows = [...failing.values()].map(({ sample_id, experience, project_idea }) => [
    cell(sample_id),
    cell(experience),
    cell(project_idea),
  ]);
  return ['## Text of the failing samples', table(['Sample', 'experience', 'project_idea'], rows)];
}

const seconds = (ms) => `${(ms / 1000).toFixed(2)} s`;

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

const timesOf = (results) => results.filter((result) => !isFallback(result)).map(({ ms }) => ms);

function medianTime(results) {
  const times = timesOf(results);
  return times.length === 0 ? '–' : seconds(median(times));
}

function timePart(runs) {
  const results = runs.flat();
  const times = timesOf(results);
  const waited = results.reduce((sum, result) => sum + result.waitedMs, 0);
  const slowest = times.length === 0 ? '–' : seconds(Math.max(...times));
  return [
    `Draft time: median ${medianTime(results)}, slowest ${slowest}, over ${times.length} drafts.`,
    `Waiting between attempts, not counted in draft time: ${seconds(waited)} in all.`,
  ];
}

function whereLine({ endpoint, machine, date }) {
  if (!endpoint) return `No network calls. Run on ${date}.`;
  const here = machine ? `, on this machine (${machine})` : '';
  return `Endpoint: ${cell(endpoint)}${here}. Run on ${date}.`;
}

function comparisonTable(evaluations) {
  const rows = evaluations.map(({ name, endpoint, runs }) => {
    const results = runs.flat();
    const figures = score(results.filter((result) => !isFallback(result)));
    const { correct, added, missed } = figures.allTags;
    return [
      cell(name),
      cell(endpoint || '–'),
      `${figures.scored} of ${results.length}`,
      results.length - figures.scored,
      ratio(correct, correct + added),
      ratio(correct, correct + missed),
      ratio(figures.exact, figures.scored),
      ratio(figures.flagsRight, figures.scored),
      figures.flags.staffOnly,
      medianTime(results),
    ];
  });
  const header = [
    'Model', 'Endpoint', 'Drafts scored', 'Fallbacks', 'Tag precision', 'Tag recall',
    'Exact tag match', 'needs_review agreement', 'Flags missed', 'Median draft time',
  ];
  return table(header, rows);
}

function introduction(evaluations, leftOut) {
  const { runs } = evaluations[0];
  const parts = [
    '# Evaluation of the drafting step',
    'Written by `npm run eval` from the results saved in `eval/`. Do not edit it by hand.',
    `Each of the ${runs[0].length} samples in labelled_sample.jsonl is drafted ${runs.length} times ` +
      'with each model, and the figures count every draft. A sample has only its experience and ' +
      'project idea. Offline fallbacks are never counted as a model\'s drafts. needs_review is the ' +
      'flag in the draft, raised by code or model. "Flags missed" counts drafts without it where ' +
      'staff raised it. Draft time includes failed attempts but not the waits between them.',
  ];
  if (leftOut.length > 0) {
    parts.push(
      `Left out: ${leftOut.map(cell).join(', ')} (made with other samples, areas or prompt). ` +
        'Run that model again.',
    );
  }
  return parts;
}

function modelPart(evaluation) {
  const { name, runs } = evaluation;
  const figures = score(runs.flat().filter((result) => !isFallback(result)));
  return [
    `## ${cell(name)}`,
    whereLine(evaluation),
    ...fallbackPart(runs),
    '### Tags',
    tagTable(figures),
    `Exact tag match: ${ratio(figures.exact, figures.scored)}`,
    '### needs_review',
    flagTable(figures),
    '### Failing cases',
    failingPart(runs),
    '### Variation between runs',
    runTable(runs),
    differing(runs, 'tags', (draft) => draft.tags.join()),
    differing(runs, 'needs_review', (draft) => draft.needs_review),
    '### Draft time',
    ...timePart(runs),
  ].join('\n\n');
}

/**
 * `evaluations` are the saved results of each model, `{ name, endpoint, machine, date, runs }`, at
 * least one, each run a list of results. `leftOut` names saved files that could not be compared.
 */
export function evalReport({ evaluations, leftOut }) {
  const parts = [
    ...introduction(evaluations, leftOut),
    '## Comparison',
    comparisonTable(evaluations),
    ...evaluations.map(modelPart),
    ...textPart(evaluations),
  ];
  return `${parts.join('\n\n')}\n`;
}
