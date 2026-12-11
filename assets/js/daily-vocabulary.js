/* Guest Daily Vocabulary Challenge. */
(() => {
  'use strict';

  const dayMs = 86400000;
  const corpusId = 'daily-vocab-en-mr-v1';
  const timeZone = 'Asia/Kolkata';
  const prefix = 'tn_daily_vocab_v1:';
  const fixture = '2027-01-01';
  const params = new URLSearchParams(location.search);
  const preview = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) &&
    params.get('preview') === fixture;
  const civilFormat = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit'
  });
  const timestampFormat = new Intl.DateTimeFormat('en-IN', {
    timeZone, dateStyle: 'medium'
  });
  const encoder = new TextEncoder();
  const positions = ['noun', 'verb', 'adjective', 'adverb', 'pronoun', 'preposition',
    'conjunction', 'interjection', 'determiner', 'numeral'];
  const modes = ['spelling', 'sentence'];
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const fallback = new Map();

  const byId = id => document.getElementById(id);
  const content = byId('content');
  const introduction = [...content.children].slice(0, 3);
  const actions = byId('actions');
  const input = byId('typing-input');
  const resultDialog = byId('result');
  const progressDialog = byId('progress');
  let bank;
  let launchDay;
  let shownDay;
  let wordsById;
  let stage = 'loading';
  let attempt;
  let revision;
  let prompt;
  let progress;
  let summary;
  let voices = [];
  let utterance;

  function element(tag, text, attributes = {}) {
    const node = document.createElement(tag);
    if (text !== null) node.textContent = text;
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    return node;
  }

  function button(text, run, secondary = false) {
    const node = element('button', text, { type: 'button' });
    if (secondary) node.className = 'secondary';
    node.addEventListener('click', run);
    return node;
  }

  function heading(text, id = 'stage-heading') {
    return element('h2', text, { id, tabindex: '-1' });
  }

  function announce(text) {
    byId('announcement').textContent = text;
  }

  function setActions(...buttons) {
    actions.replaceChildren(...buttons);
    actions.hidden = !buttons.length;
    updateKeyboardHint();
  }

  function primaryAction() {
    if (!['ready', 'learn', 'typing', 'quiz', 'revision-quiz', 'revision-typing'].includes(stage)) return null;
    return [...actions.querySelectorAll('button:not(.secondary):not(:disabled)')].at(-1) || null;
  }

  function updateKeyboardHint() {
    const hint = byId('keyboard-hint');
    if (!hint) return;
    const action = primaryAction();
    hint.hidden = !action;
    hint.textContent = action ? 'Enter ↵ · ' + action.textContent : '';
  }

  // Capture before the typing core so Enter cannot insert a newline or skip a prompt.
  document.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229 ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const target = event.target;
    if (!(target instanceof Element) || document.querySelector('dialog[open]')) return;
    if (!target.closest('#stage') && target !== document.body) return;
    if (target.closest('a, summary, [contenteditable="true"]')) return;
    if (target.closest('button')) {
      if (event.repeat) event.preventDefault();
      return; // Preserve native activation of explicitly focused buttons.
    }
    if (target.matches('input:not([type="radio"]), select, textarea:not(#typing-input)')) return;
    const action = primaryAction();
    if (target === input || action) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat && action) action.click();
    }
  }, true);

  function showStage(next, ...nodes) {
    stage = next;
    content.replaceChildren(...nodes);
    setActions();
    byId('typing').hidden = !['typing', 'revision-typing'].includes(next);
    [...byId('stages').children].forEach((item, index) => {
      if (['learn', 'typing', 'quiz'][index] === next) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    });
  }

  function focusHeading() {
    byId('stage-heading')?.focus();
  }

  function dayNumber(key) {
    if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return NaN;
    const [year, month, day] = key.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (year < 100) date.setUTCFullYear(year, month - 1, day);
    return year && date.toISOString().slice(0, 10) === key ? date.getTime() / dayMs : NaN;
  }

  function dayKey(day) {
    return new Date(day * dayMs).toISOString().slice(0, 10);
  }

  function istDay(timestamp) {
    const parts = Object.fromEntries(civilFormat.formatToParts(timestamp).map(({ type, value }) => [type, value]));
    return dayNumber(parts.year + '-' + parts.month + '-' + parts.day);
  }

  function currentDay() {
    // The default localhost preview stays on the fixture; clock=live exercises IST rollover.
    return preview && params.get('clock') !== 'live' ? dayNumber(fixture) : istDay(Date.now());
  }

  function setFor(day) {
    return launchDay !== null && day >= launchDay ? bank.sets[(day - launchDay) % 365] : null;
  }

  function exactFields(value, ...keys) {
    return value !== null && typeof value === 'object' && !Array.isArray(value) &&
      Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
  }

  function plain(text, limit) {
    return typeof text === 'string' && text.length > 0 && Array.from(text).length <= limit &&
      text === text.trim().normalize('NFC') && !/[<>\[\]{}]| {2}|\p{Cc}|(?![\u200c\u200d])\p{Cf}|[^\S ]/u.test(text);
  }

  function bilingual(value, enLimit, mrLimit) {
    return exactFields(value, 'en', 'mr') && plain(value.en, enLimit) && plain(value.mr, mrLimit) &&
      /\p{Script=Devanagari}/u.test(value.mr);
  }

  function relations(values) {
    return Array.isArray(values) && values.length <= 3 &&
      values.every(value => plain(value, 48) && /^[A-Za-z]+(?:[ '-][A-Za-z]+)*$/.test(value));
  }

  function normalizedLabel(text) {
    return text.normalize('NFC').trim().replace(/\s+/gu, ' ').replace(/[.!?।…]+$/u, '').trim().toLowerCase();
  }

  function optionLabel(question, word) {
    return question.marathiAnswer ? word.meaning.mr : word.headword;
  }

  function validateBank(data) {
    if (!exactFields(data, 'schemaVersion', 'corpusId', 'timeZone', 'launchDate', 'sets') ||
        data.schemaVersion !== 1 || data.corpusId !== corpusId || data.timeZone !== timeZone ||
        (data.launchDate !== null && !Number.isInteger(dayNumber(data.launchDate))) ||
        !Array.isArray(data.sets) || data.sets.length !== 365) return false;
    const seen = new Set();
    return data.sets.every((set, index) => {
      if (!exactFields(set, 'id', 'words') || set.id !== index + 1 ||
          !Array.isArray(set.words) || set.words.length !== 5) return false;
      const valid = set.words.every((word, position) => {
        const id = 'dv-' + String(index * 5 + position + 1).padStart(4, '0');
        if (!exactFields(word, 'id', 'headword', 'partOfSpeech', 'meaning', 'example', 'synonyms', 'antonyms') ||
            word.id !== id || !plain(word.headword, 32) || word.headword.length < 2 ||
            !/^[a-z]+(?:-[a-z]+)*$/.test(word.headword) || seen.has(word.headword) ||
            !positions.includes(word.partOfSpeech) || !bilingual(word.meaning, 120, 160) ||
            !bilingual(word.example, 150, 190) || !/^[\x20-\x7e]+$/.test(word.example.en) ||
            !relations(word.synonyms) || !relations(word.antonyms)) return false;
        const occurrences = word.example.en.match(new RegExp('\\b' + word.headword + '\\b', 'gi'));
        const related = [...word.synonyms, ...word.antonyms].map(normalizedLabel);
        seen.add(word.headword);
        return occurrences?.length === 1 && new Set(related).size === related.length;
      });
      return valid && new Set(set.words.map(word => normalizedLabel(word.meaning.mr))).size === 5;
    });
  }

  function fnv1a(key) {
    let hash = 0x811c9dc5;
    for (const byte of encoder.encode(key)) hash = Math.imul(hash ^ byte, 0x01000193);
    return hash >>> 0;
  }

  function hashOrder(items, idOf, key) {
    return items.map(item => {
      const id = idOf(item);
      return { item, id, hash: fnv1a(key + '|' + id) };
    }).sort((a, b) => a.hash - b.hash || (a.id < b.id ? -1 : Number(a.id > b.id)))
      .map(entry => entry.item);
  }

  function makeQuiz(set, key) {
    const base = corpusId + '|' + key;
    const idOf = word => word.id;
    const questions = set.words.map((word, position) => {
      const distractors = hashOrder(set.words.filter(other => other.id !== word.id), idOf,
        base + '|d|' + word.id).slice(0, 3);
      return {
        word, position, marathiAnswer: position % 2 === 0,
        options: hashOrder([word, ...distractors], idOf, base + '|o|' + word.id)
      };
    });
    return hashOrder(questions, question => question.word.id, base + '|q');
  }

  function validQuiz(questions, set) {
    const ids = new Set(set.words.map(word => word.id));
    return questions.length === 5 && new Set(questions.map(question => question.word.id)).size === 5 &&
      questions.every(question => {
        const options = question.options.map(word => word.id);
        return ids.has(question.word.id) && options.length === 4 && new Set(options).size === 4 &&
          options.every(id => ids.has(id)) && options.includes(question.word.id) &&
          new Set(question.options.map(word => normalizedLabel(optionLabel(question, word)))).size === 4;
      });
  }

  function targetFor(word, mode) {
    return mode === 'spelling' ? word.headword : word.example.en;
  }

  function validPrompt(item, length) {
    return exactFields(item, 'attempts', 'correctAttempts', 'errors', 'elapsedMs') &&
      [item.attempts, item.correctAttempts, item.errors].every(Number.isSafeInteger) &&
      item.attempts >= length && item.correctAttempts >= 0 && item.correctAttempts <= item.attempts &&
      item.errors >= 0 && item.errors <= length && Number.isFinite(item.elapsedMs) && item.elapsedMs >= 0;
  }

  function validTimestamp(value) {
    return Number.isSafeInteger(value) && value > 0 && value <= 8640000000000000;
  }

  function parseAttempt(record, id) {
    if (!exactFields(record, 'schemaVersion', 'corpusId', 'dayKey', 'setId', 'completedAtMs', 'practice', 'quizAnswers') ||
        record.schemaVersion !== 1 || record.corpusId !== corpusId || !validTimestamp(record.completedAtMs)) return null;
    const day = dayNumber(record.dayKey);
    const set = setFor(day);
    if (!set || record.setId !== set.id || !Array.isArray(record.practice) || record.practice.length !== 5 ||
        !Array.isArray(record.quizAnswers) || record.quizAnswers.length !== 5) return null;
    const quiz = makeQuiz(set, record.dayKey);
    if (!validQuiz(quiz, set) || !quiz.every(question => question.options.some(word =>
      word.id === record.quizAnswers[question.position]))) return null;
    const totals = { attempts: 0, correctAttempts: 0, errors: 0, elapsedMs: 0, typed: 0 };
    const learned = [];
    const mistakes = [];
    let points = 0;
    for (const [index, word] of set.words.entries()) {
      const entry = record.practice[index];
      if (!exactFields(entry, 'wordId', ...modes) || entry.wordId !== word.id) return null;
      const correct = record.quizAnswers[index] === word.id;
      points += Number(correct);
      if (correct) learned.push(word.id);
      let dirty = !correct;
      for (const mode of modes) {
        const stats = entry[mode];
        const length = targetFor(word, mode).length;
        if (!validPrompt(stats, length)) return null;
        dirty ||= stats.errors > 0 || stats.correctAttempts < stats.attempts;
        for (const field of ['attempts', 'correctAttempts', 'errors', 'elapsedMs']) totals[field] += stats[field];
        totals.typed += length;
      }
      if (dirty) mistakes.push(word.id);
    }
    if (!Number.isSafeInteger(totals.attempts) || !Number.isFinite(totals.elapsedMs)) return null;
    const { attempts, correctAttempts, errors, elapsedMs } = totals;
    return {
      id, record, day, points, learned, mistakes, ...totals,
      ...window.TypeNestTypingTest.scores(attempts, correctAttempts, errors, elapsedMs)
    };
  }

  function storageUnavailable() {
    byId('storage-notice').hidden = false;
  }

  function readRecords() {
    const records = new Map();
    try {
      for (let index = 0; index < localStorage.length; index++) {
        const key = localStorage.key(index);
        if (key?.startsWith(prefix)) records.set(key, localStorage.getItem(key));
      }
    } catch {
      storageUnavailable();
    }
    for (const [key, value] of fallback) records.set(key, value);
    const attempts = new Map();
    const reviews = [];
    for (const [key, value] of records) {
      const [kind, id, extra] = key.slice(prefix.length).split(':');
      if (extra !== undefined || !uuidPattern.test(id)) continue;
      try {
        const record = JSON.parse(value);
        if (kind === 'attempt') {
          const parsed = parseAttempt(record, id);
          if (parsed) attempts.set(id, parsed);
        }
        if (kind === 'review') reviews.push(record);
      } catch {
        // Discard corrupt records individually.
      }
    }
    return { attempts, reviews };
  }

  function saveRecord(kind, record) {
    const id = crypto.randomUUID();
    const key = prefix + kind + ':' + id;
    const value = JSON.stringify(record);
    try {
      localStorage.setItem(key, value);
    } catch {
      fallback.set(key, value);
      storageUnavailable();
    }
    return id;
  }

  function rank(a, b) {
    const accuracy = BigInt(b.correctAttempts) * BigInt(a.attempts) -
      BigInt(a.correctAttempts) * BigInt(b.attempts);
    return b.points - a.points || Math.sign(Number(accuracy)) || a.errors - b.errors;
  }

  function refreshProgress() {
    const { attempts, reviews } = readRecords();
    const results = [...attempts.values()].sort((a, b) => rank(a, b) ||
      a.record.completedAtMs - b.record.completedAtMs || a.id.localeCompare(b.id));
    const learned = new Map();
    const open = new Map();
    for (const attempt of results) {
      for (const wordId of attempt.learned) {
        if (!learned.has(wordId)) learned.set(wordId, new Set());
        learned.get(wordId).add(attempt.record.dayKey);
      }
      for (const wordId of attempt.mistakes) {
        if (!open.has(wordId)) open.set(wordId, new Set());
        open.get(wordId).add(attempt.id);
      }
    }
    for (const review of reviews) {
      if (!exactFields(review, 'schemaVersion', 'corpusId', 'wordId', 'reviewedAtMs', 'resolvedAttemptIds') ||
          review.schemaVersion !== 1 || review.corpusId !== corpusId || !wordsById.has(review.wordId) ||
          !validTimestamp(review.reviewedAtMs) || !Array.isArray(review.resolvedAttemptIds) ||
          !review.resolvedAttemptIds.length || new Set(review.resolvedAttemptIds).size !== review.resolvedAttemptIds.length ||
          !review.resolvedAttemptIds.every(id => typeof id === 'string' && uuidPattern.test(id) &&
            attempts.get(id)?.mistakes.includes(review.wordId))) continue;
      const pending = open.get(review.wordId);
      for (const id of review.resolvedAttemptIds) pending.delete(id);
      // Keep empty sets until all events are applied, including overlapping reviews from other tabs.
    }
    for (const [id, pending] of open) if (!pending.size) open.delete(id);
    const today = currentDay();
    const days = [...new Set(results.map(item => item.day))].sort((a, b) => a - b);
    let longest = 0;
    let run = 0;
    let streak = 0;
    let previous;
    for (const day of days) {
      run = day === previous + 1 ? run + 1 : 1;
      previous = day;
      longest = Math.max(longest, run);
      if (day === today || day === today - 1) streak = run;
    }
    progress = { best: results[0], streak, longest, days: days.length, learned, open, attempts };
  }

  function displayDay(key) {
    return timestampFormat.format(dayNumber(key) * dayMs);
  }

  function updateSchedule() {
    const today = currentDay();
    const pinned = attempt?.pin;
    const set = setFor(today);
    let label = 'Daily sets follow Indian Standard Time';
    if (pinned) label = displayDay(pinned.dayKey) + ' IST · Set ' + pinned.setId;
    else if (set) label = displayDay(dayKey(today)) + ' IST · Set ' + set.id;
    else if (launchDay !== null) label = 'Opens ' + displayDay(dayKey(launchDay)) + ' IST';
    byId('schedule').textContent = (preview ? 'Local preview · ' : '') + label;
  }

  function showReady() {
    const available = setFor(currentDay());
    showStage('ready', heading(available ? 'Five English words each day' : 'Challenge opens soon'),
      ...introduction.slice(1));
    if (available) setActions(button('Start learning', startAttempt));
    else content.append(element('p', 'While you wait, explore the Vocabulary practice levels.'));
    updateSchedule();
  }

  function updateCalendar(force = false) {
    if (!bank) return;
    const today = currentDay();
    const changed = today !== shownDay;
    if (!force && !changed) return;
    shownDay = today;
    refreshProgress();
    updateSchedule();
    if (stage === 'ready' && changed) {
      const startFocused = actions.contains(document.activeElement);
      showReady();
      if (startFocused) (actions.querySelector('button') || byId('stage-heading')).focus();
    }
    if (progressDialog.open) {
      const body = byId('progress-content');
      const focused = document.activeElement;
      const previous = focused.textContent;
      renderProgress();
      if (focused.matches('button, summary, h2')) {
        const replacement = [...body.querySelectorAll('button, summary, h2')].find(node =>
          node.textContent === previous && !node.disabled);
        (replacement || body.querySelector('h2')).focus();
      }
    }
  }

  function showError(text) {
    showStage('error', heading('Daily vocabulary unavailable'), element('p', text, { role: 'alert' }));
    setActions(button('Retry', loadBank));
  }

  async function loadBank() {
    showStage('loading', heading('Loading daily vocabulary…'));
    byId('progress-open').hidden = true;
    try {
      const response = await fetch('words.v1.json');
      if (!response.ok) throw new Error('Missing bank');
      const data = await response.json();
      if (!validateBank(data) || !window.TypeNestTypingTest) throw new Error('Invalid bank or core');
      const anchor = preview ? dayNumber(fixture) : data.launchDate === null ? null : dayNumber(data.launchDate);
      const quizAnchor = anchor ?? dayNumber(fixture);
      if (!data.sets.every((set, index) => validQuiz(makeQuiz(set, dayKey(quizAnchor + index)), set))) {
        throw new Error('Invalid quiz');
      }
      bank = data;
      launchDay = anchor;
      wordsById = new Map(data.sets.flatMap(set => set.words.map(word => [word.id, { word, set }])));
      byId('progress-open').hidden = false;
      updateCalendar(true);
      showReady();
    } catch {
      bank = null;
      showError('The word bank could not be loaded or checked. Try again to reload the challenge.');
    }
  }

  function startAttempt() {
    const day = currentDay();
    const set = setFor(day);
    if (!set) {
      showReady();
      return;
    }
    const key = dayKey(day);
    const quiz = makeQuiz(set, key);
    if (!validQuiz(quiz, set)) {
      showError('This daily set could not be loaded. Try again to reload the challenge.');
      return;
    }
    attempt = {
      pin: Object.freeze({ corpusId, dayKey: key, setId: set.id }),
      words: Object.freeze([...set.words]),
      wordIds: Object.freeze(set.words.map(word => word.id)),
      visited: new Set(),
      practice: set.words.map(word => ({ wordId: word.id })),
      quiz, answers: new Map()
    };
    revision = null;
    updateCalendar(true);
    showLearn(0);
  }

  function speechVoice() {
    const english = voices.filter(voice => voice.localService && /^en(?:[-_]|$)/i.test(voice.lang));
    return english.find(voice => /^en[-_]in$/i.test(voice.lang)) || english[0];
  }

  function pronounce(word, feedback) {
    const voice = speechVoice();
    if (!voice) {
      feedback.textContent = 'No installed English voice is available yet.';
      return;
    }
    try {
      window.speechSynthesis.cancel();
      utterance = new SpeechSynthesisUtterance(word.headword);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.onerror = () => { feedback.textContent = 'Pronunciation is unavailable on this device.'; };
      utterance.onstart = () => { feedback.textContent = ''; };
      window.speechSynthesis.speak(utterance);
    } catch {
      feedback.textContent = 'Pronunciation is unavailable on this device.';
    }
  }

  function pronunciationSupported() {
    return 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  }

  function bilingualBlock(label, value) {
    const block = element('section', null, { class: 'bilingual' });
    block.append(element('h3', label), element('p', value.en), element('p', value.mr, { lang: 'mr' }));
    return block;
  }

  function showLearn(index) {
    const word = attempt.words[index];
    attempt.visited.add(index);
    const top = element('div', null, { class: 'card-heading' });
    const feedback = element('p', '', { role: 'status', class: 'meta' });
    top.append(heading(word.headword));
    if (pronunciationSupported()) top.append(button('Pronounce', () => pronounce(word, feedback), true));
    showStage('learn', element('p', 'Word ' + (index + 1) + ' of 5 · ' + word.partOfSpeech, { class: 'meta' }),
      top, bilingualBlock('Meaning', word.meaning), bilingualBlock('Example', word.example), feedback);
    if (word.synonyms.length || word.antonyms.length) {
      const details = element('details', null);
      details.append(element('summary', 'Related words'));
      if (word.synonyms.length) details.append(element('p', 'Synonyms · ' + word.synonyms.join(', ')));
      if (word.antonyms.length) details.append(element('p', 'Antonyms · ' + word.antonyms.join(', ')));
      content.append(details);
    }
    const previous = button('Previous', () => showLearn(index - 1), true);
    previous.disabled = index === 0;
    const next = button('Next word', () => showLearn(index + 1));
    next.disabled = index === 4;
    if (attempt.visited.size === 5) setActions(previous, next, button('Continue to typing', () => showTyping(0)));
    else setActions(previous, next);
    focusHeading();
  }

  function typingCore() {
    return window.TypeNestTypingTest.create({
      input, display: byId('typing-display'), mode: 'daily-vocabulary',
      finishOnPassage: true, persistPracticeResult: false,
      onUpdate() {},
      onReset() {
        // A completed prompt stays committed when Escape is pressed.
        if (!prompt?.stats && !byId('typing').hidden) resetPrompt();
      },
      onFinish({ attempts, correctAttempts, errors, elapsedMs }) {
        prompt.stats = { attempts, correctAttempts, errors, elapsedMs };
        const clean = attempts === correctAttempts && errors === 0;
        const message = errors ? 'Complete · ' + errors + ' remaining character errors.' :
          clean ? 'Complete · All characters correct.' : 'Complete · Corrections recorded.';
        byId('typing-feedback').textContent = message;
        announce(message);
        prompt.onFinish(clean);
      }
    });
  }

  let core;
  function resetPrompt() {
    prompt.stats = null;
    byId('typing-feedback').textContent = '';
    byId('typing-target').textContent = prompt.target;
    core ??= typingCore();
    core.reset(prompt.target, 0);
  }

  function showTyping(index) {
    const position = Math.floor(index / 2);
    const mode = modes[index % 2];
    showStage('typing', element('p', 'Prompt ' + (index + 1) + ' of 10', { class: 'meta' }),
      heading(mode === 'spelling' ? 'Type the spelling' : 'Type the sentence'));
    const next = button(index === 9 ? 'Continue to quiz' : 'Next prompt', () => {
      if (!prompt.stats) return;
      attempt.practice[position][mode] = prompt.stats;
      if (index === 9) showQuiz(0);
      else showTyping(index + 1);
    });
    next.disabled = true;
    setActions(next);
    prompt = { target: targetFor(attempt.words[position], mode), onFinish: () => { next.disabled = false; updateKeyboardHint(); } };
    resetPrompt();
    input.focus();
    announce((mode === 'spelling' ? 'Spelling' : 'Sentence') + ' prompt ' + (index + 1) + ' of 10.');
  }

  function questionForm(question, submitAnswer) {
    const field = element('fieldset', null);
    const legend = element('legend', question.marathiAnswer ? 'Choose the Marathi meaning of ' : 'Choose the English word for ');
    legend.append(element('strong', question.marathiAnswer ? question.word.headword : question.word.meaning.mr,
      { lang: question.marathiAnswer ? 'en' : 'mr' }));
    const options = element('div', null, { class: 'options' });
    const labels = new Map();
    for (const option of question.options) {
      const label = element('label', null, { class: 'option' });
      const radio = element('input', null, { type: 'radio', name: 'answer', value: option.id });
      label.append(radio, element('span', optionLabel(question, option), { lang: question.marathiAnswer ? 'mr' : 'en' }));
      options.append(label);
      labels.set(option.id, label);
    }
    field.append(legend, options);
    const feedback = element('p', '', { class: 'feedback', role: 'status' });
    const submit = button('Submit answer', () => {
      const selected = field.querySelector('input:checked')?.value;
      if (field.disabled || !labels.has(selected)) return;
      const correct = selected === question.word.id;
      field.disabled = true;
      labels.get(question.word.id).classList.add('correct');
      if (!correct) labels.get(selected).classList.add('incorrect');
      feedback.replaceChildren(document.createTextNode(correct ? 'Correct. ' : 'Incorrect. '),
        document.createTextNode('Correct answer · '),
        element('strong', optionLabel(question, question.word), { lang: question.marathiAnswer ? 'mr' : 'en' }));
      submitAnswer(selected, correct);
    });
    submit.disabled = true;
    field.addEventListener('change', () => { submit.disabled = !field.querySelector('input:checked'); updateKeyboardHint(); });
    return { field, feedback, submit };
  }

  function showQuiz(index) {
    const question = attempt.quiz[index];
    const form = questionForm(question, selected => {
      if (attempt.answers.has(question.word.id)) return;
      attempt.answers.set(question.word.id, selected);
      const next = button(index === 4 ? 'See results' : 'Next question', () => {
        if (index === 4) finishAttempt();
        else showQuiz(index + 1);
      });
      setActions(next);
      next.focus();
    });
    showStage('quiz', element('p', 'Question ' + (index + 1) + ' of 5', { class: 'meta' }),
      heading('Vocabulary quiz'), form.field, form.feedback);
    setActions(form.submit);
    focusHeading();
  }

  function finishAttempt() {
    if (!attempt || stage !== 'quiz' || attempt.visited.size !== 5 || attempt.answers.size !== 5) return;
    const record = {
      schemaVersion: 1, ...attempt.pin, completedAtMs: Date.now(), practice: attempt.practice,
      quizAnswers: attempt.wordIds.map(id => attempt.answers.get(id))
    };
    const result = parseAttempt(record, '');
    if (!result) {
      announce('This attempt is incomplete.');
      return;
    }
    refreshProgress();
    const improved = Boolean(progress.best && rank(result, progress.best) < 0);
    saveRecord('attempt', record);
    summary = { result, improved };
    attempt = null;
    refreshProgress();
    showSummary();
    const opener = actions.querySelector('button');
    opener.focus();
    showResult(opener);
  }

  function showSummary() {
    showStage('completed', heading('Challenge complete'),
      element('p', 'Completed ' + displayDay(summary.result.record.dayKey) + ' IST · Set ' + summary.result.record.setId));
    const results = button('View results', () => showResult(results));
    setActions(results, button('Play again', playAgain, true));
    updateSchedule();
  }

  function metricGrid(entries) {
    const grid = element('dl', null, { class: 'metrics' });
    for (const [label, value] of entries) {
      const tile = element('div', null);
      tile.append(element('dt', label), element('dd', String(value)));
      grid.append(tile);
    }
    return grid;
  }

  function bestLabel() {
    const best = progress.best;
    return best ? best.points + '/5 · ' + best.accuracy + '% typing' : 'No completed attempt';
  }

  function showDialog(dialog, opener) {
    const openingStage = stage;
    dialog.addEventListener('close', () => {
      if (!document.querySelector('dialog[open]') && stage === openingStage && opener.isConnected) opener.focus();
    }, { once: true });
    dialog.showModal();
    dialog.querySelector('h2').focus();
  }

  function showResult(opener) {
    refreshProgress();
    const { result, improved } = summary;
    const body = byId('result-content');
    body.className = 'dialog-stack';
    body.replaceChildren(heading('Challenge Completed!', 'result-title'),
      element('p', displayDay(result.record.dayKey) + ' IST · Set ' + result.record.setId, { class: 'meta' }));
    if (improved) body.append(element('p', 'New Personal Best', { class: 'badge' }));
    const metrics = metricGrid([
      ['Quiz score', result.points + '/5 · ' + result.points * 20 + '%'],
      ['Typing accuracy', result.accuracy + '%'],
      ['Correct / typed characters', (result.typed - result.errors) + ' / ' + result.typed],
      ['Typing duration', (result.elapsedMs / 1000).toFixed(1) + ' s'],
      ['Net WPM', result.netWpm],
      ['Current streak', progress.streak + ' day(s)'],
      ['Personal best', bestLabel()]
    ]);
    metrics.classList.add('result-metrics');
    const accuracyTile = metrics.children[1];
    const ring = element('span', null, { class: 'accuracy-ring', 'aria-hidden': 'true' });
    ring.style.setProperty('--accuracy', Math.max(0, Math.min(100, result.accuracy)) + '%');
    accuracyTile.append(ring);
    body.append(metrics);
    const words = [...progress.open.keys()].map(id => wordsById.get(id).word.headword);
    const mistakes = element('details', null);
    mistakes.append(element('summary', 'Words to revise · ' + words.length),
      element('p', words.length ? words.join(', ') : 'Your revision queue is clear.'));
    body.append(mistakes);
    const controls = element('div', null, { class: 'actions' });
    const review = button('Review mistakes', () => {
      resultDialog.close();
      showProgress(opener);
    }, true);
    review.disabled = !words.length;
    controls.append(button('Close', () => resultDialog.close(), true), review, button('Play again', playAgain));
    body.append(controls);
    showDialog(resultDialog, opener);
  }

  function playAgain() {
    resultDialog.close();
    startAttempt();
  }

  function renderProgress() {
    const body = byId('progress-content');
    const wasOpen = body.querySelector('details')?.open;
    body.className = 'dialog-stack';
    body.replaceChildren(heading('My vocabulary progress', 'progress-title'), metricGrid([
      ['Completed days', progress.days],
      ['Current streak', progress.streak + ' day(s)'],
      ['Longest streak', progress.longest + ' day(s)'],
      ['Personal best', bestLabel()]
    ]));
    const history = element('details', null);
    history.open = Boolean(wasOpen);
    history.append(element('summary', 'Learned word history · ' + progress.learned.size));
    const list = element('ul', null, { class: 'history-list' });
    for (const [id, dates] of [...progress.learned].sort(([a], [b]) => a.localeCompare(b))) {
      const { word } = wordsById.get(id);
      const item = element('li', null);
      item.append(element('strong', word.headword), element('p', word.meaning.en),
        element('p', word.meaning.mr, { lang: 'mr' }),
        element('p', [...dates].sort().reverse().map(displayDay).join(', ') + ' IST', { class: 'meta' }));
      list.append(item);
    }
    history.append(list.childElementCount ? list : element('p', 'Complete a challenge to learn your first words.'));
    body.append(history, element('h3', 'Words to revise · ' + progress.open.size));
    const reviewList = element('div', null, { class: 'review-list' });
    for (const [id] of [...progress.open].sort(([a], [b]) => a.localeCompare(b))) {
      const review = button('Review ' + wordsById.get(id).word.headword, () => startRevision(id), true);
      review.disabled = Boolean(attempt || revision);
      reviewList.append(review);
    }
    body.append(reviewList);
    if (progress.open.size && (attempt || revision)) body.append(element('p', 'Finish the current activity to review another word.'));
    if (!progress.open.size) body.append(element('p', 'Your revision queue is clear.'));
    const controls = element('div', null, { class: 'actions' });
    controls.append(button('Close', () => progressDialog.close(), true));
    body.append(controls);
  }

  function showProgress(opener) {
    refreshProgress();
    renderProgress();
    showDialog(progressDialog, opener);
  }

  function startRevision(id) {
    if (attempt || revision) return;
    refreshProgress();
    const pending = progress.open.get(id);
    if (!pending?.size) {
      renderProgress();
      progressDialog.querySelector('h2').focus();
      return;
    }
    const { word, set } = wordsById.get(id);
    revision = { word, resolvedAttemptIds: [...pending] };
    const observedDay = progress.attempts.get(revision.resolvedAttemptIds[0]).record.dayKey;
    revision.question = makeQuiz(set, observedDay).find(question => question.word.id === id);
    progressDialog.close();
    showRevisionQuestion();
  }

  function cancelRevision() {
    if (prompt && stage === 'revision-typing') core.reset('', 0);
    revision = null;
    if (summary) showSummary();
    else showReady();
    showProgress(byId('progress-open'));
  }

  function showRevisionQuestion() {
    const form = questionForm(revision.question, (_selected, correct) => {
      const next = correct ? button('Continue to spelling', showRevisionTyping) : button('Try meaning again', showRevisionQuestion);
      setActions(button('Exit review', cancelRevision, true), next);
      next.focus();
    });
    showStage('revision-quiz', element('p', 'Mistake review · Meaning', { class: 'meta' }),
      heading('Review a word'), form.field, form.feedback);
    setActions(button('Exit review', cancelRevision, true), form.submit);
    focusHeading();
  }

  function showRevisionTyping() {
    showStage('revision-typing', element('p', 'Mistake review · Spelling', { class: 'meta' }),
      heading('Type the spelling'));
    setActions(button('Exit review', cancelRevision, true));
    prompt = {
      target: revision.word.headword,
      onFinish(clean) {
        const finish = clean ? button('Save revision', finishRevision) : button('Try spelling again', showRevisionTyping);
        setActions(button('Exit review', cancelRevision, true), finish);
      }
    };
    resetPrompt();
    input.focus();
  }

  function finishRevision() {
    saveRecord('review', {
      schemaVersion: 1, corpusId, wordId: revision.word.id, reviewedAtMs: Date.now(),
      resolvedAttemptIds: revision.resolvedAttemptIds
    });
    announce('Revision completed for ' + revision.word.headword + '.');
    cancelRevision();
  }

  function syncProgress() {
    if (!bank) return;
    updateCalendar(true);
  }

  byId('progress-open').addEventListener('click', event => showProgress(event.currentTarget));
  window.addEventListener('focus', syncProgress);
  window.addEventListener('storage', event => {
    if (event.key === null || event.key.startsWith(prefix)) syncProgress();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) syncProgress();
  });
  if (pronunciationSupported()) {
    const updateVoices = () => { voices = window.speechSynthesis.getVoices(); };
    updateVoices();
    window.speechSynthesis.addEventListener('voiceschanged', updateVoices);
  }
  setInterval(updateCalendar, 15000);
  loadBank();
})();
