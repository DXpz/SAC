import React from 'react';
import DatePicker, { registerLocale } from 'react-datepicker';
import es from 'date-fns/locale/es';
import 'react-datepicker/dist/react-datepicker.css';
import { useAgentOptions } from '../contexts/AgentOptionsContext';

registerLocale('es', es);

interface AgentOption {
  value: string;
  label: string;
}

interface FilterBarProps {
  isAdminGlobal: boolean;
  paisFilter: string;
  setPaisFilter: (value: string) => void;
  mesFilter: string;
  setMesFilter: (value: string) => void;
  yearFilter: string;
  setYearFilter: (value: string) => void;
  // Fechas ISO exactas del rango seleccionado (preservan el dia).
  fechaInicio?: string;
  fechaFin?: string;
  setFechaInicio?: (value: string) => void;
  setFechaFin?: (value: string) => void;
  // Filtro de agente (lista dinamica segun el pais). El FilterBar maneja
  // su propio state interno de agentFilter y lo persiste al localStorage.
  agentOptions?: AgentOption[];
  // Callback opcional para notificar al padre del agente seleccionado
  // (ej: para que recargue datos del panel). Si no se pasa, solo se
  // persiste al localStorage.
  onAgentChange?: (value: string) => void;
  theme?: 'light' | 'dark';
  onApply?: () => void;
}

const MESES = [
  { value: '01', label: 'Ene' },
  { value: '02', label: 'Feb' },
  { value: '03', label: 'Mar' },
  { value: '04', label: 'Abr' },
  { value: '05', label: 'May' },
  { value: '06', label: 'Jun' },
  { value: '07', label: 'Jul' },
  { value: '08', label: 'Ago' },
  { value: '09', label: 'Sep' },
  { value: '10', label: 'Oct' },
  { value: '11', label: 'Nov' },
  { value: '12', label: 'Dic' },
];

const ANIOS = () => {
  const currentYear = new Date().getFullYear();
  const years: string[] = [];
  for (let y = currentYear; y >= currentYear - 5; y--) {
    years.push(String(y));
  }
  return years;
};

