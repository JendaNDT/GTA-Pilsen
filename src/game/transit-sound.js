// Zvuk tramvají, trolejbusů a autobusů z nahrávek (balík `mhd`).
// Vrstvy: `druh: "stani"` (ventilace, kompresor, volnoběh) a `druh: "jizda"` (motory a kola,
// `rychlost` = rychlost vozu při nahrávání v m/s). Profil je typ linky: tram, trolleybus, bus.
import { soundChannel } from './sound-design.js';

const MIN_RATE = 0.7;
const MAX_RATE = 1.35;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

// model: vůz v rámci typu (u tramvaje `tatra` nebo `forcity`). Vrstvy jiného vozu (`vuz`) se
// vynechají, vrstvy bez `vuz` platí pro všechny vozy typu. Neznámý model dostane první vůz z balíku,
// aby nehrály dvě jízdy zároveň.
export function transitLayers(index, type, model) {
  const all = Object.entries(index?.vrstvy ?? {})
    .filter(([, layer]) => layer.profil === type && (layer.druh === 'stani' || layer.druh === 'jizda'))
    .map(([name, layer]) => ({ name, ...layer }));
  const models = all.map((layer) => layer.vuz).filter(Boolean);
  if (!models.length) return all;
  const wanted = models.includes(model) ? model : models[0];
  return all.filter((layer) => !layer.vuz || layer.vuz === wanted);
}

// Model vozu pro výběr nahrávky: tramvaj Tatra T3, nebo nízkopodlažní článková (ForCity).
export function transitModel(vehicle) {
  if (!vehicle?.isTram) return undefined;
  return vehicle.isTatra ? 'tatra' : 'forcity';
}

// Hlasitost a rychlost přehrávání každé vrstvy. speed v m/s, accel 0–1 (rozjezd).
// Stání u tramvaje a trolejbusu s rozjezdem utichá; autobusu motor běží pořád a s plynem sílí.
export function transitMix(type, layers, speed, accel = 0) {
  const v = Math.max(0, Number.isFinite(speed) ? speed : 0);
  const push = clamp(Number.isFinite(accel) ? accel : 0, 0, 1);
  const moving = Math.min(1, v / 4) ** 0.7;
  return layers.map((layer) => {
    if (layer.druh === 'stani') {
      const gain = type === 'bus' ? 0.65 + 0.35 * push : 0.55 * (1 - Math.min(1, v / 3));
      const rate = type === 'bus' ? 1 + 0.25 * push + 0.15 * Math.min(1, v / 12) : 1;
      return { gain, rate: clamp(rate, MIN_RATE, MAX_RATE) };
    }
    const reference = layer.rychlost || 10;
    const rate = clamp(0.75 + 0.25 * (v / reference) + 0.05 * push, MIN_RATE, MAX_RATE);
    return { gain: moving * (0.8 + 0.2 * push), rate };
  });
}

let phase = 0;

export class SampleTransitVoice {
  constructor(ctx, master, samples, type, model) {
    this.channel = soundChannel(ctx, master);
    this.type = type;
    const { data } = samples;
    this.layers = transitLayers(data.index, type, model);
    this.voices = this.layers.map((layer) => {
      const source = ctx.createBufferSource();
      source.buffer = data.buffer;
      source.loop = true;
      source.loopStart = layer.zacatek + data.offset;
      source.loopEnd = layer.konec + data.offset;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      source.connect(gain).connect(this.channel.input);
      phase = (phase + 0.618034) % 1;
      source.start(0, source.loopStart + phase * (layer.konec - layer.zacatek));
      return { source, gain };
    });
  }

  update(state, field, ctx) {
    const t = ctx.currentTime;
    this.channel.apply(field, t, true);
    this.mix = transitMix(this.type, this.layers, state.speed, state.power);
    this.mix.forEach((entry, i) => {
      this.voices[i].gain.gain.setTargetAtTime(0.5 * (this.trim ?? 1) * entry.gain, t, 0.15);
      this.voices[i].source.playbackRate.setTargetAtTime(entry.rate * (state.pitch ?? 1), t, 0.2);
    });
  }

  dispose() {
    for (const { source, gain } of this.voices) {
      source.stop();
      source.disconnect();
      gain.disconnect();
    }
    this.channel.disconnect();
  }
}
