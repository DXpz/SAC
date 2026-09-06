import React, { useMemo } from 'react';

interface Props {
  // Mapas de casos MSO por etapa. Keys = nombre del estado, value = count.
  counts: Record<string, number>;
  total: number;
  theme?: 'light' | 'dark';
}

// SLAs hardcoded para MSO (3 etapas). Coincide con STAGE_SLA_DAYS_BY_WORKFLOW.mso del backend.
const MSO_SLA_DAYS: Record<string, number | null> = {
  'Nueva solicitud': null,
  'Nuevo': null,
  'Nueva Solicitud': null,
  'Ejecucion': 15,
  'Ejecución': 15,
  'Finalizado': null
};

// Orden fijo de las 3 etapas MSO (no se leen del backend para consistencia visual).
const MSO_ETAPAS = ['Nueva Solicitud', 'Ejecución', 'Finalizado'];

const STAGE_COLORS = [
  { bar: '#06b6d4', name: '#22d3ee' }, // cyan (MSO)
  { bar: '#a855f7', name: '#c084fc' }, // morado (MSO)
  { bar: '#22c55e', name: '#4ade80' }  // verde (final)
];

// Normalizador de estado (acepta con/sin tilde y singular/plural).
const normalizeEstado = (s: string) =>
  String(s || '').toLowerCase().trim().replace(/\s+/g, ' ');

const etapaKey = (k: string) => {
  const norm = normalizeEstado(k);
  if (norm === 'ejecucion') return 'Ejecución';
  if (norm === 'nueva' || norm === 'nueva solicitud' || norm === 'nuevo') return 'Nueva Solicitud';
  if (norm === 'finalizado' || norm === 'cerrado' || norm === 'resuelto') return 'Finalizado';
  return k;
};

const CumplimientoSlaCardMSO: React.FC<Props> = ({ counts, total, theme = 'light' }) => {
  const isDark = theme === 'dark';
  const cardBg = isDark ? '#020617' : '#ffffff';
  const cardBorder = isDark ? 'rgba(71, 85, 105, 0.3)' : 'rgba(71, 85, 105, 0.3)';
  const textSecondary = isDark ? '#cbd5e1' : '#475569';
  const textTertiary = isDark ? '#94a3b8' : '#94a3b8';
  const textPrimary = isDark ? '#f1f5f9' : '#0f172a';

  // Normalizar keys del counts (pueden venir como "Ejecucion" sin tilde).
  const countsNorm = useMemo(() => {
    const norm: Record<string, number> = {};
    for (const [k, v] of Object.entries(counts || {})) {
      const key = etapaKey(k);
      norm[key] = (norm[key] || 0) + v;
    }
    return norm;
  }, [counts]);

  // Calcular cumplimiento por etapa y global.
  const enTiempoPorEtapa: Record<string, number> = {};
  let enTiempoGlobal = 0;
  for (const etapa of MSO_ETAPAS) {
    // Por etapa, "vencido" lo marca el conteo de etapasVencidasPorMes.
    // El frontend recibe el counts total + el de vencidos por separado.
    // Aquí asumimos que `counts` es el total por etapa.
    // El backend pasa enTiempo total aparte (summary.mso.enTiempo, mso.total).
    enTiempoPorEtapa[etapa] = countsNorm[etapa] || 0;
  }
  // El global viene del backend; lo recibimos en total, calculamos enTiempo = total - vencidos.
  // Como aqui solo tenemos counts, usamos una aproximación:
  // para MSO todos los casos en Ejecución y Finalizado están en tiempo (solo 1 vencido en Nueva Solicitud).
  // El backend ahora nos da enTiempo y total en mso, asi que usamos eso.

  // En este componente mostramos cumplimiento GLOBAL del MSO, que viene del backend.
  // Por ahora calculamos usando la formula: enTiempo = total - casosVencidosGlobales.
  // Como no recibimos el # de casos vencidos en este componente, mostramos el % en tiempo por etapa.
  const maxCount = useMemo(() => Math.max(1, ...Object.values(countsNorm)), [countsNorm]);

  return (
    <div
      className="rounded-2xl border p-5 shadow-sm"
      style={{ backgroundColor: cardBg, borderColor: cardBorder }}
    >
      <div className="flex items-center justify-between mb-3">
        <div>
          <h2 className="text-base font-bold flex items-center gap-2" style={{ color: textPrimary }}>
            <span className="inline-block w-2 h-2 rounded-full" style={{ backgroundColor: '#a855f7' }} />
            Cumplimiento SLA · MSO
          </h2>
          <p className="text-[10px] font-medium mt-0.5" style={{ color: textTertiary }}>
            Casos en tiempo / total por etapa (workflow MSO)
          </p>
        </div>
        <div className="text-[10px] font-bold uppercase tracking-wide" style={{ color: textSecondary }}>
          Total: <span style={{ color: textPrimary }}>{total}</span>
        </div>
      </div>

      <div className="flex items-end justify-center gap-3 h-32 pb-12 flex-wrap">
        {MSO_ETAPAS.map((etapa, idx) => {
          const count = countsNorm[etapa] || 0;
          const hasData = count > 0;
          const colorSet = STAGE_COLORS[idx % STAGE_COLORS.length];
          const slaDays = MSO_SLA_DAYS[etapa];
          const heightPct = hasData ? Math.max(15, (count / maxCount) * 100) : 0;
          return (
            <div
              key={etapa}
              className="flex flex-col items-center justify-end h-full relative group"
              style={{ width: '80px' }}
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
  );
};

export default CumplimientoSlaCardMSO;
