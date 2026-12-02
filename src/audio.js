// SPDX-License-Identifier: Apache-2.0
import { pieces } from './simulation.js';

const asset = name => `${import.meta.env.BASE_URL}audio/${name}.mp3`;
const preferenceKey = 'feud-forge:audio';
const defaults = { music: 45, effects: 75, muted: false };
const cueProfiles = {
  select: { samples: ['select'], volume: .24, delay: .12 },
  order: { samples: ['order'], volume: .23, delay: .12 },
  denied: { samples: ['denied'], volume: .23, delay: .3 },
  crossbow: { samples: ['crossbow', 'crossbow-2'], volume: .49, delay: .16 },
  swing: { samples: ['spear', 'spear-2'], volume: .29, delay: .22 },
  impact: { samples: ['metal'], volume: .3, delay: .2 },
  siege: { samples: ['stone'], volume: .46, delay: .38 },
  wood: { samples: ['wood'], volume: .24, delay: .45 },
  march: { samples: ['step-1', 'step-2'], volume: .17, delay: .26 },
  hoofbeats: { samples: ['horse'], volume: .24, delay: 1.15 },
};

function readSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(preferenceKey));
    return {
      music: level(saved?.music, defaults.music),
      effects: level(saved?.effects, defaults.effects),
      muted: saved?.muted === true,
    };
  } catch {
    return { ...defaults };
  }
}

function level(value, fallback) {
  return Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : fallback;
}

function gainFor(value) {
  return (value / 100) ** 1.7;
}

function volumeAt(distance, radius) {
  if (distance > radius) return 0;
  return (1 - (distance / radius) ** 2) ** 2;
}

export class GameAudio {
  constructor() {
    this.settings = readSettings();
    this.track = 'bards-tale';
    this.samples = new Map();
    this.lastCue = new Map();
    this.listener = { x: 0, z: 0, heading: 0, radius: 43 };
    this.combatUntil = 0;
    this.activeEffects = 0;
  }

  unlock() {
    if (document.hidden || this.resuming || (!this.settings.music && !this.settings.effects) || this.settings.muted) return;
    if (!this.context) {
      const Context = window.AudioContext ?? window.webkitAudioContext;
      if (!Context) return;
      try { this.context = new Context(); }
      catch { return; }
      this.music = this.context.createGain();
      this.effects = this.context.createGain();
      this.riverGain = this.context.createGain();
      this.riverGain.gain.value = 0;
      const mix = this.context.createDynamicsCompressor();
      mix.threshold.value = -12;
      mix.ratio.value = 4;
      this.music.connect(mix);
      this.effects.connect(mix);
      this.riverGain.connect(this.effects);
      mix.connect(this.context.destination);
      this.applyLevels();
    }
    if (this.context.state === 'running') {
      this.startLayers();
    } else {
      this.resuming = this.context.resume()
        .then(() => { if (!document.hidden) this.startLayers(); })
        .catch(() => {})
        .finally(() => { this.resuming = null; });
    }
  }

  visibilityChanged() {
    if (document.hidden) {
      void this.context?.suspend().catch(() => {});
    } else if (this.context) {
      this.unlock();
    }
  }

  setSettings(values) {
    this.settings = { ...this.settings, ...values };
    try { localStorage.setItem(preferenceKey, JSON.stringify(this.settings)); }
    catch { /* Audio preferences still apply for this tab. */ }
    if (this.context) this.applyLevels();
    this.unlock();
  }

  applyLevels() {
    const { music, effects, muted } = this.settings;
    const now = this.context.currentTime;
    this.music.gain.setTargetAtTime(muted ? 0 : gainFor(music), now, .025);
    this.effects.gain.setTargetAtTime(muted ? 0 : gainFor(effects), now, .025);
  }

  buffer(name) {
    if (!this.samples.has(name)) {
      this.samples.set(name, fetch(asset(name)).then(response => {
        if (!response.ok) throw new Error('Audio file unavailable');
        return response.arrayBuffer();
      }).then(bytes => this.context.decodeAudioData(bytes)).catch(() => null));
    }
    return this.samples.get(name);
  }

  startLayers() {
    const { music, effects, muted } = this.settings;
    if (muted) return;
    if (music) this.playTrack();
    if (effects && !this.riverRequested) {
      this.riverRequested = true;
      void this.buffer('river').then(buffer => {
        if (!buffer) return;
        const source = this.context.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        source.connect(this.riverGain);
        source.start();
      });
    }
  }

  setTrack(name) {
    if (this.track === name) return;
    this.track = name;
    if (this.context?.state === 'running') this.playTrack();
  }

  playTrack() {
    if (this.settings.muted || !this.settings.music || this.musicVoice?.name === this.track ||
        this.loadingTrack === this.track) return;
    const name = this.track;
    this.loadingTrack = name;
    void this.buffer(name).then(buffer => {
      if (this.loadingTrack === name) this.loadingTrack = null;
      if (!buffer || this.track !== name || this.musicVoice?.name === name) return;
      const { currentTime: now } = this.context;
      const source = this.context.createBufferSource();
      const volume = this.context.createGain();
      const voice = { name, source, volume, fadeInAt: now, fadeInTime: 1.15 };
      source.buffer = buffer;
      source.loop = name === 'bards-tale' || name === 'battle';
      volume.gain.setValueAtTime(0, now);
      volume.gain.linearRampToValueAtTime(1, now + voice.fadeInTime);
      source.connect(volume).connect(this.music);
      if (this.musicVoice) {
        const old = this.musicVoice;
        const gain = Math.min(1, (now - old.fadeInAt) / old.fadeInTime);
        old.volume.gain.cancelScheduledValues(now);
        old.volume.gain.setValueAtTime(gain, now);
        old.volume.gain.linearRampToValueAtTime(0, now + 1);
        old.source.stop(now + 1.02);
      }
      this.musicVoice = voice;
      source.onended = () => {
        source.disconnect();
        volume.disconnect();
        if (this.musicVoice !== voice) return;
        this.musicVoice = null;
        if (this.track === name) this.setTrack('bards-tale');
      };
      source.start();
    });
  }

