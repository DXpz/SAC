import React, { useMemo } from 'react';
import { Case } from '../types';

interface Props {
  casos: any[];
  theme?: 'light' | 'dark';
}

const MSO_ETAPAS = ['Nueva Solicitud', 'Ejecución', 'Finalizado'];
const MSO_SLA_DAYS: Record<string, number | null> = {
  'Nueva Solicitud': null,
  'Ejecución': 15,
  'Finalizado': null
};

const STAGE_COLORS = [
  { bar: '#06b6d4', name: '#22d3ee' },
  { bar: '#a855f7', name: '#c084fc' },
  { bar: '#22c55e', name: '#4ade80' }
];

const normalize = (s: string) =>
  String(s || '').toLowerCase().trim().replace(/\s+/g, ' ');

const StagePipelineMSO: React.FC<Props> = ({ casos, theme = 'light' }) => {
  const isDark = theme === 'dark';
  const cardBg = isDark ? '#0f172a' : '#ffffff';
  const cardBorder = isDark ? 'rgba(148, 163, 184, 0.2)' : 'rgba(148, 163, 184, 0.3)';
  const textPrimary = isDark ? '#e2e8f0' : '#1e293b';
  const textSecondary = isDark ? '#94a3b8' : '#64748b';
  const textTertiary = isDark ? '#64748b' : '#94a3b8';
  const baselineColor = isDark ? 'rgba(148, 163, 184, 0.3)' : 'rgba(100, 116, 139, 0.4)';

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of casos || []) {
      if (!c) continue;
      const estado = c.status || c.estado || '';
      if (!estado) continue;
      const key = normalize(estado);
      map[key] = (map[key] || 0) + 1;
    }
    return map;
  }, [casos]);

  const totalCount = casos?.length || 0;
  const maxCount = useMemo(() => Math.max(1, ...Object.values(counts)), [counts]);

  if (totalCount === 0) {
    return (
      <div
        className="rounded-2xl border p-5 shadow-sm"
        style={{ backgroundColor: cardBg, borderColor: cardBorder }}
      >
        <div className="flex items-center justify-between mb-2">
          <div>
            <h2 className="text-lg font-bold" style={{ color: textPrimary }}>
              Pipeline MSO
            </h2>
            <p className="text-xs mt-0.5" style={{ color: textSecondary }}>
              Distribución de casos MSO en cada estado
            </p>
          </div>
        </div>
        <p className="text-sm text-center py-8" style={{ color: textTertiary }}>
          No hay casos MSO en este momento
        </p>
      </div>
    );
  }

  return (
    <div
      className="rounded-2xl border p-5 shadow-sm"
      style={{ backgroundColor: cardBg, borderColor: cardBorder }}
    >
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-lg font-bold flex items-center gap-2" style={{ color: textPrimary }}>
            <span className="inline-block w-3 h-3 rounded-full" style={{ backgroundColor: '#a855f7' }} />
            Pipeline MSO
          </h2>
          <p className="text-xs mt-0.5" style={{ color: textSecondary }}>
            Distribución de casos MSO en cada estado (workflow alternativo)
          </p>
        </div>
        <div className="text-xs font-medium" style={{ color: textSecondary }}>
          Total: <span className="font-bold" style={{ color: textPrimary }}>{totalCount}</span>
        </div>
      </div>

      <div className="relative pl-36 pr-4">
        <div
          className="absolute bottom-0 left-36 right-0 h-0.5"
          style={{ backgroundColor: baselineColor }}
        />

        <div className="flex items-end justify-center gap-6 h-64 pb-16 flex-wrap">
          {MSO_ETAPAS.map((etapa, idx) => {
            const key = normalize(etapa);
            const count = counts[key] || 0;
            const hasData = count > 0;
            const colorSet = STAGE_COLORS[idx % STAGE_COLORS.length];
            const slaDays = MSO_SLA_DAYS[etapa];
            const heightPct = hasData ? Math.max(12, (count / maxCount) * 100) : 0;
            return (
              <div
                key={etapa}
                className="flex flex-col items-center justify-end h-full relative group"
                style={{ width: '90px' }}
              >
                <div
                  className="absolute bottom-full mb-2 px-2 py-1 rounded text-[10px] font-bold pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap z-10"
                  style={{
                    backgroundColor: isDark ? '#020617' : '#1e293b',
                    color: '#fff',
                    border: `1px solid ${colorSet.bar}`
                  }}
                >
                  {count} caso{count === 1 ? '' : 's'}
                </div>
                {hasData ? (
                  <p
                    className="text-lg font-black leading-none mb-1"
                    style={{ color: colorSet.bar }}
                  >
                    {count}
                  </p>
                ) : (
                  <div className="h-6" />
                )}
                {hasData ? (
                  <div
                    className="w-full rounded-t-md"
                    style={{
                      height: `${heightPct}%`,
                      minHeight: '8px',
                      backgroundColor: colorSet.bar,
                      boxShadow: `0 -2px 8px ${colorSet.bar}40`
                    }}
                    title={`${etapa}: ${count} caso${count === 1 ? '' : 's'}${slaDays != null ? ` · SLA ${slaDays}d` : ''}`}
                  />
                ) : (
                  <div className="w-full h-1 opacity-30" style={{ backgroundColor: 'rgba(148, 163, 184, 0.2)' }} />
                )}
                <div className="absolute top-full mt-1.5 left-1/2 -translate-x-1/2 w-24 text-center">
                  <p
                    className="text-[10px] font-bold leading-tight uppercase tracking-wide"
                    style={{ color: hasData ? textPrimary : textTertiary }}
                  >
                    {etapa}
                  </p>
                  {slaDays != null && (
                    <p
                      className="text-[9px] font-medium"
                      style={{ color: colorSet.bar }}
                    >
                      SLA {slaDays}d
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default StagePipelineMSO;
