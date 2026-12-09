// Reset one lecture (brick) without touching the rest of the QBank (2026-12-08).
// Source of truth: C:/study-tools/_shared/react/topicReset.ts, copied by
// _shared/sync_react.py to src/utils/topicReset.ts in every QBank.
//
// hooks/useTopicProgress publishes which question ids belong to which topic
// once the question files load; the picker's per-lecture Reset button calls
// resetTopic(), and hooks/useProgress listens for the event and clears those
// answers (leaving a reset marker so a synced device can't bring them back).

let idsByTopic = new Map<string, string[]>();

export const RESET_EVENT = 'at-reset-topic';

export interface ResetDetail { topicId: string; ids: string[] }

export function publishTopicIds(map: Map<string, { all: string[] }>) {
  idsByTopic = new Map(Array.from(map, ([k, v]) => [k, v.all]));
}

export function topicQuestionIds(topicId: string): string[] {
  return idsByTopic.get(topicId) ?? [];
}

export function resetTopic(topicId: string) {
  const ids = topicQuestionIds(topicId);
  if (!ids.length) return;
  window.dispatchEvent(new CustomEvent<ResetDetail>(RESET_EVENT, { detail: { topicId, ids } }));
}
