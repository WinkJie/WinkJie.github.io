(() => {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  const audio = new Audio();
  const mix = audio.createGain();
  mix.gain.value = .30;
  mix.connect(audio.destination);
  const echo = audio.createDelay();
  const echoGain = audio.createGain();
  echo.delayTime.value = .34;
  echoGain.gain.value = .16;
  mix.connect(echo).connect(echoGain).connect(audio.destination);

  const chords = [
    [48,55,60,64,67,71], [43,55,59,62,67,69],
    [45,52,57,60,64,67], [41,53,57,60,64,67],
    [48,55,60,64,67,72], [47,55,59,62,67,74],
    [45,52,57,60,64,71], [41,53,57,60,65,69]
  ];
  const phrases = [
    [76,79,83,79], [74,76,79,74], [72,76,79,76], [72,74,76,72],
    [76,79,84,83], [79,74,81,79], [76,72,71,76], [77,76,72,69]
  ];
  const beat = 80.5 / 128;
  let bar = 0;
  let nextBar = .05;

  function playNote(pitch, start, length, level, bell = false) {
    const envelope = audio.createGain();
    envelope.gain.setValueAtTime(.0001, start);
    envelope.gain.exponentialRampToValueAtTime(level, start + .025);
    envelope.gain.exponentialRampToValueAtTime(.0001, start + length);
    envelope.connect(mix);
    const fundamental = 440 * 2 ** ((pitch - 69) / 12);
    for (const [ratio, gain] of bell ? [[1,1],[2.76,.13]] : [[1,1],[2,.19],[3,.05]]) {
      const voice = audio.createOscillator();
      const harmonic = audio.createGain();
      voice.frequency.value = fundamental * ratio;
      harmonic.gain.value = gain;
      voice.connect(harmonic).connect(envelope);
      voice.start(start);
      voice.stop(start + length + .02);
    }
  }

  function schedule() {
    if (audio.state !== 'running') return;
    if (nextBar < audio.currentTime) nextBar = audio.currentTime + .05;
    if (nextBar >= audio.currentTime + .65) return;
    const chord = chords[bar % chords.length];
    const melody = phrases[bar % phrases.length];
    playNote(chord[0], nextBar, 2.18, .23);
    for (const [step, index] of [1,2,3,4,5,4,3,2].entries()) {
      playNote(chord[index], nextBar + step * beat / 2, 1.42, .13);
    }
    for (const [step, pitch] of melody.entries()) {
      playNote(pitch, nextBar + [0,1,2.5,3.5][step] * beat, 1.36, .083, true);
    }
    nextBar += beat * 4;
    bar++;
  }

  const timer = setInterval(schedule, 140);
  audio.resume().then(schedule).catch(() => {});
  addEventListener('pagehide', event => {
    if (event.persisted) return;
    clearInterval(timer);
    audio.close().catch(() => {});
  });
})();
