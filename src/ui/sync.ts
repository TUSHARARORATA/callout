import type { ScoreEntry } from '../engine/leaderboard';

/** Messages between the game window and the leaderboard window. Same machine, no network. */
export type LiveMessage =
  | { type: 'live'; score: number; phase: string; remainingMs: number; streak: number; paceRank: number; call: string | null }
  | { type: 'screen'; screen: string }
  | { type: 'saved'; entry: ScoreEntry; rank: number }
  | { type: 'cleared' };

export const CHANNEL = 'callout.v1.live';

export function openChannel(onMessage?: (m: LiveMessage) => void) {
  const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL) : null;
  if (bc && onMessage) bc.onmessage = (e) => onMessage(e.data as LiveMessage);
  return {
    post(m: LiveMessage) {
      bc?.postMessage(m);
    },
    close() {
      bc?.close();
    },
  };
}
