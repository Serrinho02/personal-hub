import { BarChart3 } from "lucide-react";
import { useMemo } from "react";
import { PageHeader } from "../components/Shell";
import { Card } from "../components/ui";
import { formatShort, WEEKDAYS_SHORT } from "../core/dates";
import { computeStats } from "../core/stats";
import { useHub, useTasks } from "../store/hub";

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Card className="p-4">
      <div className="text-[11.5px] font-semibold uppercase tracking-wide text-muted">{label}</div>
      <div className="mt-1 text-[26px] font-semibold tabular">{value}</div>
      {sub && <div className="text-[12px] text-faint">{sub}</div>}
    </Card>
  );
}

export function StatsPage() {
  const tasks = useTasks();
  const categories = useHub((s) => s.settings.categories);
  const st = useMemo(() => computeStats(tasks, categories), [tasks, categories]);
  const max = Math.max(1, ...st.perDay.map((d) => Math.max(d.done, d.created)));
  const W = 760;
  const H = 180;
  const bw = W / st.perDay.length;
  const maxCat = Math.max(1, ...st.byCategory.map((c) => c.count));
  const maxWd = Math.max(1, ...st.byWeekday);
  return (
    <div className="h-full overflow-y-auto">
      <PageHeader title="Statistiche di produttività" subtitle="Ultimi 30 giorni" icon={<BarChart3 size={22} />} />
      <div className="flex flex-col gap-5 px-8 pb-10">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Kpi label="Completate" value={String(st.completed30)} sub={`${st.created30} create nello stesso periodo`} />
          <Kpi label="Puntualità" value={st.onTimePct === null ? "—" : `${st.onTimePct}%`} sub="completate entro la scadenza" />
          <Kpi label="Ritardo medio" value={st.avgDelayDays === null ? "—" : `${st.avgDelayDays} g`} sub={`${st.lateCount} chiuse in ritardo`} />
          <Kpi label="Serie" value={`${st.streak} g`} sub="giorni consecutivi con almeno un completamento" />
          <Kpi label="Aperte" value={String(st.openCount)} sub="attività da completare" />
        </div>
        <Card className="p-5">
          <div className="mb-3 flex items-center gap-4 text-[13px] font-semibold">
            Completate e create per giorno
            <span className="flex items-center gap-1 text-[11.5px] font-normal text-muted">
              <span className="h-2.5 w-2.5 rounded-sm bg-accent" /> completate
            </span>
            <span className="flex items-center gap-1 text-[11.5px] font-normal text-muted">
              <span className="h-2.5 w-2.5 rounded-sm bg-line" /> create
            </span>
          </div>
          <svg viewBox={`0 0 ${W} ${H + 24}`} className="w-full" role="img" aria-label="Attività completate e create negli ultimi 30 giorni">
            {[0.25, 0.5, 0.75, 1].map((f) => (
              <line key={f} x1={0} x2={W} y1={H - H * f} y2={H - H * f} stroke="var(--line)" strokeDasharray="2 4" />
            ))}
            {st.perDay.map((d, i) => (
              <g key={d.date}>
                <rect x={i * bw + bw * 0.12} y={H - (d.created / max) * H} width={bw * 0.36} height={(d.created / max) * H} fill="var(--line)" rx={2} />
                <rect x={i * bw + bw * 0.5} y={H - (d.done / max) * H} width={bw * 0.36} height={(d.done / max) * H} fill="var(--accent)" rx={2} />
                <title>{`${formatShort(d.date)}: ${d.done} completate, ${d.created} create`}</title>
                {i % 5 === 0 && (
                  <text x={i * bw + bw / 2} y={H + 16} textAnchor="middle" fontSize={10.5} fill="var(--muted)">
                    {formatShort(d.date)}
                  </text>
                )}
              </g>
            ))}
            <text x={W} y={10} textAnchor="end" fontSize={10.5} fill="var(--faint)">
              max {max}
            </text>
          </svg>
        </Card>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Card className="p-5">
            <div className="mb-3 text-[13px] font-semibold">Completate per categoria</div>
            {st.byCategory.length === 0 && <div className="text-[12.5px] text-faint">Ancora nessun dato.</div>}
            {st.byCategory.map((c) => (
              <div key={c.name} className="mb-2 flex items-center gap-3 text-[12.5px]">
                <span className="w-32 truncate">{c.name}</span>
                <div className="h-3 flex-1 overflow-hidden rounded bg-panel-2">
                  <div className="h-full rounded" style={{ width: `${(c.count / maxCat) * 100}%`, background: c.color }} />
                </div>
                <span className="w-8 text-right tabular text-muted">{c.count}</span>
              </div>
            ))}
          </Card>
          <Card className="p-5">
            <div className="mb-3 text-[13px] font-semibold">Giorni più produttivi</div>
            <div className="flex h-36 items-end gap-3">
              {[1, 2, 3, 4, 5, 6, 0].map((wd) => (
                <div key={wd} className="flex flex-1 flex-col items-center gap-1">
                  <span className="text-[11px] tabular text-muted">{st.byWeekday[wd]}</span>
                  <div className="w-full rounded-t bg-accent/80" style={{ height: `${(st.byWeekday[wd] / maxWd) * 100}px` }} />
                  <span className="text-[11px] uppercase text-muted">{WEEKDAYS_SHORT[wd]}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
