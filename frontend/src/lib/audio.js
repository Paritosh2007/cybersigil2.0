// One <audio> element, one Web Audio graph: audio -> analyser -> speakers.
// The graph is created lazily on the first user gesture (browser autoplay policy).

let audio = null;
let ctx = null;
let analyser = null;

export function getAudio() {
  if (!audio) {
    audio = new Audio();
    audio.crossOrigin = "anonymous";
    audio.preload = "auto";
  }
  return audio;
}

export function ensureGraph() {
  const a = getAudio();
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    const src = ctx.createMediaElementSource(a);
    analyser = ctx.createAnalyser();
    analyser.fftSize = 1024; // 512 bins
    analyser.smoothingTimeConstant = 0.55; // low smoothing so beats stay sharp; the visuals smooth themselves
    src.connect(analyser);
    analyser.connect(ctx.destination);
  }
  if (ctx.state === "suspended") ctx.resume();
  return analyser;
}

export const BIN_COUNT = 512;

// Fills `out` (Uint8Array(512)) with the current spectrum. Returns false if nothing is live.
export function sampleSpectrum(out) {
  if (!analyser) return false;
  analyser.getByteFrequencyData(out);
  return true;
}

// Rough band energies (0..1) from a spectrum.
export function bands(freq) {
  const avg = (a, b) => {
    let s = 0;
    for (let i = a; i < b; i++) s += freq[i];
    return s / (b - a) / 255;
  };
  return {
    bass: Math.min(1, avg(1, 7) * 1.15),
    mid: Math.min(1, avg(7, 48) * 1.4),
    treble: Math.min(1, avg(48, 220) * 2.2),
  };
}
