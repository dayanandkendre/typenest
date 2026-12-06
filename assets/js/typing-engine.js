// =============================================================================
// FILE: assets/js/typing-engine.js
// PLATFORM: TypeNest Academy (typenest.in)
// FEATURES: Web Audio Sound Engine, Live Adaptive Keyboard, Session Analytics,
//           Firebase Cloud Sync, and Performance Modal
// =============================================================================

(function () {

  // ---------------------------------------------------------------------------
  // SECTION 1: WEB AUDIO API & KEYSTROKE SOUND SYNTHESIZER
  // ---------------------------------------------------------------------------
  let audioCtx = null;
  // LocalStorage madhun sound state ghene (Default: Enabled)
  let isSoundEnabled = localStorage.getItem('tn_sound') !== 'muted';

  // Audio Context unlock ani auto-resume logic (Browser policy fix)
  function initAudio() {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
  }

  // Realistic mechanical keyboard click sound
  function playKeyClickSound() {
    if (!isSoundEnabled) return;
    initAudio();
    if (!audioCtx) return;

    try {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(580 + Math.random() * 60, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(120, audioCtx.currentTime + 0.04);

      // Volume 0.25 thevla ahe jyane spashta click aawaj yeil
      gain.gain.setValueAtTime(0.25, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.04);

      osc.connect(gain);
      gain.connect(audioCtx.destination);

      osc.start();
      osc.stop(audioCtx.currentTime + 0.04);
    } catch (e) {}
  }

  // Error buzz sound (chukichya key press sathi)
  function playErrorSound() {
    if (!isSoundEnabled) return;
    initAudio();
    if (!audioCtx) return;

    try {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(140, audioCtx.currentTime);

      gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.09);

      osc.connect(gain);
      gain.connect(audioCtx.destination);

      osc.start();
      osc.stop(audioCtx.currentTime + 0.09);
    } catch (e) {}
  }

  // Global sound toggle function (Layout.js sobat sync)
  window.toggleSound = function () {
    isSoundEnabled = !isSoundEnabled;
    localStorage.setItem('tn_sound', isSoundEnabled ? 'active' : 'muted');

    const icon = document.getElementById('soundIcon');
    if (icon) {
      icon.className = isSoundEnabled 
        ? 'fa-solid fa-volume-high text-sm' 
        : 'fa-solid fa-volume-xmark text-sm text-slate-500';
    }
  };


  // ---------------------------------------------------------------------------
  // SECTION 2: CORE TYPING STATE & ENGINE VARIABLES
  // ---------------------------------------------------------------------------
  let test;


  // ---------------------------------------------------------------------------
  // SECTION 3: VIRTUAL KEYBOARD INJECTION (Desktop live feedback & Mobile note)
  // ---------------------------------------------------------------------------
  function injectAdaptiveKeyboard() {
    const keyboardContainer = document.getElementById('keyboardWrapper');
    if (!keyboardContainer || keyboardContainer.firstElementChild) return;

    keyboardContainer.innerHTML = `
      <div class="bg-slate-900/60 border border-slate-800 rounded-3xl p-5 shadow-lg hidden md:block select-none">
        <div class="flex items-center justify-between mb-3 text-xs text-slate-400 font-medium">
          <span class="flex items-center gap-2">
            <i class="fa-solid fa-hands text-indigo-400"></i> Touch Typing Finger Placement & Live Keyboard
          </span>
          <span class="text-slate-400">
            <span class="inline-block w-2.5 h-2.5 rounded-sm bg-indigo-500 mr-1"></span> Active Key 
            <span class="inline-block w-2.5 h-2.5 rounded-sm bg-emerald-500/50 ml-3 mr-1"></span> Home Row Anchor (F / J)
          </span>
        </div>
        <div id="virtualKeyboard" class="space-y-1.5 max-w-4xl mx-auto font-mono text-xs">
          <div class="flex justify-center gap-1.5">
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center" data-key="\`">\`</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center" data-key="1">1</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center" data-key="2">2</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center" data-key="3">3</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center" data-key="4">4</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center" data-key="5">5</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center" data-key="6">6</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center" data-key="7">7</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center" data-key="8">8</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center" data-key="9">9</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center" data-key="0">0</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center" data-key="-">-</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center" data-key="=">=</div>
            <div class="key-cap w-16 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-400 flex items-center justify-center text-[10px]" data-key="backspace">Back</div>
          </div>
          <div class="flex justify-center gap-1.5">
            <div class="key-cap w-14 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-400 flex items-center justify-center text-[10px]" data-key="tab">Tab</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center font-bold" data-key="q">Q</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center font-bold" data-key="w">W</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center font-bold" data-key="e">E</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center font-bold" data-key="r">R</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center font-bold" data-key="t">T</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center font-bold" data-key="y">Y</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center font-bold" data-key="u">U</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center font-bold" data-key="i">I</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center font-bold" data-key="o">O</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center font-bold" data-key="p">P</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center" data-key="[">[</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center" data-key="]">]</div>
            <div class="key-cap w-11 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center" data-key="\\">\\</div>
          </div>
          <div class="flex justify-center gap-1.5">
            <div class="key-cap w-16 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-400 flex items-center justify-center text-[10px]" data-key="capslock">Caps</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 flex items-center justify-center font-bold" data-key="a">A</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 flex items-center justify-center font-bold" data-key="s">S</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 flex items-center justify-center font-bold" data-key="d">D</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-emerald-950/40 border border-emerald-500/50 text-emerald-300 flex items-center justify-center font-bold underline decoration-emerald-400 decoration-2 underline-offset-4" data-key="f">F</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 flex items-center justify-center font-bold" data-key="g">G</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 flex items-center justify-center font-bold" data-key="h">H</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-emerald-950/40 border border-emerald-500/50 text-emerald-300 flex items-center justify-center font-bold underline decoration-emerald-400 decoration-2 underline-offset-4" data-key="j">J</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 flex items-center justify-center font-bold" data-key="k">K</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 flex items-center justify-center font-bold" data-key="l">L</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 flex items-center justify-center font-bold" data-key=";">;</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center" data-key="'">'</div>
            <div class="key-cap w-16 h-10 rounded-lg bg-indigo-600/80 border border-indigo-500/80 text-white flex items-center justify-center text-[10px] font-bold" data-key="enter">Enter</div>
          </div>
          <div class="flex justify-center gap-1.5">
            <div class="key-cap w-20 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-400 flex items-center justify-center text-[10px]" data-key="shift">Shift</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center font-bold" data-key="z">Z</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center font-bold" data-key="x">X</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center font-bold" data-key="c">C</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center font-bold" data-key="v">V</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center font-bold" data-key="b">B</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center font-bold" data-key="n">N</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center font-bold" data-key="m">M</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center font-bold" data-key=",">,</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center font-bold" data-key=".">.</div>
            <div class="key-cap w-9 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center font-bold" data-key="/">/</div>
            <div class="key-cap w-20 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-400 flex items-center justify-center text-[10px]" data-key="shift">Shift</div>
          </div>
          <div class="flex justify-center gap-1.5">
            <div class="key-cap w-16 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-400 flex items-center justify-center text-[10px]">Ctrl</div>
            <div class="key-cap w-14 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-400 flex items-center justify-center text-[10px]">Alt</div>
            <div class="key-cap w-72 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-400 flex items-center justify-center text-xs tracking-wider font-semibold" data-key=" ">SPACEBAR</div>
            <div class="key-cap w-14 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-400 flex items-center justify-center text-[10px]">Alt</div>
            <div class="key-cap w-16 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-400 flex items-center justify-center text-[10px]">Ctrl</div>
          </div>
        </div>
      </div>

      <!-- Mobile Recommendation Notice -->
      <div class="block md:hidden bg-slate-900/90 border border-slate-800 rounded-3xl p-6 text-center space-y-4 shadow-xl">
        <div class="w-14 h-14 rounded-2xl bg-indigo-500/10 text-indigo-400 flex items-center justify-center text-2xl mx-auto border border-indigo-500/20">
          <i class="fa-solid fa-laptop"></i>
        </div>
        <div>
          <h3 class="text-base font-bold text-white">Best Experienced with a Hardware Keyboard</h3>
          <p class="text-slate-400 text-xs mt-1.5 leading-relaxed">
            Touch typing requires 10-finger muscle memory. Connect a physical keyboard or open TypeNest on your Laptop / PC for tests.
          </p>
        </div>
        <div class="flex flex-col gap-2 pt-1">
          <a href="courses.html" class="py-2.5 px-4 rounded-xl bg-indigo-600 text-white font-semibold text-xs shadow-md">
            Explore Typing Courses
          </a>
          <a href="blog.html" class="py-2.5 px-4 rounded-xl bg-slate-800 text-slate-300 font-semibold text-xs border border-slate-700">
            Read Speed Guides & Tips
          </a>
        </div>
      </div>
    `;
  }

  // Active key highlighter on virtual keyboard
  function updateKeyHighlight(_cursor, expected) {
    const key = expected?.toLowerCase();
    for (const keyCap of document.querySelectorAll('.key-cap')) {
      keyCap.classList.toggle('key-active', keyCap.dataset.key === key);
    }
  }

  window.startTypingSession = function (text, duration = 60) {
    getTypingTest()?.reset(text, duration);
  };

  function updateHUD(stats) {
    document.getElementById('statWPM').textContent = stats.netWpm;
    document.getElementById('statAccuracy').firstChild.textContent = stats.accuracy;
    document.getElementById('statErrors').textContent = stats.errors;
    const chars = document.getElementById('statChars');
    if (chars) chars.textContent = stats.totalChars;

    const timer = document.getElementById('statTimer');
    if (!timer) return;

    const seconds = stats.duration
      ? Math.ceil((stats.duration * 1000 - stats.elapsedMs) / 1000)
      : Math.floor(stats.elapsedMs / 1000);
    const mins = Math.floor(seconds / 60);
    const secs = String(seconds % 60).padStart(2, '0');
    timer.textContent = stats.duration
      ? String(mins).padStart(2, '0') + ':' + secs
      : 'Zen ' + mins + ':' + secs;
  }

  // ---------------------------------------------------------------------------
  // SECTION 6: FIREBASE CLOUD PROGRESS SYNC (Leaderboard & Profile Aggregates)
  // ---------------------------------------------------------------------------
  async function saveProgressToFirebase({ netWpm, accuracy, totalChars, errors, duration }) {
    try {
      const { saveTypingResult } = await import("./firebase-service.js");
      await saveTypingResult({
        wpm: netWpm, netWpm, accuracy, chars: totalChars, errors,
        preset: duration > 0 ? `${duration / 60}m Test` : "Arena Challenge",
        rankingPreset: duration > 0 ? `${duration / 60}m Sprint` : "Arena Challenge"
      });
    } catch (error) {
      console.error("Firebase save error:", error);
    }
  }


  // ---------------------------------------------------------------------------
  // SECTION 7: SESSION COMPLETION & ACCURACY CALCULATIONS
  // ---------------------------------------------------------------------------
  function finishSession(stats) {
    if (stats.totalChars) saveProgressToFirebase(stats);
    showResultsModal(stats);
  }


  // ---------------------------------------------------------------------------
  // SECTION 8: RESULTS MODAL COMPONENT & CONFETTI CELEBRATION
  // ---------------------------------------------------------------------------
  function injectResultsModal() {
    const modalHTML = `
    <div id="resultsModal" role="dialog" aria-modal="true" aria-labelledby="typingResultsTitle" aria-describedby="typingResultsSummary" class="hidden fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4">
      <div class="bg-gradient-to-b from-[#111827] to-[#0b0f19] border border-slate-800 rounded-3xl max-w-lg w-full max-h-[calc(100dvh-2rem)] overflow-y-auto p-6 sm:p-8 shadow-2xl relative">
        
        <!-- Header & Tier Badge -->
        <div class="flex items-center justify-between pb-4 border-b border-slate-800/80">
          <div class="flex items-center gap-3">
            <div class="w-12 h-12 rounded-2xl bg-indigo-500/20 text-indigo-400 flex items-center justify-center text-2xl border border-indigo-500/30">
              <i class="fa-solid fa-chart-line"></i>
            </div>
            <div>
              <h3 id="typingResultsTitle" class="text-xl font-black text-white tracking-tight">Performance Summary</h3>
              <p class="text-slate-400 text-xs">Standard Speed & Accuracy Breakdown</p>
            </div>
          </div>
          <span id="modalTierBadge" class="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider border">
            Novice
          </span>
        </div>

        <p id="typingResultsSummary" class="sr-only"></p>

        <!-- Hero Stats (WPM & Accuracy) -->
        <div class="grid grid-cols-2 gap-3.5 my-5">
          <div class="p-4 rounded-2xl bg-slate-900/90 border border-slate-800/90 text-center relative overflow-hidden">
            <span class="text-[11px] uppercase tracking-wider text-slate-400 font-bold block">Net Speed (WPM)</span>
            <div id="modalWPM" class="text-4xl font-black text-indigo-400 font-mono mt-1"><span id="modalNetWPM">0</span></div>
            <span class="text-[10px] text-slate-500">Gross: <span id="modalGrossWPM" class="text-slate-300">0</span> · CPM: <span id="modalCPM" class="text-slate-300">0</span></span>
          </div>
          <div class="p-4 rounded-2xl bg-slate-900/90 border border-slate-800/90 text-center relative overflow-hidden">
            <span class="text-[11px] uppercase tracking-wider text-slate-400 font-bold block">Accuracy</span>
            <div id="modalAccuracy" class="text-4xl font-black text-emerald-400 font-mono mt-1">0%</div>
            <span class="text-[10px] text-slate-500">Errors: <span id="modalErrors" class="text-rose-400 font-semibold">0</span></span>
          </div>
        </div>

        <!-- 4 Sub-Metrics Grid -->
        <div class="grid grid-cols-4 gap-2 mb-6 text-center">
          <div class="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800">
            <span class="text-[10px] text-slate-400 block font-medium">Characters</span>
            <span id="modalChars" class="text-sm font-bold text-white font-mono">0</span>
            <span class="block text-[10px] text-slate-400">Attempts: <span id="modalAttempts">0</span></span>
          </div>
          <div class="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800">
            <span class="text-[10px] text-slate-400 block font-medium">Correct</span>
            <span id="modalCorrectChars" class="text-sm font-bold text-emerald-400 font-mono">0</span>
          </div>
          <div class="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800">
            <span class="text-[10px] text-slate-400 block font-medium">Time</span>
            <span id="modalTime" class="text-sm font-bold text-slate-300 font-mono">60s</span>
          </div>
          <div class="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800">
            <span class="text-[10px] text-slate-400 block font-medium">Rating</span>
            <span id="modalRating" class="text-sm font-bold text-amber-400 font-mono">★★☆☆☆</span>
          </div>
        </div>

        <!-- Action Buttons -->
        <div class="space-y-2.5">
          <div class="flex gap-2.5">
            <button onclick="closeResultsModal(); window.resetCurrentTest(); document.getElementById('mobileInputSink').focus();" class="flex-1 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs transition flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/25">
              <i class="fa-solid fa-rotate-right"></i> Try Again (Esc)
            </button>
            <a href="leaderboard.html" class="px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs border border-slate-700 transition flex items-center gap-1.5">
              <i class="fa-solid fa-trophy text-amber-400"></i> Board
            </a>
          </div>
          <!-- Certificate Action -->
          <a href="certificate.html" class="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white font-semibold text-xs border border-slate-800 transition flex items-center justify-center gap-2">
            <i class="fa-solid fa-award text-amber-400"></i> View TypeNest Certificate &rarr;
          </a>
        </div>

      </div>
    </div>
    `;
    document.body.insertAdjacentHTML("beforeend", modalHTML);
  }

  function showResultsModal(stats) {
    document.getElementById('modalNetWPM').textContent = stats.netWpm;
    document.getElementById('modalCPM').textContent = stats.cpm;
    document.getElementById('modalAttempts').textContent = stats.attempts;
    document.getElementById('modalGrossWPM').innerText = stats.grossWpm;
    document.getElementById('modalAccuracy').innerText = stats.accuracy + '%';
    document.getElementById('modalErrors').innerText = stats.errors;
    document.getElementById('modalChars').innerText = stats.totalChars;
    document.getElementById('modalCorrectChars').innerText = stats.correctChars;
    document.getElementById('modalTime').innerText = `${Math.round(stats.elapsedMs / 1000)}s`;

    const tierBadge = document.getElementById('modalTierBadge');
    const ratingEl = document.getElementById('modalRating');

    if (stats.netWpm >= 100) {
      tierBadge.innerText = 'Grandmaster';
      tierBadge.className = 'px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider border bg-purple-500/20 text-purple-300 border-purple-500/40';
      ratingEl.innerText = '★★★★★';
    } else if (stats.netWpm >= 80) {
      tierBadge.innerText = 'Master';
      tierBadge.className = 'px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider border bg-amber-500/20 text-amber-300 border-amber-500/40';
      ratingEl.innerText = '★★★★☆';
    } else if (stats.netWpm >= 60) {
      tierBadge.innerText = 'Professional';
      tierBadge.className = 'px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider border bg-indigo-500/20 text-indigo-300 border-indigo-500/40';
      ratingEl.innerText = '★★★☆☆';
    } else if (stats.netWpm >= 40) {
      tierBadge.innerText = 'Intermediate';
      tierBadge.className = 'px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider border bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
      ratingEl.innerText = '★★☆☆☆';
    } else {
      tierBadge.innerText = 'Novice';
      tierBadge.className = 'px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider border bg-slate-700/40 text-slate-300 border-slate-600/50';
      ratingEl.innerText = '★☆☆☆☆';
    }

    document.getElementById('typingResultsSummary').textContent =
      stats.netWpm + ' net words per minute, ' + stats.accuracy + ' percent accuracy.';
    const modal = document.getElementById('resultsModal');
    modal.classList.remove('hidden');
    modal.querySelector('button').focus({ preventScroll: true });

    if (typeof confetti === 'function' && stats.accuracy >= 90) {
      confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
    }
  }

  window.closeResultsModal = function () {
    document.getElementById('resultsModal').classList.add('hidden');
  };


  // ---------------------------------------------------------------------------
  // SECTION 9: DOM READY BOOTSTRAP & AUDIO UNLOCK LISTENERS
  // ---------------------------------------------------------------------------
  function getTypingTest() {
    if (test) return test;
    const input = document.getElementById('mobileInputSink');
    const display = document.getElementById('textDisplay');
    if (!input || !display) return null;

    injectAdaptiveKeyboard();
    injectResultsModal();
    test = window.TypeNestTypingTest.create({
      input,
      display,
      mode: 'practice',
      onUpdate: updateHUD,
      onFinish: finishSession,
      onCursor: updateKeyHighlight,
      onAttempt: correct => correct ? playKeyClickSound() : playErrorSound(),
      onReset: () => {
        window.closeResultsModal();
        window.resetCurrentTest();
      }
    });
    document.getElementById('resultsModal').addEventListener('keydown', event => {
      const controls = event.currentTarget.querySelectorAll('button:not([disabled]), a[href]');
      if (event.key === 'Tab' && controls.length) {
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
      if (event.key === 'Escape') {
        window.closeResultsModal();
        window.resetCurrentTest();
        document.getElementById('mobileInputSink').focus({ preventScroll: true });
      }
    });

    return test;
  }

  injectAdaptiveKeyboard();

  document.addEventListener('DOMContentLoaded', () => {
    if (!getTypingTest()) return;

    // Unlock browser audio on a user gesture.
    window.addEventListener('click', initAudio, { once: true });
    window.addEventListener('touchstart', initAudio, { once: true });
    window.addEventListener('keydown', initAudio, { once: true });
  });

})();