  setListener(focus, heading, zoom, config) {
    const radius = 30 / Math.sqrt(zoom) + 11;
    this.listener = { x: focus.x, z: focus.z, heading, radius };
    if (!this.context) return;
    const distance = Math.max(config.riverLeft - focus.x, focus.x - config.riverRight, 0);
    const shoreVolume = .22 * Math.exp(-distance / 7) * Math.min(1, .46 + .18 * Math.log2(1 + zoom));
    this.riverGain.gain.setTargetAtTime(shoreVolume, this.context.currentTime, .17);
  }

  cue(name, position) {
    if (!this.context || document.hidden || this.settings.muted || !this.settings.effects) return;
    const profile = cueProfiles[name];
    const now = performance.now() / 1000;
    if (now - (this.lastCue.get(name) ?? -Infinity) < profile.delay) return;
    let attenuation = 1;
    let pan = 0;
    if (position) {
      const { x, z, heading, radius } = this.listener;
      const dx = position.x - x;
      const dz = position.z - z;
      attenuation = volumeAt(Math.hypot(dx, dz), radius);
      pan = Math.max(-.85, Math.min(.85, (dx * Math.cos(heading) - dz * Math.sin(heading)) / radius));
    }
    if (attenuation < .02) return;
    this.lastCue.set(name, now);
    const index = Math.floor(Math.random() * profile.samples.length);
    void this.buffer(profile.samples[index]).then(buffer => {
      if (!buffer || this.context.state !== 'running' || document.hidden ||
          this.activeEffects >= 13 || performance.now() / 1000 - now > .55) return;
      const source = this.context.createBufferSource();
      const volume = this.context.createGain();
      source.buffer = buffer;
      source.playbackRate.value = position && name !== 'hoofbeats' ? 0.91 + Math.random() * .18 : 1;
      volume.gain.value = profile.volume * attenuation;
      const output = position && this.context.createStereoPanner?.();
      source.connect(volume);
      if (output) {
        output.pan.value = pan;
        volume.connect(output).connect(this.effects);
      } else volume.connect(this.effects);
      this.activeEffects++;
      source.onended = () => {
        this.activeEffects--;
        source.disconnect();
        volume.disconnect();
        output?.disconnect?.();
      };
      source.start();
    });
  }

  reset() {
    this.previous = null;
    this.combatUntil = 0;
    this.setTrack('bards-tale');
  }

  observe(next) {
    const prev = this.previous;
    if (prev?.tick === next.tick && prev.side === next.side) return;
    this.previous = next;
    if (next.winner) {
      if (!prev?.winner) this.setTrack(next.winner === 3 ? 'bards-tale' : next.winner === next.side ? 'victory' : 'defeat');
      return;
    }
    if (prev && next.tick < prev.tick) {
      this.combatUntil = 0;
      this.setTrack('bards-tale');
    }
    if (!prev || prev.side !== next.side || next.tick < prev.tick || next.tick - prev.tick > 8) return;

    const older = new Map(prev.units.map(unit => [unit.id, unit]));
    const closest = new Map();
    const distance = unit => Math.hypot(unit.x - this.listener.x, unit.z - this.listener.z);
    const add = (key, unit) => {
      const meters = distance(unit);
      if (!closest.has(key) || meters < closest.get(key).meters) closest.set(key, { unit, meters });
    };
    const hit = unit => {
      add(pieces[unit.kind].mobile ? 'impact' : 'siege', unit);
      if (unit.owner === next.side || distance(unit) < this.listener.radius) this.combatUntil = next.tick + 72;
    };
    for (const unit of next.units) {
      const before = older.get(unit.id);
      older.delete(unit.id);
      const owned = unit.owner === next.side;
      if (!before || before.kind !== unit.kind) {
        if (owned && !unit.construction) add('order', unit);
        continue;
      }
      if (unit.hp < before.hp - .01) hit(unit);
      if (unit.reload > before.reload && [3, 4, 7, 9, 11].includes(unit.kind)) {
        add(unit.kind === 4 || unit.kind === 7 ? 'crossbow' : unit.kind === 9 ? 'siege' : 'swing', unit);
      }
      if (owned && (before.construction && !unit.construction ||
          unit.kind === 2 && unit.action === 2 && unit.target > 6 && unit.cargo > before.cargo)) {
        add('wood', unit);
      }
      if (pieces[unit.kind].mobile && Math.hypot(unit.x - before.x, unit.z - before.z) > .08 && distance(unit) < 21) {
        add(unit.kind === 11 ? 'hoofbeats' : 'march', unit);
      }
    }
    for (const unit of older.values()) if (unit.owner === next.side && !unit.construction) hit(unit);
    if (next.upgrades.some((complete, index) => complete && !prev.upgrades[index])) this.cue('order');
    for (const [name, { unit }] of closest) this.cue(name, unit);
    this.setTrack(next.tick < this.combatUntil ? 'battle' : 'bards-tale');
  }
}
