/* Reading the route aloud: the speech half of the Listen button.
   The interface keeps its own state (which route, which language, what the buttons say); this file owns the
   browser speech engine, because the engine has rules that are easy to get wrong in the middle of a render:
     - Safari and iOS only start speaking when speechSynthesis.speak() is called inside the tap itself, so the
       first utterance is created and queued synchronously in the click handler, never after an await;
     - Chrome stops a long utterance after about fifteen seconds, so the route is spoken one step at a time and
       the next step is queued when the previous one ends, instead of one utterance holding the whole route;
     - Chrome also pauses the engine on its own after a while, so a watchdog calls resume() while we are speaking;
     - a voice is chosen for the interface language, preferring one installed on the device (no network needed),
       then one whose region matches, then the browser default.
   window.WW_NARRATE is the whole interface: speak(lines, lang, onState), stop(), voices(lang), state(). */
(function () {
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
  const supported = !!(synth && typeof window.SpeechSynthesisUtterance === 'function');
  const base = l => String(l || '').toLowerCase().replace(/_/g, '-').split('-')[0];

  let token = 0;        // only the newest request may talk; an older one is ignored when it ends
  let lines = [];       // what is being read, one entry per step
  let lang = 'ar';      // the language of the request
  let at = -1;          // the step being spoken now
  let notify = null;    // the interface's callback
  let watchdog = null;  // the Chrome resume timer
  let startTimer = null;
  let began = false;    // did any audio actually start?
  let utt = null;       // the utterance in flight, so it is not collected while speaking

  function voices(l) {
    if (!supported) return [];
    let all = [];
    try { all = synth.getVoices() || []; } catch (e) { return []; }
    if (!l) return all;
    return all.filter(v => base(v.lang) === base(l));
  }
  // the voice for this language: installed on the device first, then the exact region, then the default
  function pick(l) {
    const same = voices(l);
    if (!same.length) return null;
    const want = String(l || '').toLowerCase().replace(/_/g, '-');
    const score = v => (v.localService ? 4 : 0) + (String(v.lang).toLowerCase().replace(/_/g, '-') === want ? 2 : 0) + (v.default ? 1 : 0);
    return same.slice().sort((a, b) => score(b) - score(a))[0];
  }
  const say = (type, extra) => { if (notify) { try { notify(Object.assign({ type, index: at, total: lines.length }, extra || {})); } catch (e) {} } };
  const clearTimers = () => { if (watchdog) { clearInterval(watchdog); watchdog = null; } if (startTimer) { clearTimeout(startTimer); startTimer = null; } };

  // one step at a time: the next utterance is queued from this one's onend, which is what keeps Safari and
  // Chrome from dropping the rest of a long route
  function next(mine) {
    if (mine !== token) return;
    at++;
    if (at >= lines.length) { stopTimers(); return finish('end'); }
    const v = pick(lang);
    let u;
    try {
      u = new SpeechSynthesisUtterance(lines[at]);
    } catch (e) { return fail('noEngine', mine); }
    // a voice that is not there yet is not a reason to stay silent: the utterance still carries its language,
    // and the browser picks its own voice for it. Later steps pick again, when the list has arrived.
    u.lang = (v && v.lang) || (lang === 'ar' ? 'ar-EG' : 'en-US');
    if (v) u.voice = v;
    u.rate = 0.98; u.pitch = 1; u.volume = 1;
    u.onstart = () => { if (mine !== token) return; began = true; if (startTimer) { clearTimeout(startTimer); startTimer = null; } say('step'); };
    u.onend = () => { if (mine !== token) return; next(mine); };
    u.onerror = ev => {
      if (mine !== token) return;
      const code = ev && ev.error ? ev.error : 'error';
      if (code === 'interrupted' || code === 'canceled') return; // our own stop, not a failure
      if (!began) return fail('voiceNoStart', mine);
      finish('end'); // it stopped part way: say so rather than leaving the button on
    };
    utt = u;
    try { synth.speak(u); } catch (e) { return fail('noEngine', mine); }
    // a voice that never begins must not leave the button pressed forever
    if (!startTimer && !began) startTimer = setTimeout(() => { if (mine === token && !began) fail('voiceNoStart', mine); }, 4000);
  }
  function stopTimers() { clearTimers(); }
  function finish(type) {
    at = -1; lines = []; utt = null; began = false;
    clearTimers();
    say(type || 'end');
  }
  function fail(code, mine) {
    if (mine !== token) return;
    const wasBegan = began;
    at = -1; lines = []; utt = null; began = false;
    clearTimers();
    try { synth.cancel(); } catch (e) {}
    say('error', { code: code === 'voiceNoStart' && wasBegan ? 'error' : code });
  }

  function speak(text, l, onState) {
    if (!supported) { if (onState) { try { onState({ type: 'error', code: 'noTTS' }); } catch (e) {} } return 0; }
    stop(true); // never two narrators at once; this also clears anything the engine still holds
    lines = (text || []).filter(x => x && String(x).trim());
    lang = l || 'ar';
    notify = onState || null;
    at = -1; began = false;
    if (!lines.length) return 0;
    const mine = ++token;
    // the first utterance is created and queued in this same call, inside the tap: this is what makes Safari
    // and iOS speak at all
    next(mine);
    if (mine === token) {
      // Chrome pauses the engine by itself after a while; resume() while we are still speaking
      watchdog = setInterval(() => { try { if (synth.speaking || synth.pending) synth.resume(); } catch (e) {} }, 5000);
    }
    return mine;
  }
  function stop(silent) {
    token++;
    const had = at >= 0 || lines.length > 0;
    at = -1; lines = []; utt = null; began = false;
    clearTimers();
    try { if (supported) synth.cancel(); } catch (e) {}
    if (had && !silent && notify) { try { notify({ type: 'end', index: -1, total: 0 }); } catch (e) {} }
    return had;
  }
  window.WW_NARRATE = {
    supported,
    speak, stop,
    voices,
    hasVoice: l => voices(l).length > 0,
    // what the page needs to explain itself when it cannot speak
    available: () => supported && voices().length > 0,
    speaking: () => at >= 0
  };
})();
