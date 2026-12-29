import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Pace, Quality } from '../types';

export type Channel = 'ambience' | 'music' | 'effects';
export interface Settings {
  quality: Quality;
  pace: Pace;
  reducedMotion: boolean;
  labels: boolean;
  muted: boolean;
  volume: Record<Channel, number>;
  channelMuted: Record<Channel, boolean>;
  set(patch: Partial<Pick<Settings, 'quality' | 'pace' | 'reducedMotion' | 'labels' | 'muted'>>): void;
  setVolume(c: Channel, v: number): void;
  toggleChannel(c: Channel): void;
}

/** A first guess; the player can change it at any time. */
export function guessQuality(): Quality {
  if (typeof navigator === 'undefined') return 'medium';
  const cores = navigator.hardwareConcurrency || 4, touch = navigator.maxTouchPoints > 1, small = Math.min(screen.width, screen.height) < 700;
  if (cores <= 4 && (touch || small)) return 'low';
  return touch || cores < 8 ? 'medium' : 'high';
}
const calm = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const useSettings = create<Settings>()(persist((set) => ({
  quality: guessQuality(),
  pace: 'cinematic',
  reducedMotion: calm(),
  labels: true,
  muted: false,
  volume: { ambience: 0.6, music: 0.35, effects: 0.75 },
  channelMuted: { ambience: false, music: false, effects: false },
  set: (patch) => set(patch),
  setVolume: (c, v) => set((s) => ({ volume: { ...s.volume, [c]: Math.min(1, Math.max(0, v)) }, channelMuted: { ...s.channelMuted, [c]: v <= 0 ? s.channelMuted[c] : false } })),
  toggleChannel: (c) => set((s) => ({ channelMuted: { ...s.channelMuted, [c]: !s.channelMuted[c] } })),
}), { name: 'catfishing-settings', version: 1, storage: createJSONStorage(() => localStorage) }));
