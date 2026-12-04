// =====================================================
//  SOUND SYSTEM
//  Every sound is created by code. No audio files needed!
// =====================================================

let audioCtx = null;       // the audio engine (created on the player's first key press or click)
let masterGain = null;     // main volume knob
let sfxGain = null;        // volume knob for sound effects
let musicGain = null;      // volume knob for the music
let noiseBuffer = null;    // a recording of random static, used for explosions
let muted = false;

const MUSIC_VOLUME = 0.3;


// ---------- 1. STARTING THE AUDIO ENGINE ----------
// Browsers refuse to play sound until the player has pressed a key or clicked.
// So we create the engine the first time that happens.
function startAudio() {
  if (audioCtx) {
    if (audioCtx.state === "suspended") audioCtx.resume();
    return;
  }

  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;           // very old browser: stay silent
  audioCtx = new AudioContextClass();

  // Wiring:  sfxGain ──┐
  //          musicGain ┴─→ masterGain ─→ compressor ─→ speakers
  const compressor = audioCtx.createDynamicsCompressor();   // stops loud sounds from distorting
  compressor.connect(audioCtx.destination);

  masterGain = audioCtx.createGain();
  masterGain.gain.value = muted ? 0 : 0.8;
  masterGain.connect(compressor);

  sfxGain = audioCtx.createGain();
  sfxGain.gain.value = 0.9;
  sfxGain.connect(masterGain);

  musicGain = audioCtx.createGain();
  musicGain.gain.value = MUSIC_VOLUME;
  musicGain.connect(masterGain);

  // Make 2 seconds of random static. Explosions are filtered static.
  const length = audioCtx.sampleRate * 2;
  noiseBuffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }

  startMusic();
}

function toggleMute() {
  muted = !muted;
  if (masterGain) {
    masterGain.gain.setTargetAtTime(muted ? 0 : 0.8, audioCtx.currentTime, 0.05);
  }
}

// Text for the little label in the corner of the screen
function soundLabel() {
  if (!audioCtx) return "Press any key to enable sound";
  return muted ? "[M]  SOUND OFF" : "[M]  SOUND ON";
}

// Stop the sound while the browser tab is hidden
document.addEventListener("visibilitychange", function () {
  if (!audioCtx) return;
  if (document.hidden) {
    audioCtx.suspend();
  } else {
    audioCtx.resume();
  }
});


// ---------- 2. BUILDING BLOCKS ----------

// A "tone": one oscillator (a buzzing wave) whose pitch slides from freq1 to freq2.
//   t        = when to start (in audio-clock seconds)
//   type     = wave shape: "sine" (smooth), "triangle" (soft), "square" (retro), "sawtooth" (harsh)
//   volume   = how loud, 0 to 1
//   destination = which volume knob it goes through
function playTone(t, freq1, freq2, duration, type, volume, destination) {
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq1, t);
  osc.frequency.exponentialRampToValueAtTime(freq2, t + duration);

  // The "envelope": quick fade in (no click), then fade out
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(volume, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

  osc.connect(gain);
  gain.connect(destination);
  osc.start(t);
  osc.stop(t + duration + 0.05);
}

