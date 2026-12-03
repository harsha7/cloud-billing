import React, { useEffect, useMemo, useState } from 'react';
import { ShieldAlert, RefreshCw, Search, AlertTriangle, CheckCircle2, ExternalLink, Server, Cloud } from 'lucide-react';
import { withAuth } from './auth';

// Security & Status: Oracle Linux 8/9 security advisories (ELSA), AWS region events and
// Oracle Cloud region incidents. Data comes from public feeds, gathered by the GCP function.
const ENDPOINT = 'https://cloudspend-gcp-krrm524kja-pd.a.run.app';

// Regions RedIron runs in, highlighted as "your region"
const MY_AWS = ['ca-central-1', 'us-east-1', 'us-east-2', 'us-west-2'];
const MY_OCI = ['ca-toronto-1', 'us-ashburn-1', 'us-chicago-1', 'us-phoenix-1', 'us-sanjose-1'];

type Advisory = { id: string; severity: string; versions: string[]; package: string; title: string; cves: string[]; date: string; url: string };
type AwsEvent = { id: string; region: string; region_name: string; service: string; summary: string; status: string; severity: string; active: boolean; started: string; updated: string; latest: string };
type OciIssue = { region: string; region_name: string; service: string; status: string };
type OciIncident = { id: string; title: string; status: string; start: string; end: string; regions: { name: string; code: string }[]; services: string[]; message: string; impact: string; root_cause: string };
type SecData = {
  generated_at: string; days: number; errors: string[];
  oracle_linux: Advisory[];
  aws: { current: AwsEvent[]; recent: AwsEvent[] };
  oci: { current: OciIssue[]; incidents: OciIncident[] };
};

const cache: Record<number, { at: number; data: SecData }> = {};

const SEV_ORDER = ['Critical', 'Important', 'Moderate', 'Low', 'Unrated'];
const sevBadge = (s: string) => ({
  Critical: 'bg-red-600 text-white', Important: 'bg-red-50 text-red-700', Moderate: 'bg-amber-50 text-amber-700',
  Low: 'bg-slate-100 text-slate-600', disruption: 'bg-red-600 text-white', degradation: 'bg-amber-100 text-amber-800',
  informational: 'bg-blue-50 text-blue-700', resolved: 'bg-emerald-50 text-emerald-700',
} as Record<string, string>)[s] || 'bg-slate-100 text-slate-600';
const fmt = (iso: string, withTime = false) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', withTime ? { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' } : { month: 'short', day: 'numeric', year: 'numeric' });
};
const duration = (a: string, b: string) => {
  const ms = new Date(b).getTime() - new Date(a).getTime();
  if (!a || !b || isNaN(ms) || ms <= 0) return '';
  const h = ms / 3600000;
  return h < 1 ? `${Math.round(h * 60)} min` : h < 48 ? `${h.toFixed(h < 10 ? 1 : 0)} h` : `${Math.round(h / 24)} days`;
};
const Mine = () => <span className="ml-2 px-2 py-0.5 rounded-full bg-blue-600 text-white text-[9px] font-black uppercase tracking-wider">Your region</span>;

