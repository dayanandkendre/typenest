/* Local-only daily scheduling and progress. Input and scoring use TypeNestTypingTest. */
(() => {
  'use strict';

  const seconds = 60;
  const dayMs = 86400000;
  const zone = 'Asia/Kolkata';
  const corpusId = 'daily-en-v1';
  const attemptPrefix = 'tn_daily_v1:attempt:';
  const canonical = 'https://typenest.in/daily-challenge/';
  const dateFormat = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit'
  });
  const dateLabel = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric'
  });
  const el = id => document.getElementById('dc-' + id);
  const status = el('status');
  const input = el('input');
  const instructions = el('instructions');
  const readyInstructions = instructions.textContent;
  const display = el('display');
  const passageFrame = el('passage-frame');
  const start = el('start');
  const restart = el('restart');
  const result = el('result');
  const resultButton = el('show-result');
  const historyDialog = el('progress');
  const progressFallback = new Map();
  const metricNames = ['attempts', 'correctAttempts', 'correctChars', 'totalChars', 'errors',
    'netWpm', 'accuracy', 'cpm'];
  let bank;
  let today;
  let launchDay;
  let shown;
  let running;
  let lastResult;
  let resultReturnFocus;
  let storageUnavailable = false;

  function dayNumber(iso) {
    if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return NaN;
    const ms = Date.parse(iso + 'T00:00:00Z');
    return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === iso ? ms / dayMs : NaN;
  }

  function istDate(ms) {
    const parts = Object.fromEntries(dateFormat.formatToParts(ms).map(part => [part.type, part.value]));
    return parts.year + '-' + parts.month + '-' + parts.day;
  }

  function istMidnight(day) {
    const iso = new Date(day * dayMs).toISOString().slice(0, 10);
    return Date.parse(iso + 'T00:00:00+05:30');
  }

  function getChallenge(iso) {
    const offset = dayNumber(iso) - launchDay;
    if (!Number.isInteger(offset) || offset < 0) return null;
    const index = offset % bank.passages.length;
    return { date: iso, number: index + 1, ...bank.passages[index] };
  }

  function validateBank(data) {
    if (data?.schemaVersion !== 1 || data.corpusId !== corpusId || data.zone !== zone ||
        !Number.isInteger(dayNumber(data.launchDate)) || !Array.isArray(data.passages) ||
        data.passages.length !== 365) throw new Error('Invalid challenge schedule');
    const texts = new Set();
    data.passages.forEach((passage, index) => {
      const id = 'en-' + String(index + 1).padStart(3, '0');
      if (passage?.id !== id || typeof passage.text !== 'string' ||
          !/^[!-~][ -~]+[!-~]$/.test(passage.text) || texts.has(passage.text)) {
        throw new Error('Invalid challenge passage');
      }
      texts.add(passage.text);
    });
    return data;
  }

  const core = window.TypeNestTypingTest;
  const test = core?.create({
    input, display, mode: 'daily', finishOnPassage: false, persistPracticeResult: false,
    onUpdate: updateStats, onFinish: finishRound, onReset: resetRound,
    onCursor(cursor) {
      if (!running || !cursor) return;
      const frame = passageFrame.getBoundingClientRect();
      const line = cursor.getBoundingClientRect();
      const top = frame.top + passageFrame.clientTop;
      const height = passageFrame.clientHeight;
      if (line.bottom > top + height - 8 || line.top < top + 8) {
        const rowHeight = Number.parseFloat(getComputedStyle(display).lineHeight);
        const characterTop = line.top - top + passageFrame.scrollTop;
        const middle = (height - line.height) / 2;
        passageFrame.scrollTop = Math.round((characterTop - middle) / rowHeight) * rowHeight;
      }
    }
  });

  function updateStats(stats) {
    el('seconds').textContent = Math.ceil((seconds * 1000 - stats.elapsedMs) / 1000) + 's';
    el('accuracy').textContent = stats.attempts ? stats.accuracy + '%' : '—';
    for (const key of ['netWpm', 'correctChars', 'totalChars', 'errors']) {
      el(key).textContent = stats[key];
    }
    if (running && stats.totalChars === stats.length && stats.elapsedMs < seconds * 1000 && !running.sealed) {
      running.sealed = true;
      status.textContent = 'Passage complete. Your result will appear when the minute ends.';
    }
  }

  function updateCountdown(now) {
    if (!bank) return;
    const day = dayNumber(today);
    const next = Math.max(launchDay, day + 1);
    const left = Math.max(0, Math.ceil((istMidnight(next) - now) / 1000));
    const parts = [Math.floor(left / 3600), Math.floor(left / 60) % 60, left % 60];
    el('countdown').textContent = (day < launchDay ? 'Opens in ' : 'Next challenge in ') +
      parts.map(value => String(value).padStart(2, '0')).join(':');
  }

  function showChallenge(challenge) {
    shown = challenge;
    el('number').textContent = 'Challenge ' + challenge.number + ' of 365';
    el('readable').textContent = challenge.text;
    setPlayable(true);
    test.reset(challenge.text, seconds);
    passageFrame.scrollTop = 0;
    passageFrame.tabIndex = 0;
    instructions.textContent = readyInstructions;
    input.disabled = true;
    start.disabled = false;
    restart.disabled = true;
  }

  function setPlayable(available) {
    for (const id of ['stats', 'actions', 'play']) el(id).hidden = !available;
  }

  function tick() {
    const now = Date.now();
    const date = istDate(now);
    if (date !== today) {
      today = date;
      el('date').dateTime = date;
      el('date').textContent = dateLabel.format(dayNumber(date) * dayMs) + ' IST';
      if (running && !running.sealed && running.challenge.date !== today) {
        status.textContent = 'Finish this passage, then select Start to play the new challenge.';
      }
      if (bank) renderProgress();
    }
    updateCountdown(now);
    if (!bank || running || shown?.date === today) return;
    const challenge = getChallenge(today);
    if (challenge) {
      showChallenge(challenge);
      status.textContent = 'Ready to start.';
    } else {
      shown = null;
      setPlayable(false);
      el('number').textContent = '';
      status.textContent = 'The first challenge is scheduled for ' + dateLabel.format(launchDay * dayMs) + ' IST.';
    }
  }

  function beginRound() {
    if (running) return;
    tick();
    if (!shown) return;
    running = { challenge: shown, sealed: false };
    lastResult = null;
    resultButton.hidden = true;
    el('rules').open = false;
    if (result.open) {
      resultReturnFocus = null;
      result.close();
    }
    test.reset(shown.text, seconds);
    test.begin();
    input.disabled = false;
    passageFrame.tabIndex = -1;
    start.disabled = true;
    restart.disabled = false;
    passageFrame.scrollTop = 0;
    status.textContent = 'Challenge started.';
    instructions.textContent = 'Type the highlighted passage. Select Restart or press Escape to start over.';
    input.focus({ preventScroll: true });
  }

  function resetRound() {
    if (!running) return;
    const previous = running.challenge;
    running = null;
    const date = istDate(Date.now());
    // Cancel the underlying timer even if the system clock moved before launch.
    showChallenge(getChallenge(date) || previous);
    status.textContent = 'Attempt cleared. Select Start for a new minute.';
    start.focus();
    tick();
    renderProgress();
  }

  function finishRound(stats) {
    const challenge = running.challenge;
    const focused = document.activeElement;
    running = null;
    input.disabled = true;
    passageFrame.tabIndex = 0;
    start.disabled = false;
    restart.disabled = true;
    status.textContent = 'Time is up.';
    instructions.textContent = readyInstructions;
    el('copy').hidden = true;
    el('share-status').textContent = '';
    let attemptKey;
    if (stats.totalChars) {
      lastResult = {
        version: 1, corpusId, date: challenge.date, passageId: challenge.id,
        completedAt: Date.now(), elapsedMs: stats.elapsedMs
      };
      for (const key of metricNames) lastResult[key] = stats[key];
      attemptKey = saveAttempt(lastResult);
    }
    tick();
    renderResult(challenge, stats, renderProgress(attemptKey));
    resultButton.hidden = false;
    // Keep the history dialog open if the minute ends while someone is reading it.
    if (!historyDialog.open) {
      showResult(focused === input || focused === restart || focused === document.body ? start : focused);
    }
  }

  function renderResult(challenge, stats, progress) {
    const eligible = Boolean(lastResult);
    el('result-title').textContent = eligible ? 'Challenge Completed!' : 'Time’s up';
    el('result-number').textContent = 'Challenge ' + challenge.number;
    const date = el('result-date');
    date.dateTime = challenge.date;
    date.textContent = dateLabel.format(dayNumber(challenge.date) * dayMs) + ' IST';
    el('result-trophy').hidden = !eligible;
    el('result-dashboard').hidden = !eligible;
    el('result-empty').hidden = eligible;
    el('share').hidden = !eligible;
    if (!eligible) return;

    el('result-wpm').textContent = stats.netWpm;
    el('result-accuracy').textContent = stats.accuracy + '%';
    el('result-arc').setAttribute('stroke-dasharray', stats.accuracy + ' 100');
    el('result-correct').textContent = stats.correctChars;
    el('result-typed').textContent = stats.totalChars;
    el('result-errors').textContent = stats.errors;
    el('result-cpm').textContent = stats.cpm;
    el('result-duration').textContent = stats.elapsedMs / 1000 + ' s';
    el('result-streak').textContent = progress.currentStreak;
    el('result-best').textContent = progress.best ? scoreLabel(progress.best) : '—';
    el('result-new-best').hidden = storageUnavailable || !progress.previousBest ||
      comparePerformance(lastResult, progress.previousBest) >= 0;
    el('result-tip').textContent = resultTip(stats);
  }

  function resultTip({ accuracy, netWpm }) {
    if (accuracy < 90) {
      return netWpm >= 40 ? 'Ease off the pace and focus on clean keystrokes.' :
        'Slow down on tricky words and aim for cleaner keystrokes.';
    }
    if (netWpm < 30) return 'Keep your accuracy steady as you build speed one phrase at a time.';
    if (accuracy < 97) return 'Keep your pace steady and practise the words you mistyped.';
    return 'Keep this rhythm and look one word ahead as you type.';
  }

  function showResult(returnFocus) {
    resultReturnFocus = returnFocus;
    result.showModal();
    result.scrollTop = 0;
    el('result-title').focus({ preventScroll: true });
  }

  function saveAttempt(record) {
    const id = typeof crypto.randomUUID === 'function' ? crypto.randomUUID() :
      Array.from(crypto.getRandomValues(new Uint32Array(4)), part => part.toString(16).padStart(8, '0')).join('');
    const key = attemptPrefix + id;
    try {
      localStorage.setItem(key, JSON.stringify(record));
    } catch {
      storageUnavailable = true;
      progressFallback.set(key, record);
    }
    return key;
  }

  function validAttempt(record) {
    if (record?.version !== 1 || record.corpusId !== corpusId || record.elapsedMs !== seconds * 1000 ||
        !Number.isSafeInteger(record.completedAt) || record.completedAt <= 0 || record.date > today ||
        !metricNames.every(key => Number.isSafeInteger(record[key]) && record[key] >= 0)) return false;
    const challenge = getChallenge(record.date);
    if (!challenge || record.passageId !== challenge.id || !record.totalChars ||
        record.totalChars > challenge.text.length || record.totalChars > record.attempts ||
        record.correctChars + record.errors !== record.totalChars ||
        record.correctAttempts > record.attempts) return false;
    const expected = core.scores(record.attempts, record.correctAttempts, record.errors, record.elapsedMs);
    return ['netWpm', 'accuracy', 'cpm'].every(key => record[key] === expected[key]);
  }

  function readAttempts() {
    const records = new Map(progressFallback);
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key?.startsWith(attemptPrefix)) continue;
        try {
          records.set(key, JSON.parse(localStorage.getItem(key)));
        } catch {
          // A malformed entry does not affect the other days.
        }
      }
    } catch {
      storageUnavailable = true;
    }
    el('storage').hidden = !storageUnavailable;
    return [...records].filter(([, record]) => validAttempt(record));
  }

  function comparePerformance(a, b) {
    return b.netWpm - a.netWpm || b.accuracy - a.accuracy ||
      b.correctChars - a.correctChars;
  }

  function orderScores(a, b) {
    return comparePerformance(a, b) || a.completedAt - b.completedAt;
  }

  function scoreLabel(record) {
    return record.netWpm + ' WPM · ' + record.accuracy + '% accuracy';
  }

  function renderProgress(attemptKey) {
    if (!bank) return;
    const byDate = new Map();
    const attempts = readAttempts().sort(([, a], [, b]) => orderScores(a, b));
    const best = attempts[0]?.[1];
    for (const [, record] of attempts) {
      if (!byDate.has(record.date)) byDate.set(record.date, record);
    }
    const dates = [...byDate.keys()].sort();
    let streak = 0;
    let longest = 0;
    let previous = -Infinity;
    for (const date of dates) {
      const day = dayNumber(date);
      streak = day === previous + 1 ? streak + 1 : 1;
      longest = Math.max(longest, streak);
      previous = day;
    }
    const current = dayNumber(today) - previous <= 1 ? streak : 0;
    const currentStreak = current + (current === 1 ? ' day' : ' days');
    el('streak').textContent = currentStreak;
    el('longest').textContent = longest + (longest === 1 ? ' day' : ' days');
    el('completed').textContent = dates.length;
    el('today-best').textContent = byDate.has(today) ? scoreLabel(byDate.get(today)) : '—';
    el('all-best').textContent = best ? scoreLabel(best) : '—';
    el('no-history').hidden = dates.length > 0;
    el('history').replaceChildren(...dates.slice(-7).reverse().map(date => {
      const item = document.createElement('li');
      const label = document.createElement('time');
      const score = document.createElement('span');
      label.dateTime = date;
      label.textContent = dateLabel.format(dayNumber(date) * dayMs) + ' IST';
      score.textContent = scoreLabel(byDate.get(date));
      item.append(label, score);
      return item;
    }));
    return { currentStreak, best, previousBest: attempts.find(([key]) => key !== attemptKey)?.[1] };
  }

  async function share() {
    const record = lastResult;
    if (!record) return;
    const date = dateLabel.format(dayNumber(record.date) * dayMs);
    const summary = 'TypeNest Daily Challenge · ' + date + ' IST · ' + scoreLabel(record) + ' · 60s';
    const copy = summary + '\n' + canonical;
    el('share-status').textContent = '';
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ text: summary, url: canonical });
        return;
      } catch (error) {
        if (error?.name === 'AbortError') return;
      }
    }
    if (lastResult !== record) return;
    try {
      await navigator.clipboard.writeText(copy);
      if (lastResult === record) el('share-status').textContent = 'Result copied to the clipboard.';
    } catch {
      if (lastResult !== record) return;
      el('copy').hidden = false;
      const field = el('share-text');
      field.value = copy;
      field.focus();
      field.select();
    }
  }

  async function load() {
    const retry = el('retry');
    const restoreFocus = document.activeElement === retry;
    retry.disabled = true;
    status.textContent = 'Loading the daily passage…';
    try {
      if (!test) throw new Error('Typing engine unavailable');
      const response = await fetch('./paragraphs.v1.json');
      if (!response.ok) throw new Error('Passage request failed');
      bank = validateBank(await response.json());
      launchDay = dayNumber(bank.launchDate);
      retry.hidden = true;
      tick();
      renderProgress();
      if (restoreFocus) (shown ? start : document.getElementById('challenge')).focus();
    } catch {
      status.textContent = test ? 'The daily passage could not load. Retry to fetch it again.' :
        'The typing engine could not load. Reload this page to try again.';
      retry.hidden = !test;
      retry.disabled = false;
    }
  }

  start.addEventListener('click', beginRound);
  passageFrame.addEventListener('click', () => {
    if (running) input.focus({ preventScroll: true });
  });
  restart.addEventListener('click', resetRound);
  resultButton.addEventListener('click', () => showResult(resultButton));
  result.addEventListener('close', () => {
    resultReturnFocus?.focus({ preventScroll: true });
    resultReturnFocus = null;
  });
  el('play-again').addEventListener('click', beginRound);
  el('show-history').addEventListener('click', () => {
    renderProgress();
    historyDialog.showModal();
    el('progress-title').focus({ preventScroll: true });
  });
  el('retry').addEventListener('click', load);
  el('share').addEventListener('click', share);
  window.addEventListener('storage', event => {
    if (event.key === null || event.key.startsWith(attemptPrefix)) renderProgress();
  });
  window.addEventListener('focus', () => {
    tick();
    renderProgress();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) tick();
  });
  setInterval(tick, 1000);
  load();
})();
