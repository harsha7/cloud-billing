// Shared Keep / Delete decisions on cleanup findings, stored by the GCP function
// (mode "decisions" / "decide") so the whole team sees the same status.
import { useEffect, useState } from 'react';
import { withAuth } from './auth';

const DECISIONS_ENDPOINT = 'https://cloudspend-gcp-krrm524kja-pd.a.run.app';

export type Decision = 'keep' | 'delete' | 'done' | '';
export type DecisionItem = { decision: Decision; by: string; at: string; label?: string; note?: string };
type State = { items: Record<string, DecisionItem>; status: 'loading' | 'ready' | 'unavailable'; error?: string; errorKey?: string };

let state: State = { items: {}, status: 'loading' };
const listeners = new Set<(s: State) => void>();
const emit = () => listeners.forEach(l => l(state));
let inflight: Promise<void> | null = null;
let lastLoad = 0;

async function call(body: object) {
  const r = await fetch(DECISIONS_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(withAuth(body)) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}

export function loadDecisions(force = false): Promise<void> {
  if (inflight) return inflight;
  if (!force && Date.now() - lastLoad < 15000 && state.status === 'ready') return Promise.resolve();
  inflight = (async () => {
    try {
      const j = await call({ mode: 'decisions' });
      // An older function that doesn't know this mode answers with billing data instead
      state = j && typeof j.items === 'object' && !Array.isArray(j.items)
        ? { items: j.items, status: 'ready' }
        : { ...state, status: 'unavailable', error: 'The GCP function needs the update that stores decisions.' };
    } catch (e: any) {
      state = { ...state, status: state.status === 'ready' ? 'ready' : 'unavailable', error: e?.message || String(e) };
    } finally {
      lastLoad = Date.now(); inflight = null; emit();
    }
  })();
  return inflight;
}

export async function saveDecision(key: string, decision: Decision, label: string) {
  const prev = state.items[key];
  const items = { ...state.items };
  if (decision) items[key] = { decision, by: 'you', at: new Date().toISOString(), label };
  else delete items[key];
  state = { ...state, items, error: undefined, errorKey: undefined }; emit();
  try {
    const j = await call({ mode: 'decide', key, decision, label });
    if (!j || j.key !== key) throw new Error('The GCP function needs the update that stores decisions.');
    const next = { ...state.items };
    if (j.item) next[key] = j.item; else delete next[key];
    state = { ...state, items: next }; emit();
  } catch (e: any) {
    const back = { ...state.items };
    if (prev) back[key] = prev; else delete back[key];
    state = { ...state, items: back, error: `Could not save: ${e?.message || e}`, errorKey: key }; emit();
  }
}

/** Shared decisions, refreshed every minute while a findings table is on screen. */
export function useDecisions() {
  const [s, setS] = useState(state);
  useEffect(() => {
    listeners.add(setS);
    loadDecisions();
    const t = setInterval(() => loadDecisions(true), 60000);
    return () => { listeners.delete(setS); clearInterval(t); };
  }, []);
  return s;
}
