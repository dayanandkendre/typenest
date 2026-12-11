/* Shared input and scoring for the home and timed typing tests. */
(function () {
  'use strict';

  const resultKey = 'tn_completed_practice';
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

  function split(text) {
    return Array.from(
      segmenter.segment(text.replace(/\r\n?/g, '\n').normalize('NFC')),
      item => item.segment
    );
  }

  function scores(attempts, correctAttempts, errors, elapsedMs) {
    const minutes = elapsedMs / 60000;
    const cpm = minutes > 0 ? attempts / minutes : 0;
    const net = minutes > 0 ? Math.max(0, (attempts / 5 - errors) / minutes) : 0;
    const round = value => Number.isSafeInteger(Math.round(value)) ? Math.round(value) : 0;
    return {
      cpm: round(cpm),
      grossWpm: round(cpm / 5),
      netWpm: round(net),
      accuracy: attempts ? Math.round(100 * correctAttempts / attempts) : 100
    };
  }

  function readResult() {
    try {
      const result = JSON.parse(sessionStorage.getItem(resultKey));
      if (!result || result.version !== 1 ||
          !['practice', 'timed'].includes(result.mode) ||
          ![0, 60, 180, 300].includes(result.duration) ||
          (result.mode === 'timed' && result.duration === 0) ||
          !['passage', 'time'].includes(result.finishedBy) ||
          !Number.isSafeInteger(result.completedAt) ||
          result.completedAt <= 0 || result.completedAt > Date.now() ||
          !Number.isFinite(result.elapsedMs) || result.elapsedMs < 0 ||
          (result.duration && result.elapsedMs > result.duration * 1000) ||
          !['length', 'totalChars', 'correctChars', 'attempts', 'correctAttempts', 'errors']
            .every(key => Number.isSafeInteger(result[key]) && result[key] >= 0) ||
          !result.length || !result.totalChars || !result.attempts ||
          result.totalChars > result.length || result.totalChars > result.attempts ||
          result.correctChars + result.errors !== result.totalChars ||
          result.correctAttempts > result.attempts ||
          (result.finishedBy === 'passage' && result.totalChars !== result.length) ||
          (result.finishedBy === 'time' && (!result.duration || result.totalChars === result.length ||
            result.elapsedMs !== result.duration * 1000))) {
        return null;
      }
      const expected = scores(result.attempts, result.correctAttempts, result.errors, result.elapsedMs);
      return Object.keys(expected).every(key => expected[key] === result[key]) ? result : null;
    } catch {
      return null;
    }
  }

  function create({
    input, display, mode, onUpdate, onFinish, onCursor, onAttempt, onReset,
    finishOnPassage = true, persistPracticeResult = true, allowPassageEdits = false
  }) {
    let target = [];
    let typed = [];
    let cells = [];
    let duration = 60;
    let attempts = 0;
    let correctAttempts = 0;
    let startedAt = null;
    let timer;
    let completed = false;
    let sealed = false;
    let composition = null;
    let pendingCommit;
    let replacement = null;

    function elapsed() {
      if (startedAt === null) return 0;
      const ms = Math.max(0, performance.now() - startedAt);
      return duration ? Math.min(ms, duration * 1000) : ms;
    }

    function snapshot(elapsedMs = elapsed()) {
      const correctChars = typed.reduce((sum, ch, i) => sum + Number(ch === target[i]), 0);
      const errors = typed.length - correctChars;
      return {
        ...scores(attempts, correctAttempts, errors, elapsedMs),
        elapsedMs, attempts, correctAttempts, correctChars, errors,
        totalChars: typed.length, length: target.length, duration, mode
      };
    }

    function paint() {
      const cursor = Math.min(typed.length, split(input.value.slice(0, input.selectionStart)).length);
      for (let i = 0; i < cells.length; i++) {
        const appearance = i >= typed.length ? '' : typed[i] === target[i]
          ? 'text-emerald-400 font-medium'
          : 'text-rose-400 bg-rose-500/20 underline decoration-rose-500 rounded px-0.5';
        cells[i].className = appearance;
      }
      const current = completed || sealed ? null : cells[cursor];
      if (current) current.classList.add('typing-cursor');
      onCursor?.(current, current ? target[cursor] : null);
    }

    function finish(reason) {
      if (completed) return;
      clearInterval(timer);
      clearTimeout(pendingCommit);
      completed = true;
      input.readOnly = true;
      const stats = snapshot();
      // A timeout after deleting all input does not produce a certificate.
      if (persistPracticeResult && stats.totalChars > 0) {
        try {
          sessionStorage.setItem(resultKey, JSON.stringify({
            ...stats, version: 1, finishedBy: reason, completedAt: Date.now()
          }));
        } catch {
          // Scoring and results still work when the browser denies storage.
        }
      }
      paint();
      onUpdate(stats);
      onFinish(stats);
    }

    function start() {
      if (startedAt !== null || completed || !target.length) return;
      startedAt = performance.now();
      if (persistPracticeResult) {
        try {
          sessionStorage.removeItem(resultKey);
        } catch {
          // The typing test can run without storage.
        }
      }
      timer = setInterval(() => {
        const ms = elapsed();
        if (duration && ms >= duration * 1000) finish('time');
        else onUpdate(snapshot(ms));
      }, 100);
    }

    function commit(selectedText = null) {
      if (completed || sealed || !target.length) return;
      if (duration && elapsed() >= duration * 1000) {
        if (!finishOnPassage) input.value = typed.join('');
        finish('time');
        return;
      }
      const next = split(input.value);
      if (next.length > target.length) {
        next.length = target.length;
        const caret = input.selectionStart;
        input.value = next.join('');
        input.setSelectionRange(caret, caret);
      }

      // Count the changed graphemes, while preserving unaffected text on either side of an edit.
      let first = 0;
      while (first < typed.length && first < next.length && typed[first] === next[first]) first++;
      let end = next.length;
      let oldEnd = typed.length;
      while (end > first && oldEnd > first && next[end - 1] === typed[oldEnd - 1]) {
        end--;
        oldEnd--;
      }
      if (selectedText && first === next.length && next.length === typed.length) {
        // A native replacement can be a new attempt even when the text stays the same.
        first = selectedText.first;
        end = Math.min(next.length, first + selectedText.length);
      }
      if (first < end && startedAt === null) start();
      for (let i = first; i < end; i++) {
        const correct = next[i] === target[i];
        attempts++;
        if (correct) correctAttempts++;
        onAttempt?.(correct);
      }
      typed = next;
      if (typed.length === target.length && finishOnPassage) finish('passage');
      else {
        if (typed.length === target.length && !allowPassageEdits) {
          sealed = true;
          input.readOnly = true;
        }
        paint();
        onUpdate(snapshot());
      }
    }

    // Native composition updates may arrive before or after compositionend.
    // Reconcile the final textarea once, and avoid counting interim candidates.
    input.addEventListener('compositionstart', () => {
      if (completed || sealed) return;
      clearTimeout(pendingCommit);
      replacement = null;
      composition = { value: input.value, start: input.selectionStart, end: input.selectionEnd };
    });
    input.addEventListener('compositionend', event => {
      if (!composition || completed) return;
      const original = composition;
      const data = event.data;
      pendingCommit = setTimeout(() => {
        if (composition !== original) return;
        composition = null;
        if (!data) {
          input.value = original.value;
          input.setSelectionRange(original.start, original.end);
          paint();
          return;
        }
        if (input.value === original.value) {
          input.setRangeText(data, original.start, original.end, 'end');
        }
        commit();
      }, 0);
    });
    input.addEventListener('input', event => {
      if (composition || event.isComposing) return;
      const selectedText = replacement;
      replacement = null;
      if (isPasteOrDrop(event)) {
        input.value = typed.join('');
        paint();
        return;
      }
      commit(selectedText);
    });
    input.addEventListener('selectionchange', () => {
      if (!composition && !completed) paint();
    });
    input.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !composition && !event.isComposing &&
          !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
        event.preventDefault();
        onReset();
      }
    });
    // Paste is available in the custom passage editor, separate from scored typing.
    input.addEventListener('paste', event => event.preventDefault());
    input.addEventListener('drop', event => event.preventDefault());
    function isPasteOrDrop(event) {
      return event.inputType === 'insertFromPaste' || event.inputType === 'insertFromDrop';
    }
    input.addEventListener('beforeinput', event => {
      replacement = null;
      if (isPasteOrDrop(event)) {
        event.preventDefault();
      } else if (!composition && !event.isComposing && event.data && input.selectionStart !== input.selectionEnd) {
        replacement = {
          first: split(input.value.slice(0, input.selectionStart)).length,
          length: split(event.data).length
        };
      }
    });

    return {
      begin: start,
      reset(text, seconds) {
        clearInterval(timer);
        clearTimeout(pendingCommit);
        composition = null;
        replacement = null;
        target = split(text);
        typed = [];
        duration = seconds;
        attempts = 0;
        correctAttempts = 0;
        startedAt = null;
        completed = false;
        sealed = false;
        input.readOnly = false;
        input.value = '';
        cells = target.map((ch, i) => {
          const cell = document.createElement('span');
          cell.id = 'char-' + i;
          cell.textContent = ch;
          return cell;
        });
        const fragment = document.createDocumentFragment();
        for (const cell of cells) fragment.appendChild(cell);
        display.replaceChildren(fragment);
        paint();
        onUpdate(snapshot());
      }
    };
  }

  window.TypeNestTypingTest = { create, readResult, scores };
})();