export default function SecurityTab({ provider }: { provider: 'aws' | 'oci' | 'gcp' }) {
  const [days, setDays] = useState(90);
  const [data, setData] = useState<SecData | null>(cache[90]?.data || null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [section, setSection] = useState<'ol' | 'aws' | 'oci'>(provider === 'aws' ? 'aws' : provider === 'oci' ? 'oci' : 'ol');
  const [ver, setVer] = useState<'all' | '8' | '9'>('all');
  const [sev, setSev] = useState<string>('all');
  const [q, setQ] = useState('');
  const [mineOnly, setMineOnly] = useState(false);

  const load = async (d = days, force = false) => {
    const hit = cache[d];
    if (!force && hit && Date.now() - hit.at < 10 * 60 * 1000) { setData(hit.data); return; }
    setLoading(true); setError(null);
    try {
      const r = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(withAuth({ mode: 'security', days: d })) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      if (!j.oracle_linux || !j.aws || !j.oci) throw new Error('The GCP function needs the update that adds security data.');
      cache[d] = { at: Date.now(), data: j };
      setData(j);
    } catch (e: any) {
      setError(e?.message?.includes('Failed to fetch') ? 'Could not reach the GCP function.' : e?.message || String(e));
    } finally { setLoading(false); }
  };
  useEffect(() => { load(days); }, [days]);

  const ol = data?.oracle_linux || [];
  const olCount = (v: string, s?: string) => ol.filter(a => a.versions.includes(v) && (!s || a.severity === s)).length;
  const advisories = useMemo(() => {
    const t = q.trim().toLowerCase();
    return ol.filter(a => (ver === 'all' || a.versions.includes(ver)) && (sev === 'all' || a.severity === sev)
      && (!t || a.package.toLowerCase().includes(t) || a.id.toLowerCase().includes(t) || a.cves.some(c => c.toLowerCase().includes(t))));
  }, [ol, ver, sev, q]);

  const isMineAws = (r: string) => MY_AWS.includes(r);
  const awsNow = (data?.aws.current || []).filter(e => !mineOnly || isMineAws(e.region) || e.region === 'global');
  const awsPast = (data?.aws.recent || []).filter(e => !mineOnly || isMineAws(e.region) || e.region === 'global');
  const ociNow = (data?.oci.current || []).filter(i => !mineOnly || MY_OCI.includes(i.region));
  const ociPast = (data?.oci.incidents || []).filter(i => !mineOnly || i.regions.some(r => MY_OCI.includes(r.code)));
  const awsActiveMine = (data?.aws.current || []).filter(e => isMineAws(e.region) || e.region === 'global').length;
  const ociActiveMine = (data?.oci.current || []).filter(i => MY_OCI.includes(i.region)).length;

  const chip = (on: boolean) => `px-4 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider border transition-all ${on ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'}`;

  return (
    <div className="animate-in fade-in slide-in-from-bottom-8 duration-700 space-y-8">
      {/* Header */}
      <div className="bg-white rounded-[56px] border border-slate-200 p-10 shadow-sm flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div>
          <h2 className="text-3xl font-black text-slate-900 tracking-tighter flex items-center gap-3"><ShieldAlert className="text-red-600" /> Security & Status</h2>
          <p className="text-[11px] font-black uppercase text-slate-400 tracking-widest mt-1">Oracle Linux 8 & 9 security advisories · AWS and Oracle Cloud region outages</p>
          {data && <p className="text-xs font-bold text-slate-400 mt-2">Updated {fmt(data.generated_at, true)} · public feeds from Oracle and AWS</p>}
        </div>
        <div className="flex items-center gap-3">
          <select value={days} onChange={e => setDays(Number(e.target.value))} className="px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold outline-none">
            <option value={30}>Last 30 days</option><option value={60}>Last 60 days</option><option value={90}>Last 90 days</option>
          </select>
          <button onClick={() => load(days, true)} disabled={loading} className="px-5 py-3 bg-slate-900 text-white rounded-xl text-xs font-black uppercase tracking-widest flex items-center gap-2 disabled:opacity-50">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> {loading ? 'Loading' : 'Refresh'}
          </button>
        </div>
      </div>

      {error && <div className="bg-amber-50 border border-amber-200 rounded-3xl p-6 text-sm font-bold text-amber-800 flex gap-3"><AlertTriangle size={18} className="shrink-0" /> {error}</div>}
      {!data && loading && <div className="bg-white rounded-[48px] border border-slate-200 p-16 text-center text-slate-400 font-black">Gathering advisories and region status…</div>}

      {data && (<>
        {/* KPI tiles */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-6">
          {(['8', '9'] as const).map(v => (
            <button key={v} onClick={() => { setSection('ol'); setVer(v); }} className="text-left bg-white rounded-[32px] border border-slate-200 p-7 shadow-sm hover:border-slate-400">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Oracle Linux {v} advisories</p>
              <p className="text-3xl font-black text-slate-900 mt-2">{olCount(v)}</p>
              <p className="text-[11px] font-bold mt-1"><span className="text-red-700">{olCount(v, 'Critical')} critical</span> · <span className="text-red-500">{olCount(v, 'Important')} important</span></p>
            </button>
          ))}
          <button onClick={() => setSection('aws')} className="text-left bg-white rounded-[32px] border border-slate-200 p-7 shadow-sm hover:border-slate-400">
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">AWS events active now</p>
            <p className={`text-3xl font-black mt-2 ${awsActiveMine ? 'text-red-600' : 'text-slate-900'}`}>{data.aws.current.length}</p>
            <p className="text-[11px] font-bold mt-1 text-slate-500">{awsActiveMine ? `${awsActiveMine} in your regions` : 'none in your regions'} · {data.aws.recent.length} in last {data.days} days</p>
          </button>
          <button onClick={() => setSection('oci')} className="text-left bg-white rounded-[32px] border border-slate-200 p-7 shadow-sm hover:border-slate-400">
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Oracle Cloud issues active now</p>
            <p className={`text-3xl font-black mt-2 ${ociActiveMine ? 'text-red-600' : 'text-slate-900'}`}>{data.oci.current.length}</p>
            <p className="text-[11px] font-bold mt-1 text-slate-500">{ociActiveMine ? `${ociActiveMine} in your regions` : 'none in your regions'} · {data.oci.incidents.length} incidents in last {data.days} days</p>
          </button>
        </div>

        <div className="bg-white rounded-[48px] border border-slate-200 p-10 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
            <div className="flex flex-wrap gap-2">
              {([['ol', 'Oracle Linux advisories', ShieldAlert], ['aws', 'AWS region events', Cloud], ['oci', 'Oracle Cloud region events', Server]] as const).map(([id, label, Icon]) => (
                <button key={id} onClick={() => setSection(id)} className={chip(section === id) + ' flex items-center gap-2'}><Icon size={14} /> {label}</button>
              ))}
            </div>
            {section !== 'ol' && <label className="flex items-center gap-2 text-xs font-bold text-slate-600"><input type="checkbox" checked={mineOnly} onChange={e => setMineOnly(e.target.checked)} /> Only my regions</label>}
          </div>

          {/* ---------- Oracle Linux advisories ---------- */}
          {section === 'ol' && (<>
            <div className="flex flex-wrap items-center gap-3 mb-6">
              {(['all', '8', '9'] as const).map(v => <button key={v} onClick={() => setVer(v)} className={chip(ver === v)}>{v === 'all' ? 'OL 8 + 9' : `OL ${v}`}</button>)}
              <span className="w-px h-6 bg-slate-200 mx-1" />
              {['all', ...SEV_ORDER.filter(s => ol.some(a => a.severity === s))].map(s => <button key={s} onClick={() => setSev(s)} className={chip(sev === s)}>{s === 'all' ? 'All severities' : s}</button>)}
              <div className="relative ml-auto">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input value={q} onChange={e => setQ(e.target.value)} placeholder="Package, ELSA or CVE" className="pl-9 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold outline-none w-64" />
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead><tr className="text-[10px] font-black uppercase tracking-widest text-slate-400 border-b border-slate-100">
                  <th className="py-3 pr-4">Released</th><th className="py-3 pr-4">Advisory</th><th className="py-3 pr-4">Version</th>
                  <th className="py-3 pr-4">Severity</th><th className="py-3 pr-4">Package</th><th className="py-3">CVEs</th>
                </tr></thead>
                <tbody>
                  {advisories.map(a => (
                    <tr key={a.id + a.versions.join()} className="border-b border-slate-50 align-top hover:bg-slate-50/60">
                      <td className="py-3 pr-4 text-xs font-bold text-slate-500 whitespace-nowrap">{fmt(a.date)}</td>
                      <td className="py-3 pr-4 whitespace-nowrap"><a href={a.url} target="_blank" rel="noreferrer" className="font-black text-slate-900 hover:text-red-600 inline-flex items-center gap-1">{a.id} <ExternalLink size={11} /></a></td>
                      <td className="py-3 pr-4 text-xs font-black text-slate-600 whitespace-nowrap">OL {a.versions.join(', ')}</td>
                      <td className="py-3 pr-4"><span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase ${sevBadge(a.severity)}`}>{a.severity}</span></td>
                      <td className="py-3 pr-4 font-bold text-slate-700">{a.package}</td>
                      <td className="py-3 text-[11px] font-bold text-slate-500" title={a.cves.join(', ')}>
                        {a.cves.slice(0, 3).map(c => <a key={c} href={`https://linux.oracle.com/cve/${c}.html`} target="_blank" rel="noreferrer" className="mr-2 hover:text-red-600 whitespace-nowrap">{c}</a>)}
                        {a.cves.length > 3 && <span className="text-slate-400">+{a.cves.length - 3} more</span>}
                        {a.cves.length === 0 && '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {advisories.length === 0 && <p className="text-center py-16 text-slate-300 font-black uppercase tracking-widest">No advisories match</p>}
              {advisories.length > 0 && <p className="pt-5 text-right text-[11px] font-black uppercase tracking-widest text-slate-400">{advisories.length} advisor{advisories.length === 1 ? 'y' : 'ies'} · source: Oracle Linux errata (oss.oracle.com)</p>}
            </div>
          </>)}

          {/* ---------- AWS region events ---------- */}
          {section === 'aws' && (<>
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-3">Happening now</p>
            {awsNow.length === 0
              ? <div className="flex items-center gap-3 bg-emerald-50 border border-emerald-100 rounded-2xl p-5 text-sm font-bold text-emerald-800 mb-8"><CheckCircle2 size={18} /> No open AWS events{mineOnly ? ' in your regions' : ''}.</div>
              : <div className="space-y-3 mb-8">{awsNow.map(e => (
                  <div key={e.id} className="border border-red-100 bg-red-50/40 rounded-2xl p-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase ${sevBadge(e.status)}`}>{e.status}</span>
                      <span className="font-black text-slate-900">{e.region}</span><span className="text-xs font-bold text-slate-500">{e.region_name}</span>
                      {isMineAws(e.region) && <Mine />}
                      <span className="text-xs font-bold text-slate-500">· {e.service} · {e.summary}</span>
                    </div>
                    <p className="text-xs font-bold text-slate-500 mt-2">Started {fmt(e.started, true)} · last update {fmt(e.updated, true)}</p>
                    {e.latest && <p className="text-sm text-slate-700 mt-2 whitespace-pre-line">{e.latest}</p>}
                  </div>))}
                </div>}
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-3">Past {data.days} days</p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead><tr className="text-[10px] font-black uppercase tracking-widest text-slate-400 border-b border-slate-100">
                  <th className="py-3 pr-4">Started</th><th className="py-3 pr-4">Region</th><th className="py-3 pr-4">Service</th>
                  <th className="py-3 pr-4">What happened</th><th className="py-3 pr-4">Worst impact</th><th className="py-3">Duration</th>
                </tr></thead>
                <tbody>
                  {awsPast.map(e => (
                    <tr key={e.id} className="border-b border-slate-50 align-top hover:bg-slate-50/60">
                      <td className="py-3 pr-4 text-xs font-bold text-slate-500 whitespace-nowrap">{fmt(e.started, true)}</td>
                      <td className="py-3 pr-4 whitespace-nowrap"><span className="font-black text-slate-800">{e.region}</span>{isMineAws(e.region) && <Mine />}</td>
                      <td className="py-3 pr-4 font-bold text-slate-700">{e.service}</td>
                      <td className="py-3 pr-4 max-w-xl">
                        <details><summary className="font-bold text-slate-800 cursor-pointer">{e.summary}</summary>
                          <p className="text-xs text-slate-600 mt-2 whitespace-pre-line">{e.latest}</p></details>
                      </td>
                      <td className="py-3 pr-4"><span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase ${sevBadge(e.severity)}`}>{e.severity}</span></td>
                      <td className="py-3 text-xs font-bold text-slate-500 whitespace-nowrap">{duration(e.started, e.updated) || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {awsPast.length === 0 && <p className="text-center py-12 text-slate-300 font-black uppercase tracking-widest">No AWS events in this period</p>}
              <p className="pt-5 text-right text-[11px] font-black uppercase tracking-widest text-slate-400">Source: AWS Health Dashboard (public events)</p>
            </div>
          </>)}

          {/* ---------- Oracle Cloud region events ---------- */}
          {section === 'oci' && (<>
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-3">Happening now</p>
            {ociNow.length === 0
              ? <div className="flex items-center gap-3 bg-emerald-50 border border-emerald-100 rounded-2xl p-5 text-sm font-bold text-emerald-800 mb-8"><CheckCircle2 size={18} /> All Oracle Cloud {mineOnly ? 'services in your regions' : 'regions'} report normal performance.</div>
              : <div className="space-y-2 mb-8">{ociNow.map((i, k) => (
                  <div key={k} className="flex flex-wrap items-center gap-2 border border-red-100 bg-red-50/40 rounded-2xl p-4">
                    <span className="px-3 py-1 rounded-full text-[10px] font-black uppercase bg-red-600 text-white">{i.status.replace(/([a-z])([A-Z])/g, '$1 $2')}</span>
                    <span className="font-black text-slate-900">{i.region}</span><span className="text-xs font-bold text-slate-500">{i.region_name}</span>
                    {MY_OCI.includes(i.region) && <Mine />}
                    <span className="text-sm font-bold text-slate-700">· {i.service}</span>
                  </div>))}
                </div>}
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-3">Incidents in the past {data.days} days</p>
            <div className="space-y-3">
              {ociPast.map(i => (
                <details key={i.id} className="border border-slate-100 rounded-2xl p-5 hover:bg-slate-50/60">
                  <summary className="cursor-pointer list-none">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase ${/resolved/i.test(i.status) ? sevBadge('resolved') : 'bg-red-600 text-white'}`}>{i.status || 'Open'}</span>
                      <span className="font-black text-slate-900">{i.title}</span>
                      {i.regions.some(r => MY_OCI.includes(r.code)) && <Mine />}
                    </div>
                    <p className="text-xs font-bold text-slate-500 mt-2">
                      {fmt(i.start, true)} → {i.end ? fmt(i.end, true) : 'ongoing'}{i.end && duration(i.start, i.end) ? ` (${duration(i.start, i.end)})` : ''}
                      {' · '}{i.regions.map(r => r.code || r.name).join(', ')} · {i.services.length} service{i.services.length === 1 ? '' : 's'} affected
                    </p>
                  </summary>
                  <div className="mt-4 space-y-2 text-sm text-slate-700">
                    {i.services.length > 0 && <p className="text-xs font-bold text-slate-500">Services: {i.services.join(', ')}</p>}
                    {i.message && <p className="whitespace-pre-line">{i.message}</p>}
                    {i.impact && <p className="whitespace-pre-line"><span className="font-black">Customer impact: </span>{i.impact}</p>}
                    {i.root_cause && <p className="whitespace-pre-line"><span className="font-black">Root cause: </span>{i.root_cause}</p>}
                  </div>
                </details>
              ))}
              {ociPast.length === 0 && <p className="text-center py-12 text-slate-300 font-black uppercase tracking-widest">No Oracle Cloud incidents in this period</p>}
            </div>
            <p className="pt-5 text-right text-[11px] font-black uppercase tracking-widest text-slate-400">Source: OCI Status (ocistatus.oraclecloud.com)</p>
          </>)}
        </div>

        {data.errors?.length > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-3xl p-6">
            <p className="text-xs font-black uppercase tracking-widest text-amber-800 flex items-center gap-2"><AlertTriangle size={14} /> Some feeds could not be read</p>
            <ul className="mt-2 space-y-1 text-xs font-bold text-amber-800">{data.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
          </div>
        )}
      </>)}
    </div>
  );
}
