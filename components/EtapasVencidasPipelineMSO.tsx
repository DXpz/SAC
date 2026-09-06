import React, { useMemo } from 'react';
import { TrendingDown } from 'lucide-react';
import { api } from '../services/api';

interface Props {
  // Map de etapas vencidas MSO. Keys = nombre estado, value = count vencidos.
  counts: Record<string, number>;
  total: number;
  theme?: 'light' | 'dark';
}

// Etapas MSO (3 fijas, no se leen del backend para consistencia visual).
const MSO_ETAPAS = ['Nueva Solicitud', 'Ejecución', 'Finalizado'];

// SLAs MSO (debe coincidir con STAGE_SLA_DAYS_BY_WORKFLOW.mso del backend).
const MSO_SLA_DAYS: Record<string, number | null> = {
  'Nueva solicitud': null,
  'Nuevo': null,
  'Nueva Solicitud': null,
  'Ejecucion': 15,
  'Ejecución': 15,
  'Finalizado': null
};

const STAGE_COLORS = [
  { bar: '#06b6d4', name: '#22d3ee' },
  { bar: '#a855f7', name: '#c084fc' },
  { bar: '#22c55e', name: '#4ade80' }
];

const normalizeEstado = (s: string) =>
  String(s || '').toLowerCase().trim().replace(/\s+/g, ' ');

const etapaKey = (k: string) => {
  const norm = normalizeEstado(k);
  if (norm === 'ejecucion') return 'Ejecución';
  if (norm === 'nueva' || norm === 'nueva solicitud' || norm === 'nuevo') return 'Nueva Solicitud';
  if (norm === 'finalizado' || norm === 'cerrado' || norm === 'resuelto') return 'Finalizado';
  return k;
};

const EtapasVencidasPipelineMSO: React.FC<Props> = ({ counts, total, theme = 'light' }) => {
  const isDark = theme === 'dark';
  const cardBg = isDark ? '#0f172a' : '#ffffff';
  const cardBorder = isDark ? 'rgba(148, 163, 184, 0.2)' : 'rgba(148, 163, 184, 0.3)';
  const textPrimary = isDark ? '#e2e8f0' : '#1e293b';
  const textSecondary = isDark ? '#94a3b8' : '#64748b';
  const baselineColor = isDark ? 'rgba(148, 163, 184, 0.3)' : 'rgba(100, 116, 139, 0.4)';

  const countsNorm = useMemo(() => {
    const norm: Record<string, number> = {};
    for (const [k, v] of Object.entries(counts || {})) {
      const key = etapaKey(k);
      norm[key] = (norm[key] || 0) + v;
    }
    return norm;
  }, [counts]);

  const maxCount = useMemo(() => Math.max(1, ...Object.values(countsNorm)), [countsNorm]);

  const handleClick = (estadoNombre: string) => {
    const user = api.getUser();
    const role = (user?.role || '').toUpperCase();
    const path = role === 'ADMIN' || role === 'ADMINISTRADOR' || role === 'ADMIN_GLOBAL'
      ? '/app/admin/casos'
      : '/app/casos';
    window.location.hash = `${path}?filter=etapas-vencidas&workflow=mso&etapa=${encodeURIComponent(estadoNombre)}`;
  };

  return (
    <div
      className="rounded-2xl border p-5 shadow-sm"
      style={{ backgroundColor: cardBg, borderColor: cardBorder }}
    >
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-lg font-bold flex items-center gap-2" style={{ color: textPrimary }}>
            <TrendingDown className="w-5 h-5" style={{ color: '#ef4444' }} />
            Etapas Vencidas · MSO
          </h2>
          <p className="text-xs mt-0.5" style={{ color: textSecondary }}>
            Distribución de casos MSO vencidos en cada etapa
          </p>
        </div>
        <div className="text-xs font-medium" style={{ color: textSecondary }}>
          Total: <span className="font-bold" style={{ color: '#ef4444' }}>{total}</span>
        </div>
      </div>

      <div className="relative pl-36 pr-4">
        <div
          className="absolute bottom-0 left-36 right-0 h-0.5"
          style={{ backgroundColor: baselineColor }}
        />

        <div className="flex items-end justify-center gap-6 h-64 pb-16 flex-wrap">
          {MSO_ETAPAS.map((etapa, idx) => {
            const count = countsNorm[etapa] || 0;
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
                    border: `1px solid ${hasData ? '#ef4444' : colorSet.bar}`
                  }}
                >
                  {count} vencido{count === 1 ? '' : 's'}
                </div>
                {hasData ? (
                  <p
                    className="text-lg font-black leading-none mb-1"
                    style={{ color: '#ef4444' }}
                  >
                    {count}
                  </p>
                ) : (
                  <div className="h-6" />
                )}
                {hasData ? (
                  <button
                    onClick={() => handleClick(etapa)}
                    className="w-full rounded-t-md hover:opacity-80 cursor-pointer"
                    style={{
                      height: `${heightPct}%`,
                      minHeight: '8px',
                      backgroundColor: '#ef4444',
                      boxShadow: '0 -2px 8px rgba(239, 68, 68, 0.4)'
                    }}
                    title={`${etapa}: ${count} vencido${count === 1 ? '' : 's'}${slaDays != null ? ` · SLA ${slaDays}d` : ''}`}
                  />
                ) : (
                  <div className="w-full h-1 opacity-30" style={{ backgroundColor: 'rgba(148, 163, 184, 0.2)' }} />
                )}
                <div className="absolute top-full mt-1.5 left-1/2 -translate-x-1/2 w-24 text-center">
                  <p
                    className="text-[10px] font-bold leading-tight uppercase tracking-wide"
                    style={{ color: hasData ? textPrimary : (isDark ? '#cbd5e1' : '#475569') }}
                  >
                    {etapa}
                  </p>
                  {slaDays != null && (
                    <p
                      className="text-[9px] font-medium"
                      style={{ color: '#ef4444' }}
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

export default EtapasVencidasPipelineMSO;
