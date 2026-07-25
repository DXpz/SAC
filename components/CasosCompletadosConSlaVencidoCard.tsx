import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import { api } from '../services/api';

interface Props {
  count: number;
  total: number;
  navigate?: (path: string) => void;
}

/**
 * Card "Casos con SLA Vencidos"
 *
 * Muestra los valores calculados por el backend:
 *   - count: casos con breach (sumando 1 por etapa breach en cerrados con etapasVencidas)
 *   - total: total de etapas con SLA real (cerrados sin breach + cerrados con breach + abiertos)
 *
 * Ya no calcula localmente: consume del response del backend
 * (summary.casosConSlaVencidoBreach / summary.casosConSlaVencidoTotal).
 */
const CasosCompletadosConSlaVencidoCard: React.FC<Props> = ({
  count,
  total,
  navigate
}) => {
  const { theme } = useTheme();
  const [expanded, setExpanded] = useState(false);

  const handleClick = () => {
    if (!navigate) return;
    const user = api.getUser();
    const role = (user?.role || '').toUpperCase();
    const path = role === 'ADMIN' || role === 'ADMINISTRADOR' || role === 'ADMIN_GLOBAL'
      ? '/app/admin/casos'
      : '/app/casos';
    navigate(`${path}?filter=completados-sla-vencido`);
  };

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

  const cardStyle: React.CSSProperties = {
    ...styles.card,
    borderColor: count > 0 ? 'rgba(245, 158, 11, 0.3)' : 'rgba(71, 85, 105, 0.3)',
    backgroundColor: count > 0 ? (theme === 'dark' ? 'rgba(245, 158, 11, 0.05)' : 'rgba(245, 158, 11, 0.03)') : styles.card.backgroundColor,
    cursor: 'pointer',
    height: '100%'
  };

  return (
    <div
      title={`Casos con breach: ${count} de ${total} (del backend)`}
      className="pt-2 px-2 pb-1 rounded border flex flex-col items-center"
      style={cardStyle}
      onClick={handleClick}
      onMouseEnter={(e) => {
        e.currentTarget.style.borderColor = count > 0 ? 'rgba(245, 158, 11, 0.5)' : 'rgba(71, 85, 105, 0.5)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.borderColor = count > 0 ? 'rgba(245, 158, 11, 0.3)' : 'rgba(71, 85, 105, 0.3)';
      }}
    >
      <p className="text-[10px] font-bold uppercase tracking-wide text-center w-full m-0" style={{ color: styles.text.secondary }}>
        Casos con SLA Vencidos
      </p>
      <p className="text-2xl font-bold text-center w-full m-0 flex-1 flex items-center justify-center" style={{ color: count > 0 ? '#f59e0b' : styles.text.primary }}>
        {count}
      </p>
      <p className="text-[9px] text-center w-full opacity-70 m-0" style={{ color: count > 0 ? '#f59e0b' : styles.text.tertiary }}>
        {count} / {total} por etapa
      </p>
    </div>
  );
};

export default CasosCompletadosConSlaVencidoCard;
