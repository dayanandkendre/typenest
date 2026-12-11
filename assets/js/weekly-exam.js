/* Weekly English practice. Scores belong only to this browser. */
(() => {
  'use strict';

  const dayMs = 86400000;
  const zone = 'Asia/Kolkata';
  const corpusId = 'weekly-exam-en-v1';
  const fixture = '2027-01-04';
  const params = new URLSearchParams(location.search);
  const preview = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) && params.get('preview') === fixture;
  const prefix = preview ? 'tn_weekly_exam_preview_v1:attempt:' : 'tn_weekly_exam_v1:attempt:';
  const istFormat = new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const dateFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
  const quantities = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });
  const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
  const memory = new Map();
  const el = name => document.getElementById('we-' + name);
  const input = el('input');
  const display = el('display');
  const frame = el('frame');
  const resultDialog = el('result');
  const historyDialog = el('history');
  const clearDialog = el('clear');
  const core = window.TypeNestTypingTest;
  let engine;
  let bank;
  let launchWeek;
  let visibleWeek;
  let run;
  let lastResult;
  let storageMessage = '';

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== null) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function exact(value, ...keys) {
    return value && typeof value === 'object' && !Array.isArray(value) &&
      Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
  }

  function dayNumber(key) {
    if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return NaN;
    const ms = Date.parse(key + 'T00:00:00Z');
    return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === key ? ms / dayMs : NaN;
  }

  function dayKey(day) {
    return new Date(day * dayMs).toISOString().slice(0, 10);
  }

  function istDay(ms) {
    const parts = Object.fromEntries(istFormat.formatToParts(ms).map(({ type, value }) => [type, value]));
    return dayNumber(parts.year.padStart(4, '0') + '-' + parts.month + '-' + parts.day);
  }

  function now() {
    // Local automation can use a browser-controlled live clock at the fixture anchor.
    return preview && params.get('clock') !== 'live' ? Date.parse(fixture + 'T12:00:00+05:30') : Date.now();
  }

  function monday(day) {
    return day - (new Date(day * dayMs).getUTCDay() + 6) % 7;
  }

  function isoWeek(week) {
    const year = dayKey(week + 3).slice(0, 4);
    const first = monday(dayNumber(year + '-01-04'));
    return year + '-W' + String(1 + (week - first) / 7).padStart(2, '0');
  }

  function setFor(week) {
    return bank && launchWeek !== null && Number.isInteger(week) && week >= launchWeek
      ? bank.sets[((week - launchWeek) / 7) % 52] : null;
  }

  function dateLabel(day) {
    return dateFormat.format(day * dayMs);
  }

  function weekLabel(week) {
    return isoWeek(week) + ' · ' + dateLabel(week) + ' – ' + dateLabel(week + 6) + ' IST';
  }

  function validBank(data) {
    if (!exact(data, 'schemaVersion', 'corpusId', 'timeZone', 'launchDate', 'sets') ||
        data.schemaVersion !== 1 || data.corpusId !== corpusId || data.timeZone !== zone ||
        !Array.isArray(data.sets) || data.sets.length !== 52) return false;
    const anchor = dayNumber(data.launchDate);
    if (data.launchDate !== null && (!Number.isInteger(anchor) || monday(anchor) !== anchor)) return false;
    const seen = new Set();
    return data.sets.every((set, index) => {
      const id = index + 1;
      if (!exact(set, 'id', 'passages') || set.id !== id || !exact(set.passages, 'en')) return false;
      const passage = set.passages.en;
      if (!exact(passage, 'id', 'text') || passage.id !== 'we-' + String(id).padStart(2, '0') + '-en' ||
          typeof passage.text !== 'string' || passage.text.length < 3000 || passage.text.length > 3300 ||
          !/^[A-Za-z0-9 .,?!-]+$/.test(passage.text) || passage.text.trim() !== passage.text ||
          passage.text.includes('  ')) return false;
      const normalized = passage.text.toLowerCase().replace(/[.,?!-]/g, '').replace(/\s+/g, ' ').trim();
      if (seen.has(normalized)) return false;
      seen.add(normalized);
      return true;
    });
  }

  function readSettings() {
    return {
      targetSpeed: Number(document.querySelector('input[name="target"]:checked').value),
      durationSec: Number(document.querySelector('input[name="duration"]:checked').value)
    };
  }

  function scores(typed, correct, errors, minutes) {
    const netUnits = Math.max(0, typed - 5 * errors);
    return {
      netUnits,
      gross: minutes > 0 ? typed / (5 * minutes) : 0,
      net: minutes > 0 ? netUnits / (5 * minutes) : 0,
      accuracy: typed ? 100 * correct / typed : null
    };
  }

  function recordScores(record) {
    return scores(record.typedGraphemes, record.correctGraphemes, record.errors, record.durationSec / 60);
  }

  function compareScores(a, b) {
    // Compared records have equal durations. Cross multiplication keeps accuracy ties exact.
    return b.score.netUnits - a.score.netUnits ||
      b.record.correctGraphemes * a.record.typedGraphemes - a.record.correctGraphemes * b.record.typedGraphemes ||
      b.record.correctGraphemes - a.record.correctGraphemes;
  }

  function compare(a, b) {
    return compareScores(a, b) ||
      a.record.completedAtMs - b.record.completedAtMs || a.id.localeCompare(b.id);
  }

  function reachedTarget(record, score) {
    return score.netUnits * 60 >= record.targetSpeed * 5 * record.durationSec;
  }

  function parseRecord(record, id) {
    if (!uuid.test(id) || !exact(record, 'schemaVersion', 'scoringVersion', 'corpusId', 'weekKey', 'startDayKey',
      'setId', 'passageId', 'language', 'durationSec', 'targetSpeed', 'startedAtMs', 'completedAtMs',
      'elapsedMs', 'typedGraphemes', 'correctGraphemes', 'errors') || record.schemaVersion !== 1 ||
      record.scoringVersion !== 1 || record.corpusId !== corpusId || record.language !== 'en' ||
      ![300, 600].includes(record.durationSec) || ![30, 40].includes(record.targetSpeed) ||
      record.elapsedMs !== record.durationSec * 1000 ||
      !Number.isSafeInteger(record.startedAtMs) || record.startedAtMs <= 0 ||
      !Number.isSafeInteger(record.completedAtMs) || record.completedAtMs > 8640000000000000 ||
      record.completedAtMs !== record.startedAtMs + record.elapsedMs) return null;
    const day = dayNumber(record.startDayKey);
    const week = monday(day);
    const set = setFor(week);
    if (!set || record.weekKey !== dayKey(week) || istDay(record.startedAtMs) !== day ||
        record.setId !== set.id || record.passageId !== set.passages.en.id ||
        ![record.typedGraphemes, record.correctGraphemes, record.errors].every(Number.isSafeInteger) ||
        record.typedGraphemes <= 0 || record.typedGraphemes > set.passages.en.text.length ||
        record.correctGraphemes < 0 || record.correctGraphemes > record.typedGraphemes ||
        record.errors !== record.typedGraphemes - record.correctGraphemes) return null;
    return { id, week, record, score: recordScores(record) };
  }

  function showStorage(message) {
    storageMessage = message;
    for (const node of [el('storage'), el('history-notice')]) {
      node.textContent = message;
      node.hidden = !message;
    }
  }

  function readProgress() {
    const values = new Map(memory);
    try {
      for (let index = 0; index < localStorage.length; index++) {
        const key = localStorage.key(index);
        if (key?.startsWith(prefix)) values.set(key, localStorage.getItem(key));
      }
    } catch {
      if (!storageMessage) showStorage('Browser storage is unavailable. New results may stay in this tab only.');
    }
    const attempts = [];
    for (const [key, value] of values) {
      try {
        const attempt = parseRecord(JSON.parse(value), key.slice(prefix.length));
        if (attempt) attempts.push(attempt);
      } catch {
        // Ignore individual malformed or incompatible records.
      }
    }
    attempts.sort((a, b) => b.record.completedAtMs - a.record.completedAtMs || a.id.localeCompare(b.id));
    const best = new Map();
    const weeks = new Set();
    for (const attempt of attempts) {
      const key = attempt.record.durationSec + ':' + attempt.record.targetSpeed;
      if (!best.has(key) || compare(attempt, best.get(key)) < 0) best.set(key, attempt);
      weeks.add(attempt.week);
    }
    const todayWeek = monday(istDay(now()));
    let current = 0;
    let longest = 0;
    let previous;
    let streak = 0;
    for (const week of [...weeks].sort((a, b) => a - b)) {
      streak = week === previous + 7 ? streak + 1 : 1;
      if (week === todayWeek || week === todayWeek - 7) current = streak;
      longest = Math.max(longest, streak);
      previous = week;
    }
    return { attempts, best, current, longest };
  }

  function formatTime(seconds) {
    return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  }

  function statText(value) {
    return quantities.format(value);
  }

  function updateStats(stats) {
    const score = scores(stats.totalChars, stats.correctChars, stats.errors, stats.elapsedMs / 60000);
    const duration = run?.durationSec ?? readSettings().durationSec;
    el('net').textContent = statText(score.net);
    el('accuracy').textContent = score.accuracy === null ? '—' : statText(score.accuracy) + '%';
    el('count').textContent = stats.correctChars + ' / ' + stats.totalChars;
    el('errors').textContent = stats.errors;
    el('time').textContent = formatTime(Math.max(0, Math.ceil(duration - stats.elapsedMs / 1000)));
    if (!run || stats.elapsedMs >= duration * 1000) return;
    const full = stats.totalChars === stats.length;
    if (run.full !== full) {
      run.full = full;
      el('status').textContent = full
        ? 'End of passage. You can still make corrections until time is up.'
        : 'Practice in progress';
    }
  }

  function followCaret(cell) {
    if (!run || !cell) return;
    const bounds = frame.getBoundingClientRect();
    const line = cell.getBoundingClientRect();
    if (line.top < bounds.top + 5 || line.bottom > bounds.bottom - 5) {
      frame.scrollTop += line.top - bounds.top - (frame.clientHeight - line.height) / 2;
    }
  }

  function updateSchedule() {
    const week = run?.week ?? monday(istDay(now()));
    const set = setFor(week);
    el('schedule').textContent = (preview ? 'Local preview · ' : '') + weekLabel(week) +
      (set ? ' · Set ' + set.id + ' of 52' : '');
  }

  function setControls(available, active) {
    for (const group of [el('targets'), el('durations')]) group.disabled = !available || active;
    el('start').hidden = active;
    el('start').disabled = !available;
    el('restart').hidden = !active;
    input.disabled = !active;
  }

  function ready() {
    const week = monday(istDay(now()));
    visibleWeek = week;
    const set = setFor(week);
    engine.reset('', 0);
    frame.scrollTop = 0;
    const scheduled = launchWeek === null ? 'Weekly practice opens on the approved launch Monday.'
      : 'Weekly practice opens ' + dateLabel(launchWeek) + ' at 00:00 IST.';
    display.textContent = set ? set.passages.en.text : 'The weekly passage will appear here at launch.';
    el('readable').textContent = set ? set.passages.en.text : '';
    el('status').textContent = set ? 'Choose a target and duration, then start.' : scheduled;
    el('result-open').hidden = !lastResult;
    setControls(Boolean(set), false);
    updateSchedule();
  }

  function start() {
    if (!bank || run) return;
    const startedAtMs = now();
    const day = istDay(startedAtMs);
    const week = monday(day);
    const set = setFor(week);
    if (!set) {
      ready();
      return;
    }
    const passage = set.passages.en;
    run = {
      ...readSettings(), startedAtMs, week, day, setId: set.id, passageId: passage.id, full: false
    };
    lastResult = null;
    setControls(true, true);
    el('result-open').hidden = true;
    el('readable').textContent = passage.text;
    frame.scrollTop = 0;
    engine.reset(passage.text, run.durationSec);
    updateSchedule();
    el('status').textContent = 'Practice in progress';
    engine.begin();
    input.focus({ preventScroll: true });
  }

  function restart() {
    if (!run) return;
    run = null;
    ready();
    el('status').textContent = 'Attempt discarded. Start when you are ready.';
    el('start').focus();
  }

  function finish(stats) {
    if (!run) return;
    const record = {
      schemaVersion: 1, scoringVersion: 1, corpusId, language: 'en',
      weekKey: dayKey(run.week), startDayKey: dayKey(run.day), setId: run.setId, passageId: run.passageId,
      durationSec: run.durationSec, targetSpeed: run.targetSpeed, startedAtMs: run.startedAtMs,
      completedAtMs: run.startedAtMs + run.durationSec * 1000, elapsedMs: run.durationSec * 1000,
      typedGraphemes: stats.totalChars, correctGraphemes: stats.correctChars, errors: stats.errors
    };
    const id = crypto.randomUUID();
    const score = recordScores(record);
    let bestStatus = '';
    if (record.typedGraphemes) {
      const previous = readProgress().best.get(record.durationSec + ':' + record.targetSpeed);
      if (!previous) bestStatus = 'First personal best';
      else if (compareScores({ record, score }, previous) < 0) bestStatus = 'New personal best';
      const key = prefix + id;
      const value = JSON.stringify(record);
      try {
        localStorage.setItem(key, value);
      } catch {
        memory.set(key, value);
        showStorage('Browser storage could not save this result. It is available in this tab only.');
      }
    }
    lastResult = { id, record, score, bestStatus };
    run = null;
    setControls(Boolean(setFor(monday(istDay(now())))), false);
    input.disabled = true;
    updateSchedule();
    el('status').textContent = record.typedGraphemes ? 'Practice complete.' : 'Time is up. No characters to score.';
    el('result-open').hidden = false;
    el('result-open').focus();
    showResult();
    if (historyDialog.open) renderHistory();
  }

  function metricGrid(rows) {
    const grid = element('dl', null, 'we-metrics');
    for (const [label, value] of rows) {
      const tile = element('div', null);
      tile.append(element('dt', label), element('dd', String(value)));
      grid.append(tile);
    }
    return grid;
  }

  function bestLabel(attempt) {
    return attempt ? statText(attempt.score.net) + ' WPM' : '—';
  }

  function weekCount(count) {
    return count + (count === 1 ? ' week' : ' weeks');
  }

  function showModal(dialog) {
    if (!dialog.open) {
      dialog.showModal();
      dialog.querySelector('h2').focus();
    }
  }

  function renderResult() {
    const { id, record, score, bestStatus } = lastResult;
    const { best, current } = readProgress();
    const personal = best.get(record.durationSec + ':' + record.targetSpeed);
    const achieved = record.typedGraphemes > 0 && reachedTarget(record, score);
    el('result-content').replaceChildren(
      element('p', weekLabel(dayNumber(record.weekKey)) + ' · Set ' + record.setId, 'we-result-meta'),
      element('p', record.typedGraphemes
        ? (achieved ? 'Practice target achieved' : 'Practice target not reached')
        : 'No score saved for an empty attempt.', achieved ? 'we-achieved' : undefined),
      metricGrid([
        ['Net WPM', statText(score.net)], ['Gross WPM', statText(score.gross)],
        ['Accuracy', score.accuracy === null ? '—' : statText(score.accuracy) + '%'],
        ['Correct characters', record.correctGraphemes], ['Typed characters', record.typedGraphemes],
        ['Uncorrected errors', record.errors], ['Duration', record.durationSec / 60 + ' min'],
        ['Selected target', record.targetSpeed + ' WPM'], ['Current streak', weekCount(current)],
        ['Personal best', bestLabel(personal)]
      ])
    );
    if (bestStatus && personal?.id === id) el('result-content').append(element('p', bestStatus, 'we-achieved'));
  }

  function showResult() {
    if (!lastResult) return;
    renderResult();
    showModal(resultDialog);
  }

  function renderHistory() {
    const progress = readProgress();
    const recent = element('ol', null, 'we-history-list');
    for (const attempt of progress.attempts.slice(0, 12)) {
      const { record, score, week } = attempt;
      const item = element('li', null);
      item.append(element('strong', statText(score.net) + ' net WPM · ' + statText(score.accuracy) + '% accuracy'),
        element('p', dateLabel(dayNumber(record.startDayKey)) + ' IST · ' + isoWeek(week) + ' · ' +
          record.durationSec / 60 + ' min · ' + record.targetSpeed + ' WPM target · ' +
          (reachedTarget(record, score) ? 'Achieved' : 'Not reached'), 'we-result-meta'));
      recent.append(item);
    }
    const bestRows = [];
    for (const duration of [300, 600]) {
      for (const target of [30, 40]) {
        bestRows.push([duration / 60 + ' min · ' + target + ' WPM', bestLabel(progress.best.get(duration + ':' + target))]);
      }
    }
    el('history-content').replaceChildren(metricGrid([
      ['Current streak', weekCount(progress.current)],
      ['Longest streak', weekCount(progress.longest)]
    ]), element('p', 'Personal bests'), metricGrid(bestRows),
    element('p', 'Recent attempts'), recent.childElementCount ? recent : element('p', 'No completed attempts yet.'));
  }

  function clearProgress() {
    const keys = [];
    memory.clear();
    try {
      for (let index = 0; index < localStorage.length; index++) {
        const key = localStorage.key(index);
        if (key?.startsWith(prefix)) keys.push(key);
      }
      for (const key of keys) localStorage.removeItem(key);
      showStorage('Weekly progress cleared.');
    } catch {
      showStorage('Browser storage could not be fully cleared.');
    }
    clearDialog.close();
    renderHistory();
  }

  function refresh(force = false) {
    if (!bank) return;
    const current = monday(istDay(now()));
    if (current !== visibleWeek) {
      visibleWeek = current;
      if (!run && !resultDialog.open) ready();
      else {
        updateSchedule();
        if (!run) setControls(Boolean(setFor(current)), false);
      }
    } else if (!force) return;
    if (historyDialog.open) renderHistory();
    if (resultDialog.open) renderResult();
  }

  async function loadBank() {
    el('retry-load').hidden = true;
    el('status').textContent = 'Loading weekly practice…';
    try {
      const response = await fetch('passages.v1.json');
      if (!response.ok) throw new Error('Missing bank');
      const data = await response.json();
      if (!core || !validBank(data)) throw new Error('Invalid practice bank or typing engine');
      engine ??= core.create({
        input, display, mode: 'weekly-exam', finishOnPassage: false, persistPracticeResult: false,
        allowPassageEdits: true, onUpdate: updateStats, onCursor: followCaret, onFinish: finish, onReset: restart
      });
      bank = data;
      launchWeek = preview ? dayNumber(fixture) : data.launchDate === null ? null : dayNumber(data.launchDate);
      el('history-open').hidden = false;
      ready();
      readProgress();
    } catch {
      el('status').textContent = 'Weekly practice could not load. Reload the passage bank to try again.';
      el('retry-load').hidden = false;
    }
  }

  el('start').addEventListener('click', start);
  el('restart').addEventListener('click', restart);
  el('retry-load').addEventListener('click', loadBank);
  el('result-open').addEventListener('click', showResult);
  el('retry').addEventListener('click', () => {
    const { targetSpeed, durationSec } = lastResult.record;
    document.querySelector('input[name="target"][value="' + targetSpeed + '"]').checked = true;
    document.querySelector('input[name="duration"][value="' + durationSec + '"]').checked = true;
    resultDialog.close();
    start();
  });
  el('history-open').addEventListener('click', () => {
    renderHistory();
    showModal(historyDialog);
  });
  el('clear-open').addEventListener('click', () => showModal(clearDialog));
  el('clear-confirm').addEventListener('click', clearProgress);
  el('durations').addEventListener('change', ready);
  el('arena').addEventListener('click', () => {
    if (run) input.focus({ preventScroll: true });
  });
  window.addEventListener('focus', () => refresh(true));
  window.addEventListener('storage', event => {
    if (event.key === null || event.key.startsWith(prefix)) refresh(true);
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh(true);
  });
  setInterval(refresh, 15000);
  loadBank();
})();
