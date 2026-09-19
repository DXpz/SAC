const FILTERS_KEY = 'sac_filters';

export type StoredFilters = {
  paisFilter?: string;
  mesFilter?: string;
  yearFilter?: string;
  // Fechas ISO completas para el date range picker. Si estan vacias,
  // se usa mesFilter/yearFilter como fallback (compatibilidad).
  fechaInicio?: string;
  fechaFin?: string;
  // Filtro de agente persistido.
  agentFilter?: string;
};

export const getStoredFilters = (): StoredFilters => {
  try {
    const raw = localStorage.getItem(FILTERS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

// Inicializa los filtros por defecto si no hay ninguno guardado.
// Por defecto: SIN filtro de fecha (muestra TODO el historial). País queda en 'all'
// para ADMIN_GLOBAL o se asigna según el país del usuario para roles normales.
// El usuario puede seleccionar un rango de fechas con el calendario.
export const ensureDefaultFilters = (): StoredFilters => {
  const current = getStoredFilters();

  // Si el usuario YA personalizo cualquier filtro, respetar su eleccion.
  // No migrar automaticamente: la seleccion explicita del usuario siempre gana.
  if (Object.keys(current).length > 0) return current;

  // Si no hay filtros guardados, inicializar con el MES ACTUAL como default
  // (del 01 al 30/31 segun corresponda). Asi el usuario ve al entrar solo
  // los casos creados este mes, sin tener que configurar nada.
  // El puede usar el calendario para cambiar el rango manualmente.
  const now = new Date();
  const mes = String(now.getMonth() + 1).padStart(2, '0'); // 01-12
  const anio = String(now.getFullYear());
  const defaults: StoredFilters = {
    paisFilter: 'all',
    mesFilter: mes,
    yearFilter: anio,
  };
  localStorage.setItem(FILTERS_KEY, JSON.stringify(defaults));
  return defaults;
};

export const setStoredFilters = (filters: StoredFilters) => {
  localStorage.setItem(FILTERS_KEY, JSON.stringify(filters));
  window.dispatchEvent(new CustomEvent('sac-filters-changed', { detail: filters }));
};

export const getDateFiltros = (filters: StoredFilters) => {
  // Prioridad: fechaInicio/fechaFin (rangos ISO exactos)
  if (filters.fechaInicio && filters.fechaFin) {
    return {
      fechaInicio: new Date(filters.fechaInicio).toISOString(),
      fechaFin: new Date(filters.fechaFin + 'T23:59:59.999').toISOString(),
    };
  }
  // Fallback: mesFilter + yearFilter (compatibilidad)
  const { mesFilter, yearFilter } = filters;
  if (!mesFilter && !yearFilter) return {};
  if (!mesFilter && yearFilter) {
    const y = parseInt(yearFilter);
    return {
      fechaInicio: new Date(y, 0, 1).toISOString(),
      fechaFin: new Date(y, 11, 31, 23, 59, 59, 999).toISOString(),
    };
  }
  const y = yearFilter ? parseInt(yearFilter) : new Date().getFullYear();
  const m = parseInt(mesFilter) - 1;
  const inicio = new Date(y, m, 1);
  const fin = new Date(y, m + 1, 0);
  fin.setHours(23, 59, 59, 999);
  return {
    fechaInicio: inicio.toISOString(),
    fechaFin: fin.toISOString(),
  };
};

// Obtiene el pais del filtro para pasar al API.
// Retorna undefined si es 'all' o vacío (no filtrar).
// Retorna 'GT' o 'SV' según corresponda.
export const getPaisFromFilters = (): string | undefined => {
  const filters = getStoredFilters();
  const pais = filters.paisFilter || 'all';
  if (pais === 'all') return undefined;
  if (pais === 'Guatemala') return 'GT';
  if (pais === 'ElSalvador') return 'SV';
  return undefined;
};
