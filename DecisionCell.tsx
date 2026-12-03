import React from 'react';
import { Decision, saveDecision, useDecisions } from './decisions';

const OPTIONS: { value: Decision; label: string; cls: string }[] = [
  { value: '', label: 'Undecided', cls: 'bg-white text-slate-500 border-slate-200' },
  { value: 'keep', label: 'Keep', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { value: 'delete', label: 'Delete', cls: 'bg-red-50 text-red-700 border-red-200' },
  { value: 'done', label: 'Deleted ✓', cls: 'bg-slate-100 text-slate-600 border-slate-300' },
];

const shortWho = (who: string) => (who || '').split('@')[0];
const when = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

/** Team decision for one cleanup finding: Undecided / Keep / Delete / Deleted, with who and when. */
export default function DecisionCell({ itemKey, label }: { itemKey: string; label: string }) {
  const { items, status, error, errorKey } = useDecisions();
  const item = items[itemKey];
  const value: Decision = item?.decision || '';
  const opt = OPTIONS.find(o => o.value === value) || OPTIONS[0];
  if (status === 'unavailable') {
    return <span className="text-[11px] font-bold text-slate-300" title={error}>Not available yet</span>;
  }
  return (
    <div className="min-w-[8.5rem]">
      <select
        value={value}
        disabled={status === 'loading'}
        onChange={e => saveDecision(itemKey, e.target.value as Decision, label)}
        className={`w-full px-3 py-1.5 rounded-xl border text-[11px] font-black uppercase tracking-wider outline-none cursor-pointer disabled:opacity-50 ${opt.cls}`}
      >
        {OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {item && <div className="text-[10px] font-bold text-slate-400 mt-1 whitespace-nowrap">{shortWho(item.by)} · {when(item.at)}</div>}
      {error && errorKey === itemKey && <div className="text-[10px] font-bold text-rose-600 mt-1 max-w-[12rem]">{error}</div>}
    </div>
  );
}