// A burst of filtered static. "lowpass" keeps the deep rumble, "highpass" keeps the hiss.
function playNoise(t, duration, filterType, freq1, freq2, volume, destination) {
  const source = audioCtx.createBufferSource();
  source.buffer = noiseBuffer;

  const filter = audioCtx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.setValueAtTime(freq1, t);
  filter.frequency.exponentialRampToValueAtTime(freq2, t + duration);

  const gain = audioCtx.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(volume, t + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

  source.connect(filter);
  filter.connect(gain);
  gain.connect(destination);
  source.start(t, Math.random() * 0.5);     // start at a random spot in the static
  source.stop(t + duration + 0.05);
}


// ---------- 3. SOUND EFFECTS ----------
function playSound(name) {
  if (!audioCtx) return;                    // sound not enabled yet
  const t = audioCtx.currentTime;           // "now" on the audio clock

  if (name === "shoot") {
    playTone(t, 880, 220, 0.1, "square", 0.07, sfxGain);            // "pew"

  } else if (name === "hit") {
    playTone(t, 260, 120, 0.08, "triangle", 0.25, sfxGain);         // "tok"
    playNoise(t, 0.06, "highpass", 3000, 3000, 0.15, sfxGain);

  } else if (name === "explode") {
    playNoise(t, 0.5, "lowpass", 3000, 120, 0.7, sfxGain);          // rumbling boom
    playTone(t, 140, 35, 0.45, "sine", 0.5, sfxGain);

  } else if (name === "crash") {
    playNoise(t, 0.6, "lowpass", 2500, 90, 0.9, sfxGain);           // heavier crash
    playTone(t, 220, 40, 0.5, "sawtooth", 0.25, sfxGain);

  } else if (name === "gameover") {
    playTone(t,        440, 392, 0.35, "sawtooth", 0.2, sfxGain);   // sad falling notes
    playTone(t + 0.35, 330, 294, 0.35, "sawtooth", 0.2, sfxGain);
    playTone(t + 0.7,  262, 55,  1.0,  "sawtooth", 0.25, sfxGain);
    playNoise(t, 1.0, "lowpass", 2500, 60, 0.9, sfxGain);

  } else if (name === "levelup") {
    const notes = [523, 659, 784, 1047];                            // C, E, G, high C
    for (let i = 0; i < notes.length; i++) {
      playTone(t + i * 0.08, notes[i], notes[i], 0.2, "triangle", 0.3, sfxGain);
    }

  } else if (name === "start") {
    const notes = [392, 523, 659];                                  // G, C, E
    for (let i = 0; i < notes.length; i++) {
      playTone(t + i * 0.07, notes[i], notes[i], 0.15, "square", 0.08, sfxGain);
    }
  }
}


// ---------- 4. BACKGROUND MUSIC ----------
// A looping 4-chord song: A minor, F, C, G. Each chord lasts 8 steps.
// Each step plays a bass note, an arpeggio note, and some drums.

function midiToFreq(note) {
  return 440 * Math.pow(2, (note - 69) / 12);   // converts a piano key number to Hertz
}

const CHORDS = [
  [57, 60, 64, 69],     // A minor
  [53, 57, 60, 65],     // F major
  [60, 64, 67, 72],     // C major
  [55, 59, 62, 67]      // G major
];
const BASS_NOTES = [45, 41, 48, 43];
const ARP_PATTERN = [0, 1, 2, 3, 2, 1, 2, 1];   // which chord note to play at each step

let musicTempo = 1;       // 1 = normal speed. Goes up as the level rises.
let musicStep = 0;
let nextNoteTime = 0;
let musicTimer = null;

// Called by the game when the level changes: higher level = faster music (up to 1.6x)
function setMusicTempo(lvl) {
  musicTempo = Math.min(1.6, 1 + (lvl - 1) * 0.06);
}

// 1 = full volume, 0.15 = quiet (used on the game-over screen)
function setMusicLevel(v) {
  if (!musicGain) return;
  musicGain.gain.setTargetAtTime(MUSIC_VOLUME * v, audioCtx.currentTime, 0.3);
}

function startMusic() {
  if (!audioCtx || musicTimer) return;
  nextNoteTime = audioCtx.currentTime + 0.1;
  musicTimer = setInterval(scheduleMusic, 50);   // check every 50 milliseconds
}

// Notes are scheduled slightly BEFORE they play, using the audio clock,
// so the rhythm stays perfectly steady even if the game stutters.
function scheduleMusic() {
  if (nextNoteTime < audioCtx.currentTime) {
    nextNoteTime = audioCtx.currentTime + 0.05;  // we fell behind: catch up
  }

  while (nextNoteTime < audioCtx.currentTime + 0.2) {
    playMusicStep(musicStep, nextNoteTime);
    nextNoteTime += 0.25 / musicTempo;           // length of one step
    musicStep = (musicStep + 1) % 32;            // 4 chords x 8 steps, then loop
  }
}

function playMusicStep(step, t) {
  const chordIndex = Math.floor(step / 8);       // which chord: 0 to 3
  const i = step % 8;                            // position inside the chord: 0 to 7

  // Bass: on every even step
  if (i % 2 === 0) {
    const bassFreq = midiToFreq(BASS_NOTES[chordIndex]);
    playTone(t, bassFreq, bassFreq, 0.22, "triangle", 0.35, musicGain);
  }

  // Arpeggio: one note every step
  const arpFreq = midiToFreq(CHORDS[chordIndex][ARP_PATTERN[i]]);
  playTone(t, arpFreq, arpFreq, 0.16, "square", 0.06, musicGain);

  // Kick drum: steps 0 and 4
  if (i === 0 || i === 4) {
    playTone(t, 150, 45, 0.16, "sine", 0.6, musicGain);
  }

  // Hi-hat: every odd step
  if (i % 2 === 1) {
    playNoise(t, 0.05, "highpass", 7000, 7000, 0.12, musicGain);
  }
}

// ---------- 5. POWER-UP SOUNDS (added in Step 10) ----------
function playPowerSound(name) {
  if (!audioCtx) return;
  const t = audioCtx.currentTime;

  if (name === "drop") {
    // a soft "bloop" when a power-up appears
    playTone(t, 500, 1000, 0.15, "sine", 0.15, sfxGain);

  } else if (name === "powerup") {
    // a sparkly rising arpeggio: three notes, each with a higher "shimmer" layer on top
    const notes = [660, 880, 1320];
    for (let i = 0; i < notes.length; i++) {
      playTone(t + i * 0.06, notes[i], notes[i] * 1.02, 0.18, "sine", 0.28, sfxGain);
      playTone(t + i * 0.06, notes[i] * 2, notes[i] * 2, 0.12, "triangle", 0.08, sfxGain);
    }

  } else if (name === "shieldbreak") {
    // glassy hiss plus a falling zap
    playNoise(t, 0.25, "highpass", 4000, 800, 0.5, sfxGain);
    playTone(t, 900, 150, 0.3, "sawtooth", 0.2, sfxGain);
  }
}