export type Spatial = "off" | "3d" | "8d" | "16d";

export type PresetId = "classic" | "soft" | "heavy" | "nightcore" | "daycore" | "spatial";

export type Preset = {
  id: PresetId;
  label: string;
  blurb: string;
  speed: number;
  reverb: number;
  bass: number;
  spatial: Spatial;
};

export const PRESETS: Preset[] = [
  { id: "classic", label: "Slowed + Reverb", blurb: "The late-night classic", speed: 0.8, reverb: 45, bass: 4, spatial: "off" },
  { id: "soft", label: "Soft Dream", blurb: "Lighter room, easy pace", speed: 0.85, reverb: 32, bass: 2, spatial: "off" },
  { id: "heavy", label: "Heavy", blurb: "Deep, wide, and slow", speed: 0.68, reverb: 72, bass: 8, spatial: "off" },
  { id: "nightcore", label: "Nightcore", blurb: "Lifted and bright", speed: 1.28, reverb: 22, bass: 3, spatial: "off" },
  { id: "daycore", label: "Daycore", blurb: "Pulled down, still warm", speed: 0.62, reverb: 58, bass: 6, spatial: "off" },
  { id: "spatial", label: "8D Chill", blurb: "Sound that walks the room", speed: 0.82, reverb: 50, bass: 5, spatial: "8d" },
];

export function spatialMotion(mode: Spatial) {
  if (mode === "3d") return { freq: 0.08, depth: 0.7 };
  if (mode === "8d") return { freq: 0.15, depth: 0.95 };
  if (mode === "16d") return { freq: 0.22, depth: 1 };
  return { freq: 0, depth: 0 };
}

export function makeImpulse(ctx: BaseAudioContext, duration = 2.6, decay = 2.1) {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * duration);
  const impulse = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
  }
  return impulse;
}

export function bufferToWav(audio: AudioBuffer) {
  const numCh = audio.numberOfChannels;
  const sampleRate = audio.sampleRate;
  const len = audio.length;
  const bytes = len * numCh * 2;
  const buffer = new ArrayBuffer(44 + bytes);
  const view = new DataView(buffer);
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  write(0, "RIFF");
  view.setUint32(4, 36 + bytes, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numCh, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numCh * 2, true);
  view.setUint16(32, numCh * 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, bytes, true);
  const channels: Float32Array[] = [];
  for (let c = 0; c < numCh; c++) channels.push(audio.getChannelData(c));
  let offset = 44;
  for (let i = 0; i < len; i++) {
    for (let c = 0; c < numCh; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][i] ?? 0));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([buffer], { type: "audio/wav" });
}

export function formatTime(seconds: number) {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const rest = Math.floor(safe % 60);
  return `${minutes}:${rest.toString().padStart(2, "0")}`;
}
