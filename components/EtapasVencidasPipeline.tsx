import React, { useMemo } from 'react';
import { TrendingDown } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import { api } from '../services/api';

interface Props {
  counts: Record<string, number>;
  total: number;
  monthLabel?: string;
  estados?: any[];
  navigate?: (path: string) => void;
}

const STAGE_COLORS = [
  { bar: '#3b82f6', name: '#60a5fa' },
  { bar: '#f59e0b', name: '#fbbf24' },
  { bar: '#8b5cf6', name: '#a78bfa' },
  { bar: '#06b6d4', name: '#22d3ee' },
  { bar: '#10b981', name: '#34d399' },
  { bar: '#f97316', name: '#fb923c' },
  { bar: '#ec4899', name: '#f472b6' },
  { bar: '#6b7280', name: '#9ca3af' }
];

// Normaliza nombre de etapa dedupando aliases y quitando sufijos.
const normalize = (s: string) =>
  String(s || '')
    .toLowerCase()
    .replace(/[áéíóú]/g, m => ({á:'a',é:'e',í:'i',ó:'o',ú:'u'}[m] || m))
    .replace(/\s*-\s*.*$/, '')
    .replace(/\s*solicitud\s*$/, '')
    .trim();
const aliasKey = (k: string) => (k === 'nuevo' || k === 'nueva' ? 'nueva solicitud' : k);

const STAGE_SLA_DAYS: Record<string, number | null> = {
  'Nueva solicitud': null,
  'Nuevo': null,
  'Nueva Solicitud': null,
  'Primer contacto': 1,
  'Diagnostico': 1,
  'Diagnóstico': 1,
  'Ejecucion': 2,
  'Ejecución': 2,
  'Control de Calidad': 1,
  'Listo - Pendiente de entrega cliente': 1,
  'Listo': 1
};
const ESTADOS_EXCLUIDOS_SLA = ['Finalizado', 'Cerrado', 'Resuelto'];

const getStageSlaDays = (estadoNombre: string | undefined | null, workflowType: 'main' | 'mso' = 'main'): number | null => {
  if (!estadoNombre) return 1;
  if (ESTADOS_EXCLUIDOS_SLA.includes(estadoNombre)) return null;
  if (workflowType === 'mso') {
    // MSO: solo 3 etapas
    const msoMap: Record<string, number | null> = {
      'Nueva Solicitud': null,
      'Ejecución': 15,
      'Finalizado': null
    };
    return msoMap[estadoNombre] ?? 1;
  }
  return STAGE_SLA_DAYS[estadoNombre] ?? 1;
};

const EtapasVencidasPipeline: React.FC<Props> = ({
  counts = {},
  total = 0,
  monthLabel,
  estados,
  navigate
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const cardBg = isDark ? '#0f172a' : '#ffffff';
  const cardBorder = isDark ? 'rgba(148, 163, 184, 0.2)' : 'rgba(148, 163, 184, 0.3)';
  const textPrimary = isDark ? '#e2e8f0' : '#1e293b';
  const textSecondary = isDark ? '#94a3b8' : '#64748b';

  const estadosNorm = useMemo(() => (estados || []).map((e: any) => ({
    id: String(e.id ?? e.name ?? e.nombre ?? ''),
    nombre: String(e.nombre ?? e.name ?? ''),
    orden: e.orden ?? e.order ?? 0,
    isFinal: e.isFinal ?? e.estado_final ?? false
  })), [estados]);

  const estadosOrdenados = useMemo(() =>
    [...estadosNorm].sort((a, b) => a.orden - b.orden),
    [estadosNorm]);

  // Normaliza las keys del counts recibido del backend para que
  // coincidan con el nombre del estado en estados.
  const countsNormalized = useMemo(() => {
    const norm: Record<string, number> = {};
    for (const [k, v] of Object.entries(counts)) {
      const key = aliasKey(normalize(k));
      norm[key] = (norm[key] || 0) + v;
    }
    return norm;
  }, [counts]);

  const maxCount = useMemo(() => Math.max(1, ...Object.values(countsNormalized)), [countsNormalized]);
  // monthLabel viene del padre (SupervisorPanel) y refleja el filtro seleccionado.
  // Si no se pasa, fallback al mes actual del servidor.
  const displayLabel = monthLabel || new Date().toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });

  const handleStageClick = (estadoNombre: string) => {
    if (!navigate) return;
    const user = api.getUser();
    const role = (user?.role || '').toUpperCase();
    const path = role === 'ADMIN' || role === 'ADMINISTRADOR' || role === 'ADMIN_GLOBAL'
      ? '/app/admin/casos'
      : '/app/casos';
    navigate(`${path}?filter=etapas-vencidas&etapa=${encodeURIComponent(estadoNombre)}`);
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
            Etapas Vencidas
          </h2>
          <p className="text-xs mt-0.5" style={{ color: textSecondary }}>
            Distribución de casos vencidos en cada etapa ({displayLabel})
          </p>
        </div>
        <div className="text-xs font-medium" style={{ color: textSecondary }}>
          Total: <span className="font-bold" style={{ color: '#ef4444' }}>{total}</span>
        </div>
      </div>

      <div className="relative pl-36 pr-4">
        <div
          className="absolute bottom-0 left-36 right-0 h-0.5"
          style={{ backgroundColor: isDark ? 'rgba(148, 163, 184, 0.3)' : 'rgba(100, 116, 139, 0.4)' }}
        />

        <div className="flex items-end justify-center gap-6 h-64 pb-16 flex-wrap">
          {estadosOrdenados.map((estado, idx) => {
            const key = aliasKey(normalize(estado.nombre));
            const count = countsNormalized[key] || 0;
            const hasData = count > 0;
            const colorSet = STAGE_COLORS[idx % STAGE_COLORS.length];
            const slaDays = getStageSlaDays(estado.nombre, 'main');
            const heightPct = hasData ? Math.max(12, (count / maxCount) * 100) : 0;

            return (
              <div
                key={estado.id}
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
                    className="text-lg font-black leading-none mb-1 transition-all"
                    style={{ color: '#ef4444' }}
                  >
                    {count}
                  </p>
                ) : (
                  <div className="h-6" />
                )}

                {hasData ? (
                  <button
                    onClick={() => handleStageClick(estado.nombre)}
                    className="w-full rounded-t-md transition-all hover:opacity-80 cursor-pointer"
                    style={{
                      height: `${heightPct}%`,
                      minHeight: '8px',
                      backgroundColor: '#ef4444',
                      boxShadow: '0 -2px 8px rgba(239, 68, 68, 0.4)'
                    }}
                    title={`${estado.nombre}: ${count} vencido${count !== 1 ? 's' : ''}${slaDays != null ? ` · SLA ${slaDays}d` : ''}`}
                  />
                ) : (
                  <div className="w-full h-1 opacity-30" style={{ backgroundColor: isDark ? 'rgba(148, 163, 184, 0.15)' : 'rgba(148, 163, 184, 0.2)' }} />
                )}

                <div className="absolute top-full mt-1.5 left-1/2 -translate-x-1/2 w-24 text-center">
                  <p
                    className={`text-[10px] font-bold leading-tight uppercase tracking-wide ${slaDays == null ? '' : 'mb-0.5'}`}
                    style={{ color: hasData ? textPrimary : (isDark ? '#cbd5e1' : '#475569') }}
                  >
                    {estado.nombre}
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

export default EtapasVencidasPipeline;