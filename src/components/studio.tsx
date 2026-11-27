import { useEffect, useRef, useState } from "react";
import { Download, Pause, Play } from "lucide-react";
import {
  PRESETS,
  bufferToWav,
  formatTime,
  makeImpulse,
  spatialMotion,
  type PresetId,
  type Spatial,
} from "@/lib/audio";

export type StudioApi = {
  applyPreset: (id: PresetId) => void;
  pick: () => void;
};

type Props = {
  apiRef: { current: StudioApi | null };
};

const BARS = 36;

export function Studio({ apiRef }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const bufferRef = useRef<AudioBuffer | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const lfoRef = useRef<OscillatorNode | null>(null);
  const nodesRef = useRef<{
    bass: BiquadFilterNode;
    dry: GainNode;
    wet: GainNode;
    pan: StereoPannerNode;
    master: GainNode;
    analyser: AnalyserNode;
  } | null>(null);
  const playRef = useRef({
    playing: false,
    startOffset: 0,
    startTime: 0,
    original: false,
  });
  const frameRef = useRef(0);
  const barsRef = useRef<HTMLDivElement>(null);

  const [fileName, setFileName] = useState("");
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [original, setOriginal] = useState(false);
  const [preset, setPreset] = useState<PresetId | null>("classic");
  const [spatial, setSpatial] = useState<Spatial>("off");
  const [speed, setSpeed] = useState(0.8);
  const [reverb, setReverb] = useState(45);
  const [bass, setBass] = useState(4);
  const [volume, setVolume] = useState(90);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [duration, setDuration] = useState(0);
  const [fadeIn, setFadeIn] = useState(true);
  const [fadeOut, setFadeOut] = useState(true);
  const [nowLabel, setNowLabel] = useState("0:00");
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState("Drop a track to begin");
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);

  const speedRef = useRef(speed);
  const reverbRef = useRef(reverb);
  const bassRef = useRef(bass);
  const volumeRef = useRef(volume);
  const trimStartRef = useRef(trimStart);
  const trimEndRef = useRef(trimEnd);
  const spatialRef = useRef(spatial);
  const fadeInRef = useRef(fadeIn);
  const fadeOutRef = useRef(fadeOut);
  speedRef.current = speed;
  reverbRef.current = reverb;
  bassRef.current = bass;
  volumeRef.current = volume;
  trimStartRef.current = trimStart;
  trimEndRef.current = trimEnd;
  spatialRef.current = spatial;
  fadeInRef.current = fadeIn;
  fadeOutRef.current = fadeOut;

  function ensureCtx() {
    if (!ctxRef.current) {
      ctxRef.current = new AudioContext();
    }
    if (ctxRef.current.state === "suspended") void ctxRef.current.resume();
    return ctxRef.current;
  }

  function stopNodes(reset: boolean) {
    const source = sourceRef.current;
    if (source) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        /* already stopped */
      }
      source.disconnect();
      sourceRef.current = null;
    }
    if (lfoRef.current) {
      try {
        lfoRef.current.stop();
      } catch {
        /* already stopped */
      }
      lfoRef.current.disconnect();
      lfoRef.current = null;
    }
    playRef.current.playing = false;
    setPlaying(false);
    cancelAnimationFrame(frameRef.current);
    if (reset) {
      setProgress(0);
      setNowLabel("0:00");
      paintBars(new Uint8Array(BARS));
    }
  }

  function paintBars(data: Uint8Array) {
    const root = barsRef.current;
    if (!root) return;
    const bars = root.children;
    for (let i = 0; i < bars.length; i++) {
      const value = data[i] ?? 0;
      (bars[i] as HTMLElement).style.height = `${Math.max(3, (value / 255) * 48)}px`;
    }
  }

  function wireSpatial(ctx: AudioContext, pan: StereoPannerNode, useOriginal: boolean) {
    if (lfoRef.current) {
      try {
        lfoRef.current.stop();
      } catch {
        /* ignore */
      }
      lfoRef.current.disconnect();
      lfoRef.current = null;
    }
    const mode = spatialRef.current;
    if (mode === "off" || useOriginal) {
      pan.pan.value = 0;
      return;
    }
    const motion = spatialMotion(mode);
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.type = "sine";
    lfo.frequency.value = motion.freq;
    depth.gain.value = motion.depth;
    lfo.connect(depth);
    depth.connect(pan.pan);
    lfo.start();
    lfoRef.current = lfo;
  }

  function tick() {
    const ctx = ctxRef.current;
    const buffer = bufferRef.current;
    const state = playRef.current;
    if (!ctx || !buffer || !state.playing) return;
    const rate = state.original ? 1 : speedRef.current;
    const elapsed = (ctx.currentTime - state.startTime) * rate;
    const start = trimStartRef.current;
    const end = trimEndRef.current || buffer.duration;
    const span = Math.max(0.1, end - start);
    const current = start + state.startOffset + elapsed;
    setProgress(Math.min(1, (state.startOffset + elapsed) / span));
    setNowLabel(formatTime(Math.min(current, end)));
    const analyser = nodesRef.current?.analyser;
    if (analyser) {
      const data = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteFrequencyData(data);
      const slim = new Uint8Array(BARS);
      for (let i = 0; i < BARS; i++) slim[i] = data[i] ?? 0;
      paintBars(slim);
    }
    frameRef.current = requestAnimationFrame(tick);
  }

  function startAt(offset: number) {
    const buffer = bufferRef.current;
    if (!buffer) return;
    const ctx = ensureCtx();
    stopNodes(false);
    const useOriginal = playRef.current.original;
    const rate = useOriginal ? 1 : speedRef.current;
    const start = Math.max(0, trimStartRef.current);
    const end = Math.min(buffer.duration, trimEndRef.current || buffer.duration);
    const playDur = Math.max(0.1, (end - start - offset) / rate);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;

    const bassFilter = ctx.createBiquadFilter();
    bassFilter.type = "lowshelf";
    bassFilter.frequency.value = 170;
    bassFilter.gain.value = useOriginal ? 0 : bassRef.current;

    const dry = ctx.createGain();
    const wet = ctx.createGain();
    const wetAmt = useOriginal ? 0 : reverbRef.current / 100;
    dry.gain.value = 1 - wetAmt * 0.65;
    wet.gain.value = wetAmt;

    const convolver = ctx.createConvolver();
    convolver.buffer = makeImpulse(ctx);

    const pan = ctx.createStereoPanner();
    const master = ctx.createGain();
    const vol = volumeRef.current / 100;
    master.gain.value = vol;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;

    source.connect(bassFilter);
    bassFilter.connect(dry);
    bassFilter.connect(convolver);
    convolver.connect(wet);
    dry.connect(pan);
    wet.connect(pan);
    pan.connect(analyser);
    analyser.connect(master);
    master.connect(ctx.destination);

    nodesRef.current = { bass: bassFilter, dry, wet, pan, master, analyser };
    wireSpatial(ctx, pan, useOriginal);

    const now = ctx.currentTime;
    if (!useOriginal && fadeInRef.current) {
      master.gain.setValueAtTime(0.001, now);
      master.gain.linearRampToValueAtTime(vol, now + 1.5);
    }
    if (!useOriginal && fadeOutRef.current && playDur > 3) {
      master.gain.setValueAtTime(vol, now + playDur - 2);
      master.gain.linearRampToValueAtTime(0.001, now + playDur);
    }

    source.start(0, start + offset);
    source.stop(now + playDur + 0.05);
    source.onended = () => {
      if (!playRef.current.playing) return;
      stopNodes(true);
    };
    sourceRef.current = source;
    playRef.current.startOffset = offset;
    playRef.current.startTime = now;
    playRef.current.playing = true;
    setPlaying(true);
    tick();
  }

  async function loadFile(file: File) {
    const looksAudio = file.type.startsWith("audio/") || /\.(mp3|wav|m4a|ogg|flac|aac)$/i.test(file.name);
    if (!looksAudio) {
      setStatus("Choose an audio file");
      return;
    }
    const ctx = ensureCtx();
    setBusy(true);
    setStatus("Decoding…");
    stopNodes(true);
    try {
      const copy = await file.arrayBuffer();
      const buffer = await ctx.decodeAudioData(copy);
      bufferRef.current = buffer;
      setFileName(file.name);
      setReady(true);
      setDuration(buffer.duration);
      setTrimStart(0);
      setTrimEnd(Number(buffer.duration.toFixed(1)));
      setStatus(`Ready · ${formatTime(buffer.duration)}`);
      document.getElementById("studio")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch {
      bufferRef.current = null;
      setReady(false);
      setStatus("Could not decode this file");
    } finally {
      setBusy(false);
    }
  }

  function applyPreset(id: PresetId) {
    const next = PRESETS.find((item) => item.id === id);
    if (!next) return;
    setPreset(id);
    setSpeed(next.speed);
    setReverb(next.reverb);
    setBass(next.bass);
    setSpatial(next.spatial);
    speedRef.current = next.speed;
    reverbRef.current = next.reverb;
    bassRef.current = next.bass;
    spatialRef.current = next.spatial;
    const live = nodesRef.current;
    if (live && playRef.current.playing && !playRef.current.original) {
      if (sourceRef.current) sourceRef.current.playbackRate.value = next.speed;
      const wetAmt = next.reverb / 100;
      live.dry.gain.value = 1 - wetAmt * 0.65;
      live.wet.gain.value = wetAmt;
      live.bass.gain.value = next.bass;
      if (ctxRef.current) wireSpatial(ctxRef.current, live.pan, false);
    }
  }

  useEffect(() => {
    apiRef.current = {
      applyPreset,
      pick: () => fileRef.current?.click(),
    };
    return () => {
      apiRef.current = null;
      stopNodes(true);
      void ctxRef.current?.close();
    };
    // mount only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onSpeed(value: number) {
    setSpeed(value);
    setPreset(null);
    speedRef.current = value;
    if (sourceRef.current && playRef.current.playing && !playRef.current.original) {
      sourceRef.current.playbackRate.value = value;
    }
  }

  function onReverb(value: number) {
    setReverb(value);
    setPreset(null);
    reverbRef.current = value;
    const live = nodesRef.current;
    if (live && !playRef.current.original) {
      const wetAmt = value / 100;
      live.dry.gain.value = 1 - wetAmt * 0.65;
      live.wet.gain.value = wetAmt;
    }
  }

  function onBass(value: number) {
    setBass(value);
    setPreset(null);
    bassRef.current = value;
    if (nodesRef.current && !playRef.current.original) nodesRef.current.bass.gain.value = value;
  }

  function onVolume(value: number) {
    setVolume(value);
    volumeRef.current = value;
    if (nodesRef.current) nodesRef.current.master.gain.value = value / 100;
  }

  async function download() {
    const buffer = bufferRef.current;
    const liveCtx = ctxRef.current;
    if (!buffer || !liveCtx) return;
    setBusy(true);
    setStatus("Rendering the WAV…");
    try {
      const rate = speedRef.current;
      const start = Math.max(0, trimStartRef.current);
      const end = Math.min(buffer.duration, trimEndRef.current || buffer.duration);
      const length = Math.max(0.2, (end - start) / rate);
      const sampleRate = liveCtx.sampleRate;
      const offline = new OfflineAudioContext(2, Math.ceil((length + 3) * sampleRate), sampleRate);
      const source = offline.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = rate;
      const bassFilter = offline.createBiquadFilter();
      bassFilter.type = "lowshelf";
      bassFilter.frequency.value = 170;
      bassFilter.gain.value = bassRef.current;
      const dry = offline.createGain();
      const wet = offline.createGain();
      const wetAmt = reverbRef.current / 100;
      dry.gain.value = 1 - wetAmt * 0.65;
      wet.gain.value = wetAmt;
      const convolver = offline.createConvolver();
      convolver.buffer = makeImpulse(offline);
      const pan = offline.createStereoPanner();
      const master = offline.createGain();
      const vol = volumeRef.current / 100;
      if (fadeInRef.current) {
        master.gain.setValueAtTime(0.001, 0);
        master.gain.linearRampToValueAtTime(vol, 1.5);
      } else {
        master.gain.value = vol;
      }
      if (fadeOutRef.current && length > 3) {
        master.gain.setValueAtTime(vol, length - 2);
        master.gain.linearRampToValueAtTime(0.001, length);
      }
      const motion = spatialMotion(spatialRef.current);
      if (motion.depth > 0) {
        const lfo = offline.createOscillator();
        const depth = offline.createGain();
        lfo.frequency.value = motion.freq;
        depth.gain.value = motion.depth;
        lfo.connect(depth);
        depth.connect(pan.pan);
        lfo.start();
      }
      source.connect(bassFilter);
      bassFilter.connect(dry);
      bassFilter.connect(convolver);
      convolver.connect(wet);
      dry.connect(pan);
      wet.connect(pan);
      pan.connect(master);
      master.connect(offline.destination);
      source.start(0, start, end - start);
      const rendered = await offline.startRendering();
      const blob = bufferToWav(rendered);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `AuraWave-${Date.now()}.wav`;
      link.click();
      URL.revokeObjectURL(url);
      setStatus("Download ready");
    } catch {
      setStatus("Render failed. Try a shorter trim.");
    } finally {
      setBusy(false);
    }
  }

  function seek(clientX: number, target: HTMLDivElement) {
    const buffer = bufferRef.current;
    if (!buffer) return;
    const rect = target.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const start = trimStartRef.current;
    const end = trimEndRef.current || buffer.duration;
    const at = start + pct * (end - start);
    if (playRef.current.playing) startAt(at - start);
    else {
      playRef.current.startOffset = at - start;
      setProgress(pct);
      setNowLabel(formatTime(at));
    }
  }

  const span = Math.max(duration, 0.001);
  const trimLeft = (trimStart / span) * 100;
  const trimWidth = Math.max(0, ((trimEnd || duration) - trimStart) / span) * 100;

  return (
    <div className="aw-studio-root">
      <input
        ref={fileRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac,.aac"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void loadFile(file);
        }}
      />

      <button
        type="button"
        className={`aw-drop${over ? " is-over" : ""}`}
        id="studio"
        onClick={() => fileRef.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          const file = event.dataTransfer.files[0];
          if (file) void loadFile(file);
        }}
      >
        <div>
          <p className="aw-kicker">Studio</p>
          <h2>Drop the track here</h2>
          <p>MP3, WAV, M4A, FLAC. It never leaves this browser.</p>
          {fileName ? <p className="aw-file">{fileName}</p> : null}
        </div>
        <div className="aw-row">
          <span className="aw-btn aw-btn-accent">Choose audio</span>
        </div>
      </button>

      <div className="aw-studio" id="studio-panel" hidden={!ready}>
        <div className="aw-time">
          <span>{nowLabel}</span>
          <span>{formatTime(duration)}</span>
        </div>
        <div
          className="aw-track"
          onClick={(event) => seek(event.clientX, event.currentTarget)}
          role="slider"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          tabIndex={0}
        >
          <div className="aw-trim" style={{ left: `${trimLeft}%`, width: `${trimWidth}%` }} />
          <div className="aw-progress" style={{ width: `${progress * 100}%` }} />
        </div>

        <div className="aw-row">
          <button
            type="button"
            className="aw-btn aw-btn-accent"
            disabled={!ready}
            onClick={() => {
              if (playing) stopNodes(true);
              else startAt(playRef.current.startOffset || 0);
            }}
          >
            {playing ? <Pause size={16} /> : <Play size={16} />}
            {playing ? "Stop" : "Play"}
          </button>
          <button
            type="button"
            className={`aw-btn aw-btn-ghost${original ? " is-on" : ""}`}
            onClick={() => {
              const ctx = ctxRef.current;
              const wasPlaying = playRef.current.playing;
              let offset = playRef.current.startOffset;
              if (wasPlaying && ctx) {
                const rate = playRef.current.original ? 1 : speedRef.current;
                offset += (ctx.currentTime - playRef.current.startTime) * rate;
              }
              const next = !playRef.current.original;
              playRef.current.original = next;
              setOriginal(next);
              if (wasPlaying) startAt(Math.max(0, offset));
            }}
          >
            {original ? "Hearing original" : "A/B original"}
          </button>
        </div>

        <div className="aw-viz" ref={barsRef} aria-hidden="true">
          {Array.from({ length: BARS }, (_, index) => (
            <div key={index} className="aw-bar" />
          ))}
        </div>

        <div className="aw-controls">
          <div className="aw-field">
            <header>
              <label>Presets</label>
            </header>
            <div className="aw-chips">
              {PRESETS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`aw-chip${preset === item.id ? " is-on" : ""}`}
                  onClick={() => applyPreset(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="aw-field">
            <header>
              <label>Space</label>
            </header>
            <div className="aw-chips">
              {(["off", "3d", "8d", "16d"] as Spatial[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={`aw-chip${spatial === mode ? " is-on" : ""}`}
                  onClick={() => {
                    setSpatial(mode);
                    spatialRef.current = mode;
                    if (ctxRef.current && nodesRef.current && playRef.current.playing) {
                      wireSpatial(ctxRef.current, nodesRef.current.pan, playRef.current.original);
                    }
                  }}
                >
                  {mode === "off" ? "Off" : mode.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          <Slider label="Speed" value={speed} min={0.5} max={1.4} step={0.01} text={`${speed.toFixed(2)}×`} onChange={onSpeed} />
          <Slider label="Reverb" value={reverb} min={0} max={100} step={1} text={`${reverb}%`} onChange={onReverb} />
          <Slider label="Bass" value={bass} min={0} max={14} step={1} text={`+${bass} dB`} onChange={onBass} />
          <Slider label="Volume" value={volume} min={0} max={100} step={1} text={`${volume}%`} onChange={onVolume} />

          <div className="aw-field">
            <header>
              <label>Trim, seconds</label>
            </header>
            <div className="aw-split">
              <div>
                <label htmlFor="trim-start">Start</label>
                <input
                  id="trim-start"
                  type="number"
                  min={0}
                  step={0.1}
                  value={trimStart}
                  onChange={(event) => setTrimStart(Number(event.target.value))}
                />
              </div>
              <div>
                <label htmlFor="trim-end">End</label>
                <input
                  id="trim-end"
                  type="number"
                  min={0}
                  step={0.1}
                  value={trimEnd}
                  onChange={(event) => setTrimEnd(Number(event.target.value))}
                />
              </div>
            </div>
          </div>

          <div className="aw-field">
            <header>
              <label>Fades</label>
            </header>
            <div className="aw-checks">
              <label>
                <input type="checkbox" checked={fadeIn} onChange={(event) => setFadeIn(event.target.checked)} />
                Fade in, 1.5s
              </label>
              <label>
                <input type="checkbox" checked={fadeOut} onChange={(event) => setFadeOut(event.target.checked)} />
                Fade out, 2s
              </label>
            </div>
          </div>

          <button type="button" className="aw-btn aw-btn-ghost aw-wide" disabled={!ready || busy} onClick={() => void download()}>
            <Download size={16} />
            Download WAV
          </button>
          <p className={`aw-status${busy ? " is-busy" : ""}`}>{status}</p>
        </div>
      </div>
    </div>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  text,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  text: string;
  onChange: (value: number) => void;
}) {
  return (
    <div className="aw-field">
      <header>
        <label>{label}</label>
        <span>{text}</span>
      </header>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  );
}
