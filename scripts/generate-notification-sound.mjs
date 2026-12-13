// scripts/generate-notification-sound.mjs
// Deterministic PCM WAV generator for the signature Ponpes At Tibyan notification chime.
// Produces identical crisp, pleasant, non-looping harmonic chime assets for both:
//   - public/sounds/tibyan-notification.wav (Desktop/PC & Mobile Web PWA)
//   - android/app/src/main/res/raw/tibyan_chime.wav (Native Android APK heads-up push)

import fs from 'node:fs';
import path from 'node:path';

const SAMPLE_RATE = 44100;
const CHANNELS = 1;
const BITS_PER_SAMPLE = 16;
const DURATION_SECONDS = 0.88;
const TOTAL_SAMPLES = Math.floor(SAMPLE_RATE * DURATION_SECONDS);

// Signature Ponpes At Tibyan 4-note ascending warm emerald bell triad (D5 -> F#5 -> A5 -> D6)
const NOTES = [
  { freq: 587.33, start: 0.0, duration: 0.34, gain: 0.42 }, // D5
  { freq: 739.99, start: 0.11, duration: 0.36, gain: 0.40 }, // F#5
  { freq: 880.0, start: 0.22, duration: 0.42, gain: 0.44 }, // A5
  { freq: 1174.66, start: 0.34, duration: 0.54, gain: 0.38 }, // D6
];

function synthesizeChimeSamples() {
  const samples = new Float32Array(TOTAL_SAMPLES);

  for (const note of NOTES) {
    const startIdx = Math.floor(note.start * SAMPLE_RATE);
    const lenIdx = Math.floor(note.duration * SAMPLE_RATE);
    const attackSamples = Math.max(1, Math.floor(0.008 * SAMPLE_RATE));

    for (let i = 0; i < lenIdx && startIdx + i < TOTAL_SAMPLES; i++) {
      const t = i / SAMPLE_RATE;
      const attack = i < attackSamples ? i / attackSamples : 1.0;
      const decay = Math.exp((-5.2 * t) / note.duration);
      const tailFade =
        lenIdx - i < SAMPLE_RATE * 0.03 ? (lenIdx - i) / (SAMPLE_RATE * 0.03) : 1.0;
      const envelope = attack * decay * tailFade;

      // Fundamental + gentle 2nd harmonic + shimmer 3rd harmonic for a warm bell timbre
      const fundamental = Math.sin(2 * Math.PI * note.freq * t);
      const secondHarmonic = 0.28 * Math.sin(2 * Math.PI * note.freq * 2 * t) * Math.exp(-8 * t);
      const thirdHarmonic = 0.08 * Math.sin(2 * Math.PI * note.freq * 3 * t) * Math.exp(-12 * t);

      samples[startIdx + i] += note.gain * envelope * (fundamental + secondHarmonic + thirdHarmonic);
    }
  }

  // Soft-limiter normalization to prevent any sample clipping while preserving fullness
  let maxAmp = 0;
  for (let i = 0; i < TOTAL_SAMPLES; i++) {
    const abs = Math.abs(samples[i]);
    if (abs > maxAmp) maxAmp = abs;
  }
  const scale = maxAmp > 0.88 ? 0.88 / maxAmp : 1.0;

  const pcm = Buffer.alloc(TOTAL_SAMPLES * 2);
  for (let i = 0; i < TOTAL_SAMPLES; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i] * scale));
    pcm.writeInt16LE(Math.round(clamped * 32767), i * 2);
  }
  return pcm;
}

function buildWavBuffer(pcmData) {
  const byteRate = SAMPLE_RATE * CHANNELS * (BITS_PER_SAMPLE / 8);
  const blockAlign = CHANNELS * (BITS_PER_SAMPLE / 8);
  const header = Buffer.alloc(44);

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmData.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM subchunk size
  header.writeUInt16LE(1, 20); // AudioFormat = 1 (PCM)
  header.writeUInt16LE(CHANNELS, 22);
  header.writeUInt32LE(SAMPLE_RATE, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(BITS_PER_SAMPLE, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmData.length, 40);

  return Buffer.concat([header, pcmData]);
}

const root = process.cwd();
const pcm = synthesizeChimeSamples();
const wavBuffer = buildWavBuffer(pcm);

const targets = [
  path.join(root, 'public', 'sounds', 'tibyan-notification.wav'),
  path.join(root, 'android', 'app', 'src', 'main', 'res', 'raw', 'tibyan_chime.wav'),
];

for (const target of targets) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, wavBuffer);
  console.log(`Generated ${path.relative(root, target)} (${wavBuffer.length} bytes)`);
}