export const FilterBar: React.FC<FilterBarProps> = ({
  isAdminGlobal,
  paisFilter,
  setPaisFilter,
  mesFilter,
  setMesFilter,
  yearFilter,
  setYearFilter,
  fechaInicio,
  fechaFin,
  setFechaInicio,
  setFechaFin,
  agentOptions: agentOptionsProp,
  onAgentChange,
  theme = 'light',
  onApply,
}) => {
  // Si no se pasan agentOptions como prop, usar el context global
  // (donde SupervisorPanel/AdminPanel publican la lista de agentes).
  const contextAgents = useAgentOptions();
  const agentOptions = agentOptionsProp ?? contextAgents.options;
  const years = ANIOS();

  // State local del agente: persiste en localStorage.
  const [agentLocal, setAgentLocal] = React.useState<string>(() => {
    try {
      return JSON.parse(localStorage.getItem('sac_filters') || '{}').agentFilter || 'todos';
    } catch { return 'todos'; }
  });

  // Escuchar evento global de "reset" para limpiar todos los inputs del FilterBar.
  // Disparado por el boton "Limpiar" del SupervisorPanel.
  React.useEffect(() => {
    const handler = () => {
      if (setFechaInicio) setFechaInicio('');
      if (setFechaFin) setFechaFin('');
      setMesFilter('');
      setYearFilter('');
      setAgentLocal('todos');
    };
    window.addEventListener('sac-filters-reset', handler);
    return () => window.removeEventListener('sac-filters-reset', handler);
  }, [setFechaInicio, setFechaFin, setMesFilter, setYearFilter]);

  const handleAgentChange = (value: string) => {
    setAgentLocal(value);
    // Persistir
    try {
      const current = JSON.parse(localStorage.getItem('sac_filters') || '{}');
      current.agentFilter = value;
      localStorage.setItem('sac_filters', JSON.stringify(current));
    } catch {}
    if (onAgentChange) onAgentChange(value);
  };

  // El Calendar necesita el value completo en formato ISO (YYYY-MM-DD).
  // Prioridad:
  //  1. fechaInicio/fechaFin ISO (rango exacto guardado) si estan presentes.
  //  2. mesFilter/yearFilter (compatibilidad) -> dia 1 (Desde) / ultimo dia (Hasta).
  const fechaInicioStr = (() => {
    if (fechaInicio) return fechaInicio;
    if (!mesFilter || !yearFilter) return '';
    return `${yearFilter}-${mesFilter}-01`;
  })();
  const fechaFinStr = (() => {
    if (fechaFin) return fechaFin;
    if (!mesFilter || !yearFilter) return '';
    const y = parseInt(yearFilter);
    const m = parseInt(mesFilter);
    return new Date(y, m, 0).toISOString().split('T')[0];
  })();

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {/* País - solo ADMIN_GLOBAL */}
      {isAdminGlobal && (
        <select
          value={paisFilter}
          onChange={(e) => { setPaisFilter(e.target.value); }}
          className="px-2 py-1 rounded-md border text-[11px] font-medium focus:outline-none focus:ring-1 focus:ring-blue-500"
          style={{
            backgroundColor: theme === 'dark' ? '#0f172a' : '#f1f5f9',
            borderColor: 'rgba(148, 163, 184, 0.25)',
            color: theme === 'dark' ? '#e2e8f0' : '#334155',
            cursor: 'pointer',
          }}
        >
          <option value="all">Todos los países</option>
          <option value="Guatemala">Guatemala</option>
          <option value="ElSalvador">El Salvador</option>
        </select>
      )}

      {/* Calendario: rango de fechas (desde - hasta).
          Para preservar el dia exacto que selecciona el usuario,
          usamos useState local que NO se reconstruye con dia 01. */}
      <DateRangePicker
        valueInicio={fechaInicioStr}
        valueFin={fechaFinStr}
        onChange={(inicio, fin) => {
          if (!inicio || !fin) {
            setMesFilter('');
            setYearFilter('');
            // Limpiar tambien las fechas exactas para que el persistFilters
            // en Layout envie strings vacios al backend (no filtro de fecha).
            if (setFechaInicio) setFechaInicio('');
            if (setFechaFin) setFechaFin('');
            return;
          }
          // Tomamos mes y año del INICIO del rango para el backend.
          const [y, m] = inicio.split('-');
          setMesFilter(m);
          setYearFilter(y);
          // Ademas propagamos las fechas exactas al padre para que persista
          // el rango completo (no solo el mes). Ver Layout para la propagacion.
          if (setFechaInicio) setFechaInicio(inicio);
          if (setFechaFin) setFechaFin(fin);
        }}
        theme={theme}
      />

      {/* Filtro de agente (a la par del calendario) */}
      {agentOptions && agentOptions.length > 0 && (
        <select
          value={agentLocal}
          onChange={(e) => handleAgentChange(e.target.value)}
          className="px-2 py-1 rounded-md border text-[11px] font-medium focus:outline-none focus:ring-1 focus:ring-blue-500"
          style={{
            backgroundColor: theme === 'dark' ? '#0f172a' : '#f1f5f9',
            borderColor: 'rgba(148, 163, 184, 0.25)',
            color: theme === 'dark' ? '#e2e8f0' : '#334155',
            cursor: 'pointer',
            maxWidth: '160px',
          }}
          title="Agente"
        >
          {agentOptions.map(opt => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>
      )}

      {/* Botón aplicar: SIEMPRE visible, el usuario debe dar clic para refrescar */}
      <button
        onClick={onApply}
        className="px-2.5 py-1 text-[11px] font-semibold rounded-md transition-all hover:opacity-90"
        style={{
          backgroundColor: '#3b82f6',
          color: '#ffffff',
        }}
      >
        Aplicar
      </button>
    </div>
  );
};

// Componente de rango de fechas con 2 datepickers (Desde, Hasta).
// Usa react-datepicker que SIEMPRE muestra el formato DD-MM-YYYY
// independientemente del locale del navegador (input type="date" usa
// el locale del navegador que puede ser MM/DD/YYYY o DD/MM/YYYY).
//
// Mantiene state local propio para que el dia exacto que el usuario selecciona
// no se "pierda" al re-renderizar (ej: si solo guardamos mes+ano, el dia siempre
// seria 01). Aqui guardamos fechaInicio/fechaFin como strings ISO (YYYY-MM-DD).
//
// Regla: el rango siempre debe tener al menos 1 dia. Si el usuario selecciona
// Desde >= Hasta, ajustamos automaticamente el otro lado al dia siguiente/anterior
// para evitar rangos invalidos (ej: Desde=3 jul, Hasta=3 jul = 0 dias).
const DateRangePicker: React.FC<{
  valueInicio: string;
  valueFin: string;
  onChange: (inicio: string, fin: string) => void;
  theme: 'light' | 'dark';
}> = ({ valueInicio, valueFin, onChange, theme }) => {
  // Convertir ISO (YYYY-MM-DD) <-> Date object
  const isoToDate = (iso: string): Date | null => {
    if (!iso) return null;
    const d = new Date(iso + 'T00:00:00');
    return isNaN(d.getTime()) ? null : d;
  };
  const dateToIso = (d: Date | null): string => {
    if (!d) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  // State local para preservar el dia exacto que el usuario selecciona.
  const [inicio, setInicio] = React.useState<Date | null>(isoToDate(valueInicio));
  const [fin, setFin] = React.useState<Date | null>(isoToDate(valueFin));
  // Sincronizar cuando cambia el value desde el padre (storage event, reset, etc).
  React.useEffect(() => {
    setInicio(isoToDate(valueInicio));
  }, [valueInicio]);
  React.useEffect(() => {
    setFin(isoToDate(valueFin));
  }, [valueFin]);

  // Suma N dias a una fecha.
  const addDays = (d: Date, n: number): Date => {
    const r = new Date(d);
    r.setDate(r.getDate() + n);
    return r;
  };

  // Regla: si Desde >= Hasta, ajustamos Hasta al dia siguiente de Desde.
  const handleInicioChange = (d: Date | null) => {
    setInicio(d);
    let newFin = fin;
    if (d && fin && d.getTime() >= fin.getTime()) {
      newFin = addDays(d, 1);
      setFin(newFin);
    }
    onChange(dateToIso(d), dateToIso(newFin));
  };

  // Regla inversa: si Hasta <= Desde, ajustamos Desde al dia anterior de Hasta.
  const handleFinChange = (d: Date | null) => {
    setFin(d);
    let newInicio = inicio;
    if (d && inicio && d.getTime() <= inicio.getTime()) {
      newInicio = addDays(d, -1);
      setInicio(newInicio);
    }
    onChange(dateToIso(newInicio), dateToIso(d));
  };

  const labelStyle: React.CSSProperties = {
    color: theme === 'dark' ? '#94a3b8' : '#64748b',
  };
  const pickerStyles: React.CSSProperties = {
    fontSize: '11px',
    padding: '4px 8px',
    borderRadius: '6px',
    border: '1px solid rgba(148, 163, 184, 0.25)',
    backgroundColor: theme === 'dark' ? '#0f172a' : '#f1f5f9',
    color: theme === 'dark' ? '#e2e8f0' : '#334155',
    cursor: 'pointer',
    minWidth: '110px',
  };

  // Input custom para react-datepicker (necesita forwardRef + onClick para abrir popup).
  // eslint-disable-next-line react/display-name
  const CustomInput = React.forwardRef<HTMLInputElement, any>(({ value, onClick, ...rest }, ref) => (
    <input
      ref={ref}
      value={value}
      onClick={onClick}
      {...rest}
      readOnly
      placeholder="DD-MM-YYYY"
      className="px-2 py-1 rounded-md border text-[11px] font-medium focus:outline-none focus:ring-1 focus:ring-blue-500"
      style={pickerStyles}
    />
  ));

  return (
    <div className="flex items-center gap-1">
      <span className="text-[10px] font-medium opacity-70" style={labelStyle}>
        Desde
      </span>
      <DatePicker
        selected={inicio}
        onChange={(d) => handleInicioChange(d)}
        dateFormat="dd-MM-yyyy"
        locale="es"
        selectsStart
        startDate={inicio || undefined}
        endDate={fin || undefined}
        maxDate={fin || undefined}
        customInput={<CustomInput />}
        isClearable
        popperPlacement="bottom-end"
      />
      <span className="text-[11px] opacity-60">→</span>
      <span className="text-[10px] font-medium opacity-70" style={labelStyle}>
        Hasta
      </span>
      <DatePicker
        selected={fin}
        onChange={(d) => handleFinChange(d)}
        dateFormat="dd-MM-yyyy"
        locale="es"
        selectsEnd
        startDate={inicio || undefined}
        endDate={fin || undefined}
        minDate={inicio || undefined}
        customInput={<CustomInput />}
        isClearable
        popperPlacement="bottom-end"
      />
    </div>
  );
};

export default FilterBar;
