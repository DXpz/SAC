import React from 'react';
import { AlertCircle } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import { api } from '../services/api';

interface Props {
  // Datos del backend (metrics endpoint)
  count: number;          // casos unicos con breach (totalCasosVencidos)
  total?: number;         // total de ocurrencias (casosConSlaVencidoBreach)
  breakdown: Array<{ etapa: string; value: number }>;
  monthLabel?: string;    // ej. "julio de 2026"
  navigate?: (path: string) => void;
  onCardClick?: () => void;
}

/**
 * Card "Etapas Vencidas"
 *
 * Muestra los valores calculados por el backend.
 * - count: casos unicos con breach (de summary.casosConSlaVencidoBreach / total)
 * - total: total de ocurrencias (suma de etapasVencidas)
 * - breakdown: array {etapa, value} ordenado por etapa del workflow
 *
 * El backend metrics ya calcula todo esto:
 *   - summary.casosConSlaVencidoBreach
 *   - summary.casosConSlaVencidoPorEtapa
 */
const EtapasVencidasCard: React.FC<Props> = ({
  count,
  total,
  breakdown = [],
  monthLabel,
  navigate,
  onCardClick
}) => {
  const { theme } = useTheme();

  const handleClick = () => {
    if (onCardClick) {
      onCardClick();
      return;
    }
    if (!navigate) return;
    const user = api.getUser();
    const role = (user?.role || '').toUpperCase();
    const path = role === 'ADMIN' || role === 'ADMINISTRADOR' || role === 'ADMIN_GLOBAL'
      ? '/app/admin/casos'
      : '/app/casos';
    navigate(`${path}?filter=etapas-vencidas`);
  };

  // Si no hay monthLabel, usar el mes actual
  const displayMonth = monthLabel || new Date().toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });

  const styles = {
    card: {
      backgroundColor: theme === 'dark' ? '#020617' : '#ffffff',
      borderColor: 'rgba(148, 163, 184, 0.2)',
      color: theme === 'dark' ? '#f1f5f9' : '#0f172a'
    },
    text: {
      primary: theme === 'dark' ? '#f1f5f9' : '#0f172a',
      secondary: theme === 'dark' ? '#cbd5e1' : '#475569',
      tertiary: theme === 'dark' ? '#94a3b8' : '#64748b'
    }
  };

  const color = count > 0 ? '#ef4444' : styles.text.tertiary;
  const colorSecondary = count > 0 ? '#ef4444' : styles.text.secondary;
  // Para el porcentaje de cada barra, uso el total si existe, sino count
  const denom = total && total > 0 ? total : (count > 0 ? count : 1);

  const cardStyle: React.CSSProperties = {
    ...styles.card,
    borderColor: count > 0 ? 'rgba(220, 38, 38, 0.3)' : 'rgba(71, 85, 105, 0.3)',
    backgroundColor: count > 0 ? (theme === 'dark' ? 'rgba(220, 38, 38, 0.05)' : 'rgba(220, 38, 38, 0.03)') : styles.card.backgroundColor,
    cursor: 'pointer',
    height: '100%'
  };

  return (
    <div
      title={`Casos con etapas vencidas en ${displayMonth}.`}
      className="p-4 rounded-xl border-2 transition-all duration-200 relative"
      style={cardStyle}
      onClick={handleClick}
      onMouseEnter={(e) => {
        e.currentTarget.style.borderColor = count > 0 ? 'rgba(220, 38, 38, 0.5)' : 'rgba(71, 85, 105, 0.5)';
        e.currentTarget.style.boxShadow = '0 4px 12px rgba(0, 0, 0, 0.08)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.borderColor = count > 0 ? 'rgba(220, 38, 38, 0.3)' : 'rgba(71, 85, 105, 0.3)';
        e.currentTarget.style.boxShadow = '';
      }}
    >
      <div className="absolute top-3 right-3">
        <AlertCircle className="w-6 h-6" style={{ color }} />
      </div>
      <div className="flex items-start justify-between mb-2 pr-8">
        <div className="flex-1">
          <p className="text-4xl font-black leading-none mb-1.5" style={{ color: colorSecondary }}>
            {count}
          </p>
          <p className="text-xs font-bold uppercase tracking-wide" style={{ color: styles.text.secondary }}>
            Etapas Vencidas
          </p>
          <p className="text-[10px] mt-1 capitalize" style={{ color: count > 0 ? '#ef4444' : styles.text.tertiary }}>
            {displayMonth} · {count > 0 ? 'SLA de etapa excedido' : 'En tiempo'}
          </p>
        </div>
      </div>

      {breakdown.length > 0 ? (
        <div className="mt-3 pt-3 border-t space-y-1.5" style={{ borderColor: 'rgba(71, 85, 105, 0.2)' }}>
          {breakdown.map((b, idx) => {
            const pct = Math.round((b.value / denom) * 100);
            const hasVencidos = b.value > 0;
            return (
              <div key={`${idx}-${b.etapa}`} className="space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[11px] font-medium truncate"
                    style={{ color: hasVencidos ? styles.text.primary : styles.text.tertiary }}
                    title={b.etapa}
                  >
                    {b.etapa}
                  </span>
                  <span
                    className="text-[11px] font-bold tabular-nums flex-shrink-0"
                    style={{ color: hasVencidos ? '#ef4444' : styles.text.tertiary }}
                  >
                    {b.value}
                  </span>
                </div>
                {hasVencidos && (
                  <div
                    className="h-1 rounded-full overflow-hidden"
                    style={{ backgroundColor: 'rgba(71, 85, 105, 0.2)' }}
                  >
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${pct}%`, backgroundColor: '#ef4444' }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-[11px] italic mt-3 pt-3 border-t" style={{ borderColor: 'rgba(71, 85, 105, 0.2)', color: styles.text.tertiary }}>
          Sin etapas con incumplimiento
        </p>
      )}
    </div>
  );
};

export default EtapasVencidasCard;
