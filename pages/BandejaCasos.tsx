
import React, { useEffect, useState, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { api } from '../services/api';
import { sapService } from '../services/sapService';
import { getUserCountry } from '../services/caseService';
import { Case, CaseStatus, Cliente, Categoria, Agente } from '../types';
import { STATE_COLORS } from '../constants';
import { Search, Plus, Filter, ChevronRight, RefreshCw, X, Grid3x3, List, User, Eye, Clock, Bell, Download, FileSpreadsheet, Paperclip, RotateCcw } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import LoadingScreen from '../components/LoadingScreen';
import { getStoredFilters, getDateFiltros, getPaisFromFilters } from '../services/filterService';
import { exportToExcel, ExcelColumn } from '../utils/excelExport';

const BandejaCasos: React.FC = () => {
  const [casos, setCasos] = useState<Case[]>([]);
  // Eliminated filtered state - using useMemo instead
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [categoriaFilter, setCategoriaFilter] = useState<string>('all');
  const [agenteFilter, setAgenteFilter] = useState<string>('all');
  const [slaFilter, setSlaFilter] = useState<string>('all'); // all, vencido, en-riesgo, dentro-sla
  const [etapaFilter, setEtapaFilter] = useState<string>(''); // etapa clickeada en Pipeline
  const [showCerrados, setShowCerrados] = useState<boolean>(false); // menu "Casos Cerrados"
  const [adjuntosFilter, setAdjuntosFilter] = useState<string>('all'); // all | with | without
  const [reaperturaFilter, setReaperturaFilter] = useState<string>('all'); // all | reaperturados
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [agentes, setAgentes] = useState<Agente[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  // Estados de workflow cargados desde el webhook (incluye flag isFinal)
  const [estados, setEstados] = useState<Array<{ id: string; name: string; order?: number; isFinal?: boolean }>>([]);
  // Paginación
  const [currentPage, setCurrentPage] = useState(1);
  const PAGE_SIZE = 20;
  const [userCountry, setUserCountry] = useState<'SV' | 'GT' | null>(null);
  const { theme } = useTheme();
  const currentUser = api.getUser();
  const isAdmin = currentUser?.role?.toUpperCase() === 'ADMIN' || currentUser?.role?.toUpperCase() === 'ADMINISTRADOR' || currentUser?.role?.toUpperCase() === 'ADMIN_GLOBAL';
  const isAdminGlobal = currentUser?.role === 'ADMIN_GLOBAL';
  const isAgente = currentUser?.role === 'AGENTE';
  const isGerente = currentUser?.role === 'GERENTE';
  const isSupervisor = currentUser?.role === 'SUPERVISOR';

  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  // Leer ?filter= de la URL al montar y cuando cambia (deep-link desde cards o menu).
  // Importante: este efecto debe correr tambien cuando el usuario navega entre
  // Bandeja Global y Casos Cerrados, porque el componente NO se re-monta.
  // FIX: solo setea si el valor realmente cambia, para evitar loop infinito
  // con el useEffect de navegacion que cambia location.search.
  useEffect(() => {
    const f = searchParams.get('filter');
    const etapa = searchParams.get('etapa');
    // Soporta deep-link desde SupervisorPanel/GerenteDashboard/AdminPanel
    // via navigate('/app/casos', { state: { estadoFilter: 'X' } }).
    const estadoFilterFromState = (location.state as any)?.estadoFilter;
    if (estadoFilterFromState && estadoFilterFromState !== statusFilter) {
      setStatusFilter(estadoFilterFromState);
      // Si el estado es final (Cerrado/Resuelto/Finalizado), los casos
      // viven en la vista de "Casos Cerrados". Si no activamos
      // showCerrados, el filtro no muestra nada.
      const isFinalState = /cerrado|resuelto|finalizado/i.test(estadoFilterFromState);
      if (isFinalState && !showCerrados) setShowCerrados(true);
    }
    if (etapa && etapa !== etapaFilter) setEtapaFilter(etapa);
    if (f === 'etapas-vencidas') {
      // Casos con etapas vencidas (por etapa, no global).
      // FIX 2026-09-21: incluir casos cerrados para que se vean los que se
      // cerraron despues de vencer su SLA (comun en el pipeline).
      if (!showCerrados) setShowCerrados(true);
      setSlaFilter('vencido-etapa');
    } else if (f === 'vencidos') {
      // Casos vencidos globalmente (SLA total > 7 dias habiles). Puede incluir
      // casos abiertos y cerrados (los que se cerraron tarde). Por eso
      // forzamos showCerrados=true para ver el universo completo.
      if (!showCerrados) setShowCerrados(true);
      if (slaFilter !== 'vencido-global') setSlaFilter('vencido-global');
    } else if (f === 'cerrados') {
      if (!showCerrados) setShowCerrados(true);
      if (slaFilter !== 'all') setSlaFilter('all');
    } else if (f && f.startsWith('estado:')) {
      const estadoNombre = f.substring('estado:'.length);
      if (estadoNombre !== statusFilter) setStatusFilter(estadoNombre);
    } else {
      // Sin filter URL: sincronizar showCerrados con la URL actual.
      // FIX 2026-09-21: antes hacia setShowCerrados(false) aca, lo que causaba
      // un loop infinito con el Effect 2 que navega a /app/casos cuando
      // showCerrados=false y location.search='?filter=cerrados'. Al quitar
      // el set, la sincronizacion queda a cargo SOLO del Effect 2.
      // Sin filter ni etapa: Bandeja Global. NO modificar showCerrados aqui
      // para evitar el loop.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search, location.state]);

  // Función para normalizar el estado del caso
  const normalizeStatus = (status: string | CaseStatus | undefined): CaseStatus => {
    if (!status) return CaseStatus.NUEVO;
    const statusStr = String(status).trim();
    // Buscar coincidencia exacta o por valor del enum
    const statusValues = Object.values(CaseStatus);
    const matchedStatus = statusValues.find(s => {
      const sNormalized = s.toLowerCase().replace(/\s+/g, '');
      const statusNormalized = statusStr.toLowerCase().replace(/\s+/g, '');
      return s === statusStr || s.toLowerCase() === statusStr.toLowerCase() || sNormalized === statusNormalized;
    });
    return (matchedStatus as CaseStatus) || CaseStatus.NUEVO;
  };

  // Determina si un caso está en un estado final.
  // 1) Usa primero los estados finales específicos del caso (estadosFinales del webhook).
  // 2) Si no hay estadosFinales, usa los estados dinámicos globales del webhook (estados con isFinal).
  // 3) Como último fallback, considera finales RESUELTO y CERRADO del enum CaseStatus.
  const isEstadoFinal = React.useCallback(
    (caso: Case | any): boolean => {
      if (!caso) return false;
      const raw = String(((caso as any).status || (caso as any).estado) ?? '').trim();
      if (!raw) return false;

      // 1) Revisar estadosFinales que vienen en el propio caso desde el webhook
      const estadosFinales = ((caso as any).estadosFinales || []) as any[];
      if (Array.isArray(estadosFinales) && estadosFinales.length > 0) {
        const normalizedRaw = raw.toLowerCase().replace(/\s+/g, '_');

        const estadoFinalEncontrado = estadosFinales.find((ef: any) => {
          if (!ef || ef.estado_final !== true) return false;

          const id = String(ef.id ?? '').trim();
          const nombre = String(ef.nombre ?? ef.name ?? '').trim();

          const idNorm = id.toLowerCase().replace(/\s+/g, '_');
          const nombreNorm = nombre.toLowerCase().replace(/\s+/g, '_');

          return (
            id === raw ||
            nombre === raw ||
            idNorm === normalizedRaw ||
            nombreNorm === normalizedRaw
          );
        });

        if (estadoFinalEncontrado) {
          return true;
        }
      }

      // 2) Si tenemos estados globales del webhook, utilizar su flag isFinal
      if (estados && estados.length > 0) {
        const normalizedRaw = raw.toLowerCase().replace(/\s+/g, '_');

        const estadoDelCaso = estados.find((e) => {
          const idNorm = String(e.id ?? '')
            .trim()
            .toLowerCase()
            .replace(/\s+/g, '_');
          const nameNorm = String(e.name ?? '')
            .trim()
            .toLowerCase()
            .replace(/\s+/g, '_');
          return idNorm === normalizedRaw || nameNorm === normalizedRaw;
        });

        if (estadoDelCaso) {
          return estadoDelCaso.isFinal === true;
        }
      }

      // Fallback: usar los estados finales del enum
      const normalizedStatus = normalizeStatus(raw);
      return (
        normalizedStatus === CaseStatus.RESUELTO ||
        normalizedStatus === CaseStatus.CERRADO
      );
    },
    [estados]
  );

  const formatCountry = (value?: string) => {
    if (!value) return 'N/A';
    const normalized = value.toString().trim().toUpperCase();
    if (!normalized) return 'N/A';
    if (normalized === 'SV' || normalized === 'GT') return normalized;
    if (normalized === 'EL SALVADOR' || normalized === 'EL_SALVADOR' || normalized === 'ELSALVADOR') return 'SV';
    if (normalized === 'GUATEMALA') return 'GT';
    return value;
  };

  const getCaseCountry = (caso: Case) => {
    const rawCountry = (caso as any).pais || (caso as any).country || caso.cliente?.pais;
    return formatCountry(rawCountry);
  };

  // Función helper para obtener y normalizar el país del agente
  const getAgentCountry = async (): Promise<'SV' | 'GT' | null> => {
    try {
      // Primero intentar desde api.getUser() que puede tener datos más actualizados
      const currentUser = api.getUser();
      let pais = currentUser?.pais || '';
      
      // Si el país es string vacío, tratarlo como undefined
      if (pais && String(pais).trim() !== '') {
        const paisNormalizado = String(pais).trim().toUpperCase();
        
        if (paisNormalizado === 'SV' || paisNormalizado === 'EL_SALVADOR' || paisNormalizado === 'EL SALVADOR' || paisNormalizado.includes('SALVADOR')) {
          return 'SV';
        }
        if (paisNormalizado === 'GT' || paisNormalizado === 'GUATEMALA' || paisNormalizado.includes('GUATEMALA')) {
          return 'GT';
        }
      }
      
      // Fallback: leer desde localStorage directamente
      const userStr = localStorage.getItem('intelfon_user');
      if (!userStr) {
        return null;
      }
      
      const user = JSON.parse(userStr);
      pais = user.pais || user.country || '';
      
      // Si el país es string vacío, intentar obtenerlo desde la lista de usuarios
      if (!pais || String(pais).trim() === '') {
        try {
          const usuarios = await api.getUsuarios();
          const usuarioCompleto = usuarios.find((u: any) => 
            u.id === user.id || 
            u.idAgente === user.id || 
            u.id_agente === user.id ||
            u.id_usuario === user.id ||
            u.email === user.email ||
            (u.nombre && u.nombre.toUpperCase() === user.name.toUpperCase())
          );
          
          if (usuarioCompleto) {
            pais = usuarioCompleto.pais || usuarioCompleto.country || usuarioCompleto.país || '';
            if (pais && String(pais).trim() !== '') {
              const updatedUser = { ...user, pais: pais };
              localStorage.setItem('intelfon_user', JSON.stringify(updatedUser));
            }
          }
        } catch (error) {
        }
      }
      
      // Validar que el país no sea string vacío
      if (!pais || String(pais).trim() === '') {
        return null;
      }
      
      // Normalizar a códigos de 2 letras
      const paisNormalizado = String(pais).trim().toUpperCase();
      
      // El Salvador: SV, El_Salvador, El Salvador, etc.
      if (paisNormalizado === 'SV' || 
          paisNormalizado === 'EL_SALVADOR' || 
          paisNormalizado === 'EL SALVADOR' ||
          paisNormalizado.includes('SALVADOR')) {
        return 'SV';
      }
      if (paisNormalizado === 'GT' || 
          paisNormalizado === 'GUATEMALA' ||
          paisNormalizado.includes('GUATEMALA')) {
        return 'GT';
      }
      return null;
    } catch (error) {
      return null;
    }
  };

  // Función helper para normalizar el país de un caso
  const normalizeCaseCountry = (pais: string | undefined): 'SV' | 'GT' | null => {
    // Si no hay país o es string vacío, retornar null
    if (!pais || String(pais).trim() === '') {
      return null;
    }
    
    const paisNormalizado = String(pais).trim().toUpperCase();
    
    // El Salvador
    if (paisNormalizado === 'SV' || 
        paisNormalizado === 'EL_SALVADOR' || 
        paisNormalizado === 'EL SALVADOR' ||
        paisNormalizado.includes('SALVADOR')) {
      return 'SV';
    }
    
    // Guatemala
    if (paisNormalizado === 'GT' || 
        paisNormalizado === 'GUATEMALA' ||
        paisNormalizado.includes('GUATEMALA')) {
      return 'GT';
    }
    
    return null;
  };

  const esCasoReaperturado = (caso: Case): boolean =>
    caso.reaperturado === true || (caso as any).reaperturado === 'true';

  const renderEtiquetaReaperturado = (caso: Case) => {
    if (!esCasoReaperturado(caso)) return null;
    return (
      <span
        className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold rounded-md border whitespace-nowrap"
        title="Este caso fue reaperturado"
        style={{
          backgroundColor: theme === 'dark' ? 'rgba(245, 158, 11, 0.15)' : '#fef3c7',
          color: theme === 'dark' ? '#fbbf24' : '#b45309',
          borderColor: theme === 'dark' ? 'rgba(245, 158, 11, 0.35)' : '#f59e0b'
        }}
      >
        <RotateCcw className="w-3 h-3" />
        Reaperturado
      </span>
    );
  };

  // Función para obtener colores del badge de estado (como en Admin de usuarios)
  const getStatusBadgeStyle = (status: CaseStatus): { bg: string; text: string; border: string } => {
    const dark: Record<CaseStatus, { bg: string; text: string; border: string }> = {
      [CaseStatus.NUEVO]: { bg: 'rgba(59, 130, 246, 0.15)', text: '#3b82f6', border: 'rgba(59, 130, 246, 0.3)' },
      [CaseStatus.EN_PROCESO]: { bg: 'rgba(245, 158, 11, 0.15)', text: '#f59e0b', border: 'rgba(245, 158, 11, 0.3)' },
      [CaseStatus.PENDIENTE_CLIENTE]: { bg: 'rgba(168, 85, 247, 0.15)', text: '#a855f7', border: 'rgba(168, 85, 247, 0.3)' },
      [CaseStatus.ESCALADO]: { bg: 'rgba(239, 68, 68, 0.15)', text: '#ef4444', border: 'rgba(239, 68, 68, 0.3)' },
      [CaseStatus.RESUELTO]: { bg: 'rgba(34, 197, 94, 0.15)', text: '#22c55e', border: 'rgba(34, 197, 94, 0.3)' },
      [CaseStatus.CERRADO]: { bg: 'rgba(148, 163, 184, 0.15)', text: '#94a3b8', border: 'rgba(148, 163, 184, 0.3)' }
    };
    const light: Record<CaseStatus, { bg: string; text: string; border: string }> = {
      [CaseStatus.NUEVO]: { bg: '#dbeafe', text: '#1e40af', border: '#3b82f6' },
      [CaseStatus.EN_PROCESO]: { bg: '#fef3c7', text: '#92400e', border: '#f59e0b' },
      [CaseStatus.PENDIENTE_CLIENTE]: { bg: '#f3e8ff', text: '#6b21a8', border: '#a855f7' },
      [CaseStatus.ESCALADO]: { bg: '#fee2e2', text: '#991b1b', border: '#ef4444' },
      [CaseStatus.RESUELTO]: { bg: '#d1fae5', text: '#065f46', border: '#10b981' },
      [CaseStatus.CERRADO]: { bg: '#f1f5f9', text: '#334155', border: '#64748b' }
    };
    const style = theme === 'dark' ? dark[status] : light[status];
    return style || (theme === 'dark' ? { bg: 'rgba(148, 163, 184, 0.15)', text: '#94a3b8', border: 'rgba(148, 163, 184, 0.3)' } : { bg: '#f1f5f9', text: '#475569', border: '#cbd5e1' });
  };

  // Badge estilo para empresa (SV / GT)
  const getEmpresaBadgeStyle = (paisCode: string): { bg: string; text: string; border: string } => {
    if (paisCode === 'SV') return theme === 'dark' ? { bg: 'rgba(59, 130, 246, 0.15)', text: '#60a5fa', border: 'rgba(59, 130, 246, 0.3)' } : { bg: '#dbeafe', text: '#1d4ed8', border: '#3b82f6' };
    if (paisCode === 'GT') return theme === 'dark' ? { bg: 'rgba(34, 197, 94, 0.15)', text: '#4ade80', border: 'rgba(34, 197, 94, 0.3)' } : { bg: '#dcfce7', text: '#166534', border: '#22c55e' };
    return theme === 'dark' ? { bg: 'rgba(148, 163, 184, 0.15)', text: '#94a3b8', border: 'rgba(148, 163, 184, 0.3)' } : { bg: '#f1f5f9', text: '#475569', border: '#cbd5e1' };
  };

  // Badge estilo para categoría
  const getCategoriaBadgeStyle = (): { bg: string; text: string; border: string } => {
    return theme === 'dark' ? { bg: 'rgba(100, 116, 139, 0.15)', text: '#94a3b8', border: 'rgba(148, 163, 184, 0.3)' } : { bg: '#f1f5f9', text: '#475569', border: '#cbd5e1' };
  };

  // Cargar estados de workflow (incluidos los estados finales) desde el webhook
  useEffect(() => {
    let isMounted = true;

    const loadEstados = async () => {
      if (typeof (api as any).readEstados !== 'function') {
        return;
      }
      try {
        const estadosResponse = await (api as any).readEstados();
        if (isMounted && Array.isArray(estadosResponse)) {
          const estadosMapeados = estadosResponse.map((e: any) => ({
            id: String(e.id),
            name: e.nombre,
            order: e.orden,
            isFinal: e.estado_final
          }));
          setEstados(estadosMapeados as Array<{ id: string; name: string; order?: number; isFinal?: boolean }>);
        }
      } catch (e) {
        // Si falla, simplemente usaremos el fallback basado en CaseStatus
      }
    };

    loadEstados();

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    const init = async () => {
      const country = await getUserCountry();
      setUserCountry(country);
    };
    init();
  }, []);

  // Cargar datos iniciales
  useEffect(() => {
    if (userCountry === undefined) return;
    const initializeData = async () => {
      try {
        // Cargar clientes segun el pais del usuario.
        // Para ADMIN_GLOBAL, userCountry es null -> cargar SV+GT
        let clientesData: any[] = [];
        if (userCountry) {
          const code = userCountry === 'Guatemala' ? 'GT' : 'SV';
          clientesData = await sapService.getClientesListado(code);
        } else {
          const [sv, gt] = await Promise.all([
            sapService.getClientesListado('SV'),
            sapService.getClientesListado('GT')
          ]);
          clientesData = [...sv, ...gt];
        }
        setClientes(clientesData);
        // Cargar el resto en paralelo
        await Promise.all([
          loadCasos(),
          api.getCategorias().then(data => { setCategorias(data); return data; }),
          api.getAgentes(userCountry).then(data => { setAgentes(data); return data; })
        ]);
      } catch (err) {
        console.error('Error loading initial data:', err);
      }
    };
    initializeData();
  }, [userCountry]);

  // Ref para evitar stale closure en el event listener
  const loadCasosRef = useRef<() => Promise<Case[] | undefined>>(() => Promise.resolve([]));

  // Escuchar cambios de filtro global
  useEffect(() => {
    const handler = () => loadCasosRef.current();
    window.addEventListener('sac-filter-applied', handler);
    return () => window.removeEventListener('sac-filter-applied', handler);
  }, []);

  // Escuchar actualizaciones de casos (cambio de estado, gestión registrada, etc.)
  useEffect(() => {
    const handler = () => loadCasosRef.current();
    window.addEventListener('sac-case-updated', handler);
    return () => window.removeEventListener('sac-case-updated', handler);
  }, []);


  const normalizeId = (id: string): string => {
  if (!id) return '';
  let normalized = id.trim().toUpperCase();
  if (!normalized.startsWith('CL')) {
    normalized = 'CL' + normalized.replace(/^CL/i, '');
  }
  const match = normalized.match(/^CL0*(\d+)$/);
  if (match) {
    normalized = 'CL' + match[1].padStart(6, '0');
  }
  return normalized;
};

const findClienteById = (clientId: string, clientesList: Cliente[]): Cliente | undefined => {
  if (!clientId) return undefined;
  const normalized = normalizeId(clientId);
  return clientesList.find(cli => {
    const cliNorm = normalizeId(cli.CardCode);
    return cliNorm === normalized || cli.CardCode === clientId;
  });
};

const findCategoriaById = (categoriaId: string | number, categoriasList: Categoria[]): Categoria | undefined => {
  return categoriasList.find(cat => String(cat.idCategoria) === String(categoriaId));
};

const enrichCase = (caso: Case, clientesList: Cliente[], categoriasList: Categoria[]): Case => {
  const enriched = { ...caso };
  // Si el backend ya envio el cliente correcto, usarlo
  if (caso.cliente && (caso.cliente as any).CardCode && enriched.clientId === (caso.cliente as any).CardCode) {
    enriched.clientName = (caso.cliente as any).CardName || enriched.clientName;
    return enriched;
  }
  if (clientesList.length > 0 && caso.clientId) {
    // Filtrar clientes por pais del caso para evitar match cruzado
    const casoPais = (caso as any).pais === 'SV' ? 'ElSalvador' : ((caso as any).pais === 'GT' ? 'Guatemala' : (caso as any).pais);
    const clientesFiltrados = casoPais
      ? clientesList.filter(c => (c as any).pais === casoPais)
      : clientesList;
    const cliente = findClienteById(caso.clientId, clientesFiltrados);
    if (cliente && (!caso.clientName || caso.clientName === 'Por definir')) {
      enriched.clientName = cliente.CardName;
      enriched.clientEmail = caso.clientEmail || (cliente as any).Email || '';
      enriched.clientPhone = caso.clientPhone || (cliente as any).Telefono || '';
      enriched.cliente = cliente;
    }
    enriched.emailNotificacion = (caso as any).emailNotificacion || (caso as any).email_notificacion || caso.emailNotificacion || '';
  }
  if (categoriasList.length > 0 && caso.categoria?.idCategoria) {
    const categoria = findCategoriaById(caso.categoria.idCategoria, categoriasList);
    if (categoria && (!caso.category || caso.category === 'General')) {
      enriched.category = categoria.nombre;
      enriched.categoria = categoria;
    }
  }
  return enriched;
};

const enrichCases = (casosList: Case[], clientesList: Cliente[], categoriasList: Categoria[]): Case[] => {
  return casosList.map(c => enrichCase(c, clientesList, categoriasList));
};

const loadCategorias = async () => {
  try {
    const data = await api.getCategorias();
    setCategorias(data);
    return data;
  } catch (err) {
    return [];
  }
};

  const loadAgentes = async () => {
  try {
    const data = await api.getAgentes(userCountry);
    setAgentes(data);
    return data;
  } catch (err) {
    return [];
  }
};

const loadCasos = async () => {
  setLoading(true);
  setError(null);
  try {
    const filtro = getDateFiltros(getStoredFilters());
    const paisFiltro = getPaisFromFilters();
    const data = await api.getCases(false, true, {
      ...filtro,
      pais: paisFiltro,
      hasDocuments: adjuntosFilter === 'with' ? true : adjuntosFilter === 'without' ? false : undefined
    });
    let casosFiltrados = data || [];
    if (showCerrados) {
      // Menu 'Casos Cerrados': mostrar SOLO los casos en estado final (Cerrado/Resuelto/Finalizado).
      casosFiltrados = casosFiltrados.filter((c: any) => {
        const estado = (c.status || c.estado || '').toLowerCase().trim();
        return ['cerrado', 'resuelto', 'finalizado'].includes(estado);
      });
    } else {
      // Bandeja Global normal: excluir solo Finalizado (mantener Cerrado/Resuelto visibles)
      casosFiltrados = casosFiltrados.filter((c: any) => {
        const estado = (c.status || c.estado || '').toLowerCase().trim();
        return estado !== 'finalizado';
      });
    }
    setCasos(casosFiltrados);
    const updateTime = new Date();
    setLastUpdate(updateTime);
    localStorage.setItem('bandeja_last_update', updateTime.toISOString());
    return data;
  } catch (err: any) {
    setError(err.message || 'Error al cargar los casos desde el servidor. Por favor, intenta nuevamente.');
    setCasos([]);
    return [];
  } finally {
    setLoading(false);
  }
};
loadCasosRef.current = loadCasos;

// Helper: exportar los casos filtrados actuales a Excel (XLSX real)
// Cada modelo de un caso genera UNA FILA SEPARADA. Asi las columnas
// Modelo / Cantidad / IMEI quedan bien estructuradas. Para casos sin
// modelos se genera una sola fila con las columnas de equipos vacias.
const handleExportExcel = () => {
  const currentUser = api.getUser();
  const paisUsuario = currentUser?.pais || '';
  const sufijo = showCerrados ? 'finalizados' : 'abiertos';
  const fecha = new Date().toISOString().slice(0, 10);
  const filename = `bandeja_${sufijo}_${paisUsuario || 'todos'}_${fecha}`;

  // Expandir: un caso con N modelos => N filas (una por modelo).
  // Caso sin modelos => 1 fila con columnas de equipos vacias.
  const filas: any[] = [];
  for (const c of filteredCasos) {
    const modelos: any[] = Array.isArray((c as any).modelosEquipos) ? (c as any).modelosEquipos : [];
    if (modelos.length === 0) {
      filas.push({ ...c, _modelo: '', _cantidad: '', _imei: '' });
    } else {
      for (const m of modelos) {
        filas.push({
          ...c,
          _modelo: m.modelo || '',
          _cantidad: m.cantidad != null ? m.cantidad : '',
          _imei: m.imei || '',
        });
      }
    }
  }

  const columns: ExcelColumn<any>[] = [
    { header: 'ID Caso', value: c => c.ticketNumber || c.case_id || c.idCaso || c.id || '', width: 14 },
    { header: 'Estado', value: c => c.status || c.estado || '', width: 32 },
    { header: 'Prioridad', value: c => c.priority || c.prioridad || '', width: 12 },
    { header: 'Categoría', value: c => (typeof c.categoria === 'object' ? (c.categoria?.nombre || c.categoria?.categoria) : c.categoria) || '', width: 40 },
    { header: 'País', value: c => c.pais || '', width: 14 },
    { header: 'Cliente', value: c => c.clientName || c.cliente?.CardName || '', width: 50 },
    { header: 'ID Cliente', value: c => c.clientId || c.cliente_id || '', width: 12 },
    { header: 'Email Cliente', value: c => c.clientEmail || c.email_cliente || c.emailNotificacion || '', width: 30 },
    { header: 'Contacto', value: c => c.contacto_principal || '', width: 30 },
    { header: 'Teléfono', value: c => c.telefono_cliente || '', width: 16 },
    { header: 'Agente', value: c => (typeof c.agenteAsignado === 'object' ? c.agenteAsignado?.nombre : c.agenteAsignado) || '', width: 20 },
    { header: 'ID Agente', value: c => (typeof c.agenteAsignado === 'object' ? c.agenteAsignado?.id_agente : c.agenteId) || '', width: 16 },
    { header: 'Asunto', value: c => c.subject || c.asunto || '', width: 30 },
    { header: 'SLA Comprometido', value: c => c.slaDias != null ? `${c.slaDias} días` : '', width: 18 },
    { header: 'SLA Vencido', value: c => c.slaExpired ? 'Sí' : 'No', width: 14 },
    { header: 'Etapas Vencidas', value: c => {
      const etapas: string[] = Array.isArray((c as any).etapasVencidas) ? (c as any).etapasVencidas : [];
      return etapas.length > 0 ? etapas.join(' | ') : '';
    }, width: 50 },
    { header: 'Modelo', value: c => c._modelo || '', width: 24 },
    { header: 'Cantidad', value: c => c._cantidad != null && c._cantidad !== '' ? String(c._cantidad) : '', width: 10 },
    { header: 'IMEI(s)', value: c => c._imei || '', width: 40 },
    { header: 'Días Restantes', value: c => c.diasRestantes != null ? String(c.diasRestantes) : '', width: 14 },
    { header: 'Fecha Creación', value: c => c.fechaCreacionFormateada || c.createdAt || c.fecha_creacion || '', width: 22 },
    { header: 'Fecha Límite SLA', value: c => c.fechaFinSla || c.slaDeadline || '', width: 24 },
    { header: 'Descripción', value: c => c.description || c.descripcion || '', width: 60 },
  ];
  exportToExcel(filename, filas, columns);
};

// Memoizar filtrado de casos para evitar recálculos innecesarios
const filteredCasos = useMemo(() => {
    const currentUser = api.getUser();
    const isAgente = currentUser?.role === 'AGENTE';

    let casosParaFiltrar = casos;
    
    // Filtrar por país si el usuario tiene country configurado (AGENTE, SUPERVISOR, GERENTE, ADMIN)
    if (userCountry) {
      casosParaFiltrar = casos.filter(caso => {
        const casoPais = (caso as any).pais || (caso as any).country || '';
        const casoPaisNormalizado = normalizeCaseCountry(casoPais);
        return casoPaisNormalizado === userCountry;
      });
    }
    
    // No filtrar estados finales - ahora supervisor y agentes pueden ver casos cerrados

    // ENRIQUECER PRIMERO para que clientName esté disponible antes de filtrar/buscar
    const casosEnriquecidos = enrichCases(casosParaFiltrar, clientes, categorias);

    // Aplicar TODOS los filtros de forma combinada
    let result = casosEnriquecidos;

    // Búsqueda libre: match contra número de reclamo, código de cliente SAP,
    // nombre del cliente y asunto del caso.
    if (searchTerm.trim()) {
      const term = searchTerm.trim().toLowerCase();
      result = result.filter(c => {
        const reclamo = (c.case_id || c.ticketNumber || c.id || '').toLowerCase();
        const codCliente = (c.cliente_id || c.clientId || '').toLowerCase();
        const nomCliente = (c.clientName || c.cliente?.CardName || '').toLowerCase();
        const asunto = (c.subject || c.asunto || '').toLowerCase();
        return reclamo.includes(term) ||
               codCliente.includes(term) ||
               nomCliente.includes(term) ||
               asunto.includes(term);
      });
    }

    // Filtrar por estado
    if (statusFilter !== 'all') {
      result = result.filter(c => {
        const rawStatus = c.status || (c as any).estado;
        if (!rawStatus) return false;
        const rawLower = String(rawStatus).toLowerCase().trim();
        const filterLower = String(statusFilter).toLowerCase().trim();
        return rawLower === filterLower;
      });
    }

    // Filtrar por categoría
    if (categoriaFilter !== 'all') {
      result = result.filter(c => {
        const catId = c.categoria?.idCategoria || c.categoria?.id || (c as any).categoria_id || '';
        return String(catId) === String(categoriaFilter);
      });
    }

    // Filtrar por agente
    if (agenteFilter !== 'all') {
      result = result.filter(c => {
        const agenteId = (c as any).agentId || (c as any).agente_user_id || '';
        const agenteIdStr = String(agenteId).trim();
        const filterIdStr = String(agenteFilter).trim();
        if (!agenteIdStr || agenteIdStr === 'undefined' || agenteIdStr === 'null') return false;
        return agenteIdStr === filterIdStr ||
               agenteIdStr.toLowerCase() === filterIdStr.toLowerCase();
      });
    }

    // Filtro por SLA
    if (slaFilter !== 'all') {
      result = result.filter(c => {
        const slaExpired = (c as any).slaExpired === true;
        const etapasVencidas: string[] = Array.isArray((c as any).etapasVencidas) ? (c as any).etapasVencidas : [];
        const diasRestantes = (c as any).diasRestantes ?? 0;
        const catId = (c as any).categoria_id || (c as any).categoria?.id || (c as any).categoria?.idCategoria;
        const tieneCategoriaReal = catId && String(catId) !== '1';
        if (!tieneCategoriaReal) return false;
        if (slaFilter === 'vencido-global') return slaExpired;
        if (slaFilter === 'vencido-etapa') return etapasVencidas.length > 0;
        if (slaFilter === 'en-riesgo') return !slaExpired && diasRestantes != null && diasRestantes <= 1;
        if (slaFilter === 'dentro-sla') return !slaExpired && diasRestantes != null && diasRestantes > 0;
        return true;
      });
    }

    // Filtro de reapertura: Todos muestra la bandeja completa; Reaperturados
    // deja solo los casos que ya fueron reabiertos al menos una vez.
    if (reaperturaFilter === 'reaperturados') {
      result = result.filter(c => esCasoReaperturado(c));
    }

    // Filtro por etapa clickeada en Pipeline: muestra TODOS los casos con
    // breach en esa etapa (abiertos Y cerrados).
    if (etapaFilter) {
      result = result.filter(c => {
        const etapas = (c as any).etapasVencidas;
        if (!Array.isArray(etapas) || etapas.length === 0) return false;
        // Match exacto O normalizado (sin tildes, sin " - pendiente...")
        const norm = (s: string) => String(s || '')
          .toLowerCase()
          .replace(/[áéíóú]/g, m => ({á:'a',é:'e',í:'i',ó:'o',ú:'u'}[m] || m))
          .replace(/\s*-\s*.*$/, '')
          .trim();
        return etapas.some((e: string) => norm(e) === norm(etapaFilter));
      });
    }

    return result;
  }, [casos, clientes, categorias, searchTerm, statusFilter, categoriaFilter, agenteFilter, slaFilter, etapaFilter, reaperturaFilter, userCountry, isEstadoFinal]);

  // Recargar casos cuando cambia showCerrados (menu 'Casos Cerrados').
  // Tambien recargar cuando cambia el filter URL (?filter=cerrados) para
  // soportar deep-link desde el menu de navegacion.
  // FIX 2026-09-22: tambien recargar cuando cambia el filtro de adjuntos.
  useEffect(() => {
    loadCasosRef.current();
  }, [showCerrados, searchParams.get('filter'), adjuntosFilter]);

  // Sincronizar URL con showCerrados para que el Layout muestre el titulo correcto
  // y el menu marque solo "Casos Cerrados" como activo (no ambos a la vez).
  // NO sobrescribir si el filter es 'vencidos' (que tambien requiere showCerrados=true).
  useEffect(() => {
    const currentFilter = new URLSearchParams(location.search).get('filter');
    if (currentFilter === 'vencidos' || currentFilter === 'etapas-vencidas') {
      // Filtros de la card del panel: respetamos su URL sin pisar.
      return;
    }
    if (showCerrados && location.search !== '?filter=cerrados') {
      navigate('/app/casos?filter=cerrados', { replace: true });
    } else if (!showCerrados && location.search === '?filter=cerrados') {
      navigate('/app/casos', { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showCerrados]);

  useEffect(() => {
    setCurrentPage(1);
  }, [reaperturaFilter, searchTerm, statusFilter, categoriaFilter, agenteFilter, slaFilter, etapaFilter, adjuntosFilter, showCerrados]);

  // Paginación
  const totalPages = Math.ceil(filteredCasos.length / PAGE_SIZE);
  const paginatedCasos = filteredCasos.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  

  // Estilos dinámicos basados en el tema
  const styles = {
    container: {
      backgroundColor: theme === 'dark' ? '#0f172a' : '#ffffff',
      minHeight: '100vh'
    },
    card: {
      backgroundColor: theme === 'dark' ? '#020617' : '#ffffff',
      borderColor: theme === 'dark' ? 'rgba(148, 163, 184, 0.2)' : 'rgba(148, 163, 184, 0.2)',
      color: theme === 'dark' ? '#f1f5f9' : '#0f172a'
    },
    text: {
      primary: theme === 'dark' ? '#f1f5f9' : '#0f172a',
      secondary: theme === 'dark' ? '#cbd5e1' : '#475569',
      tertiary: theme === 'dark' ? '#94a3b8' : '#64748b'
    },
    input: {
      backgroundColor: theme === 'dark' ? '#020617' : '#f8fafc',
      borderColor: theme === 'dark' ? 'rgba(148, 163, 184, 0.3)' : 'rgba(148, 163, 184, 0.2)',
      color: theme === 'dark' ? '#f1f5f9' : '#0f172a'
    }
  };

  return (
    <div className="space-y-6 overflow-x-hidden" style={styles.container}>
      <div
        className="flex flex-col gap-3 p-4 rounded-xl border flex-shrink-0"
        style={{
          ...styles.card,
          animation: 'fadeInSlide 0.3s ease-out'
        }}
      >
        <div className="relative w-full">
          <Search className="absolute left-5 top-1/2 -translate-y-1/2 w-5 h-5 pointer-events-none" style={{color: styles.text.tertiary}} />
          <input
            type="text"
            placeholder="Buscar por reclamo (GT-000601), código cliente (CL000986), nombre o asunto..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-14 pr-5 py-3 border rounded-2xl focus:outline-none focus:ring-4 transition-all text-xs font-medium shadow-sm hover:shadow-md"
            style={{
              ...styles.input,
              '--tw-ring-color': 'var(--color-accent-blue)',
              '--tw-ring-opacity': '0.2'
            } as React.CSSProperties & { '--tw-ring-color': string, '--tw-ring-opacity': string }}
            onFocus={(e) => {
              e.target.style.borderColor = 'var(--color-accent-blue)';
              e.target.style.boxShadow = '0 0 0 4px rgba(16, 122, 180, 0.15)';
              e.target.style.backgroundColor = theme === 'dark' ? '#020617' : '#ffffff';
            }}
            onBlur={(e) => {
              e.target.style.borderColor = styles.input.borderColor;
              e.target.style.boxShadow = '';
              e.target.style.backgroundColor = styles.input.backgroundColor;
            }}
          />
        </div>

        <div className="flex gap-3 w-full flex-wrap items-center justify-between">
          <div className="flex gap-3 flex-wrap items-center">
            <div className="relative group" style={{ animation: 'fadeInSlide 0.3s ease-out 0.1s both' }}>
            <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none transition-colors z-10" style={{color: statusFilter === 'all' ? '#64748b' : '#107ab4'}} />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="pl-10 pr-10 py-2.5 border rounded-xl focus:outline-none transition-all text-xs font-semibold appearance-none cursor-pointer"
              style={{
                backgroundColor: statusFilter === 'all' 
                  ? (theme === 'dark' ? '#020617' : '#ffffff')
                  : '#e0f2fe',
                borderColor: statusFilter === 'all' 
                  ? (theme === 'dark' ? 'rgba(148, 163, 184, 0.3)' : '#cbd5e1')
                  : '#107ab4',
                color: statusFilter === 'all' 
                  ? styles.text.secondary
                  : '#0c4a6e',
                minWidth: '140px',
                boxShadow: statusFilter === 'all' ? '0 1px 2px rgba(0, 0, 0, 0.05)' : '0 2px 4px rgba(16, 122, 180, 0.15)',
                transform: 'scale(1)',
                transition: 'all 0.2s ease-in-out'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = 'scale(1.02)';
                if (statusFilter === 'all') {
                  e.currentTarget.style.backgroundColor = theme === 'dark' ? '#0f172a' : '#f8fafc';
                  e.currentTarget.style.borderColor = theme === 'dark' ? 'rgba(148, 163, 184, 0.4)' : '#94a3b8';
                  e.currentTarget.style.boxShadow = '0 2px 4px rgba(0, 0, 0, 0.1)';
                } else {
                  e.currentTarget.style.backgroundColor = '#bae6fd';
                  e.currentTarget.style.borderColor = '#107ab4';
                  e.currentTarget.style.boxShadow = '0 4px 6px rgba(16, 122, 180, 0.2)';
                }
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = 'scale(1)';
                if (statusFilter === 'all') {
                  e.currentTarget.style.backgroundColor = theme === 'dark' ? '#020617' : '#ffffff';
                  e.currentTarget.style.borderColor = theme === 'dark' ? 'rgba(148, 163, 184, 0.3)' : '#cbd5e1';
                  e.currentTarget.style.boxShadow = '0 1px 2px rgba(0, 0, 0, 0.05)';
                } else {
                  e.currentTarget.style.backgroundColor = '#e0f2fe';
                  e.currentTarget.style.borderColor = '#107ab4';
                  e.currentTarget.style.boxShadow = '0 2px 4px rgba(16, 122, 180, 0.15)';
                }
              }}
              onFocus={(e) => {
                e.target.style.borderColor = '#107ab4';
                e.target.style.boxShadow = '0 0 0 3px rgba(16, 122, 180, 0.15), 0 2px 4px rgba(16, 122, 180, 0.2)';
                e.target.style.backgroundColor = statusFilter === 'all' 
                  ? (theme === 'dark' ? '#0f172a' : '#f8fafc')
                  : '#bae6fd';
              }}
              onBlur={(e) => {
                e.target.style.borderColor = statusFilter === 'all' 
                  ? (theme === 'dark' ? 'rgba(148, 163, 184, 0.3)' : '#cbd5e1')
                  : '#107ab4';
                e.target.style.boxShadow = statusFilter === 'all' ? '0 1px 2px rgba(0, 0, 0, 0.05)' : '0 2px 4px rgba(16, 122, 180, 0.15)';
                e.target.style.backgroundColor = statusFilter === 'all' 
                  ? (theme === 'dark' ? '#020617' : '#ffffff')
                  : '#e0f2fe';
              }}
            >
              <option value="all">Todos los Estados</option>
              {(estados.length > 0 ? estados : Object.values(CaseStatus)).map(s => (
                <option key={estados.length > 0 ? s.id : s} value={estados.length > 0 ? s.name : s}>
                  {estados.length > 0 ? s.name : s}
                </option>
              ))}
            </select>
            <ChevronRight className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none transition-all duration-200" style={{
              color: statusFilter === 'all' ? styles.text.tertiary : '#107ab4',
              transform: 'rotate(90deg)'
            }} />
          </div>
          
          <div className="relative group" style={{ animation: 'fadeInSlide 0.3s ease-out 0.15s both' }}>
            <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none transition-colors z-10" style={{color: categoriaFilter === 'all' ? '#64748b' : '#107ab4'}} />
            <select
              value={categoriaFilter}
              onChange={(e) => setCategoriaFilter(e.target.value)}
              className="pl-10 pr-10 py-2.5 border rounded-xl focus:outline-none transition-all text-xs font-semibold appearance-none cursor-pointer"
              style={{
                backgroundColor: categoriaFilter === 'all' 
                  ? (theme === 'dark' ? '#020617' : '#ffffff')
                  : '#e0f2fe',
                borderColor: categoriaFilter === 'all' 
                  ? (theme === 'dark' ? 'rgba(148, 163, 184, 0.3)' : '#cbd5e1')
                  : '#107ab4',
                color: categoriaFilter === 'all' 
                  ? styles.text.secondary
                  : '#0c4a6e',
                minWidth: '140px',
                boxShadow: categoriaFilter === 'all' ? '0 1px 2px rgba(0, 0, 0, 0.05)' : '0 2px 4px rgba(16, 122, 180, 0.15)',
                transform: 'scale(1)',
                transition: 'all 0.2s ease-in-out'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = 'scale(1.02)';
                if (categoriaFilter === 'all') {
                  e.currentTarget.style.backgroundColor = theme === 'dark' ? '#0f172a' : '#f8fafc';
                  e.currentTarget.style.borderColor = theme === 'dark' ? 'rgba(148, 163, 184, 0.4)' : '#94a3b8';
                  e.currentTarget.style.boxShadow = '0 2px 4px rgba(0, 0, 0, 0.1)';
                } else {
                  e.currentTarget.style.backgroundColor = '#bae6fd';
                  e.currentTarget.style.borderColor = '#107ab4';
                  e.currentTarget.style.boxShadow = '0 4px 6px rgba(16, 122, 180, 0.2)';
                }
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = 'scale(1)';
                if (categoriaFilter === 'all') {
                  e.currentTarget.style.backgroundColor = theme === 'dark' ? '#020617' : '#ffffff';
                  e.currentTarget.style.borderColor = theme === 'dark' ? 'rgba(148, 163, 184, 0.3)' : '#cbd5e1';
                  e.currentTarget.style.boxShadow = '0 1px 2px rgba(0, 0, 0, 0.05)';
                } else {
                  e.currentTarget.style.backgroundColor = '#e0f2fe';
                  e.currentTarget.style.borderColor = '#107ab4';
                  e.currentTarget.style.boxShadow = '0 2px 4px rgba(16, 122, 180, 0.15)';
                }
              }}
              onFocus={(e) => {
                e.target.style.borderColor = '#107ab4';
                e.target.style.boxShadow = '0 0 0 3px rgba(16, 122, 180, 0.15), 0 2px 4px rgba(16, 122, 180, 0.2)';
                e.target.style.backgroundColor = categoriaFilter === 'all' 
                  ? (theme === 'dark' ? '#0f172a' : '#f8fafc')
                  : '#bae6fd';
              }}
              onBlur={(e) => {
                e.target.style.borderColor = categoriaFilter === 'all' 
                  ? (theme === 'dark' ? 'rgba(148, 163, 184, 0.3)' : '#cbd5e1')
                  : '#107ab4';
                e.target.style.boxShadow = categoriaFilter === 'all' ? '0 1px 2px rgba(0, 0, 0, 0.05)' : '0 2px 4px rgba(16, 122, 180, 0.15)';
                e.target.style.backgroundColor = categoriaFilter === 'all' 
                  ? (theme === 'dark' ? '#020617' : '#ffffff')
                  : '#e0f2fe';
              }}
            >
              <option value="all">Todas las Categorías</option>
              {categorias.map(cat => (
                <option key={cat.idCategoria} value={cat.idCategoria}>
                  {cat.nombre}
                </option>
              ))}
            </select>
            <ChevronRight className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none transition-all duration-200" style={{color: categoriaFilter === 'all' ? styles.text.tertiary : '#107ab4', transform: 'rotate(90deg)'}} />
          </div>

          {!isAgente && (
          <div className="relative group" style={{ animation: 'fadeInSlide 0.3s ease-out 0.1s both' }}>
            <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none transition-colors z-10" style={{color: agenteFilter === 'all' ? '#64748b' : '#107ab4'}} />
            <select
              value={agenteFilter}
              onChange={(e) => setAgenteFilter(e.target.value)}
              className="pl-10 pr-10 py-2.5 border rounded-xl focus:outline-none transition-all text-xs font-semibold appearance-none cursor-pointer"
              style={{
                backgroundColor: agenteFilter === 'all'
                  ? (theme === 'dark' ? '#020617' : '#ffffff')
                  : '#e0f2fe',
                borderColor: agenteFilter === 'all'
                  ? (theme === 'dark' ? 'rgba(148, 163, 184, 0.3)' : '#cbd5e1')
                  : '#107ab4',
                color: agenteFilter === 'all'
                  ? styles.text.secondary
                  : '#0c4a6e',
                minWidth: '150px',
                boxShadow: agenteFilter === 'all' ? '0 1px 2px rgba(0, 0, 0, 0.05)' : '0 2px 4px rgba(16, 122, 180, 0.15)',
                transform: 'scale(1)',
                transition: 'all 0.2s ease-in-out'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = 'scale(1.02)';
                if (agenteFilter === 'all') {
                  e.currentTarget.style.backgroundColor = theme === 'dark' ? '#0f172a' : '#f8fafc';
                  e.currentTarget.style.borderColor = theme === 'dark' ? 'rgba(148, 163, 184, 0.4)' : '#94a8b8';
                } else {
                  e.currentTarget.style.backgroundColor = '#bae6fd';
                  e.currentTarget.style.borderColor = '#107ab4';
                }
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = 'scale(1)';
                if (agenteFilter === 'all') {
                  e.currentTarget.style.backgroundColor = theme === 'dark' ? '#020617' : '#ffffff';
                  e.currentTarget.style.borderColor = theme === 'dark' ? 'rgba(148, 163, 184, 0.3)' : '#cbd5e1';
                } else {
                  e.currentTarget.style.backgroundColor = '#e0f2fe';
                  e.currentTarget.style.borderColor = '#107ab4';
                }
              }}
              onFocus={(e) => {
                e.target.style.borderColor = '#107ab4';
                e.target.style.boxShadow = '0 0 0 3px rgba(16, 122, 180, 0.15), 0 2px 4px rgba(16, 122, 180, 0.2)';
                e.target.style.backgroundColor = agenteFilter === 'all'
                  ? (theme === 'dark' ? '#0f172a' : '#f8fafc')
                  : '#bae6fd';
              }}
              onBlur={(e) => {
                e.target.style.borderColor = agenteFilter === 'all'
                  ? (theme === 'dark' ? 'rgba(148, 163, 184, 0.3)' : '#cbd5e1')
                  : '#107ab4';
                e.target.style.boxShadow = agenteFilter === 'all' ? '0 1px 2px rgba(0, 0, 0, 0.05)' : '0 2px 4px rgba(16, 122, 180, 0.15)';
                e.target.style.backgroundColor = agenteFilter === 'all'
                  ? (theme === 'dark' ? '#020617' : '#ffffff')
                  : '#e0f2fe';
              }}
            >
              <option value="all">Todos los Agentes</option>
              {agentes.map(ag => (
                <option key={ag.id_agente || ag.idAgente} value={ag.id_agente || ag.idAgente}>
                  {ag.nombre || ag.email || ag.id_agente || ag.idAgente}
                </option>
              ))}
            </select>
            <ChevronRight className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none transition-all duration-200" style={{color: agenteFilter === 'all' ? styles.text.tertiary : '#107ab4', transform: 'rotate(90deg)'}} />
          </div>
          )}

          <div className="relative group" style={{ animation: 'fadeInSlide 0.3s ease-out 0.1s both' }}>
            <Clock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none transition-colors z-10" style={{color: slaFilter === 'all' ? '#64748b' : '#107ab4'}} />
            <select
              value={slaFilter}
              onChange={(e) => { setSlaFilter(e.target.value); setEtapaFilter(''); }}
              className="pl-10 pr-10 py-2.5 border rounded-xl focus:outline-none transition-all text-xs font-semibold appearance-none cursor-pointer"
              style={{
                backgroundColor: slaFilter === 'all'
                  ? (theme === 'dark' ? '#020617' : '#ffffff')
                  : '#e0f2fe',
                borderColor: slaFilter === 'all'
                  ? (theme === 'dark' ? 'rgba(148, 163, 184, 0.3)' : '#cbd5e1')
                  : '#107ab4',
                color: slaFilter === 'all'
                  ? styles.text.secondary
                  : '#0c4a6e',
                minWidth: '150px'
              }}
            >
              <option value="all">SLA: Todos</option>
              <option value="vencido-global">SLA: Vencido Global</option>
              <option value="vencido-etapa">SLA: Vencido Por Etapa</option>
              <option value="en-riesgo">SLA: En riesgo</option>
              <option value="dentro-sla">SLA: En tiempo</option>
            </select>
            <ChevronRight className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none transition-all duration-200" style={{color: slaFilter === 'all' ? styles.text.tertiary : '#107ab4', transform: 'rotate(90deg)'}} />
          </div>

          <div className="relative group" style={{ animation: 'fadeInSlide 0.3s ease-out 0.1s both' }}>
            <Paperclip className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none transition-colors z-10" style={{color: adjuntosFilter === 'all' ? '#64748b' : '#107ab4'}} />
            <select
              value={adjuntosFilter}
              onChange={(e) => setAdjuntosFilter(e.target.value)}
              className="pl-10 pr-10 py-2.5 border rounded-xl focus:outline-none transition-all text-xs font-semibold appearance-none cursor-pointer"
              style={{
                backgroundColor: adjuntosFilter === 'all'
                  ? (theme === 'dark' ? '#020617' : '#ffffff')
                  : '#e0f2fe',
                borderColor: adjuntosFilter === 'all'
                  ? (theme === 'dark' ? 'rgba(148, 163, 184, 0.3)' : '#cbd5e1')
                  : '#107ab4',
                color: adjuntosFilter === 'all'
                  ? styles.text.secondary
                  : '#0c4a6e',
                minWidth: '170px',
                boxShadow: adjuntosFilter === 'all' ? '0 1px 2px rgba(0, 0, 0, 0.05)' : '0 2px 4px rgba(16, 122, 180, 0.15)',
                transform: 'scale(1)',
                transition: 'all 0.2s ease-in-out'
              }}
              title="Filtrar casos por archivos adjuntos"
            >
              <option value="all">Todos los adjuntos</option>
              <option value="with">Con adjuntos</option>
              <option value="without">Sin adjuntos</option>
            </select>
            <ChevronRight className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none transition-all duration-200" style={{color: adjuntosFilter === 'all' ? styles.text.tertiary : '#107ab4', transform: 'rotate(90deg)'}} />
          </div>

          <div className="relative group" style={{ animation: 'fadeInSlide 0.3s ease-out 0.1s both' }}>
            <RotateCcw className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none transition-colors z-10" style={{color: reaperturaFilter === 'all' ? '#64748b' : '#107ab4'}} />
            <select
              value={reaperturaFilter}
              onChange={(e) => setReaperturaFilter(e.target.value)}
              className="pl-10 pr-10 py-2.5 border rounded-xl focus:outline-none transition-all text-xs font-semibold appearance-none cursor-pointer"
              style={{
                backgroundColor: reaperturaFilter === 'all'
                  ? (theme === 'dark' ? '#020617' : '#ffffff')
                  : '#e0f2fe',
                borderColor: reaperturaFilter === 'all'
                  ? (theme === 'dark' ? 'rgba(148, 163, 184, 0.3)' : '#cbd5e1')
                  : '#107ab4',
                color: reaperturaFilter === 'all'
                  ? styles.text.secondary
                  : '#0c4a6e',
                minWidth: '170px',
                boxShadow: reaperturaFilter === 'all' ? '0 1px 2px rgba(0, 0, 0, 0.05)' : '0 2px 4px rgba(16, 122, 180, 0.15)'
              }}
              title="Filtrar casos reaperturados"
            >
              <option value="all">Todos</option>
              <option value="reaperturados">Reaperturados</option>
            </select>
            <ChevronRight className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none transition-all duration-200" style={{color: reaperturaFilter === 'all' ? styles.text.tertiary : '#107ab4', transform: 'rotate(90deg)'}} />
          </div>
          </div>

          {/* Botones de acción (alineados derecha) */}
          <div className="flex items-center gap-3 ml-auto">
            {/* Botón de descarga Excel */}
            <button
              onClick={handleExportExcel}
              disabled={filteredCasos.length === 0}
              className="text-white px-3 py-2.5 rounded-2xl text-xs font-bold flex items-center gap-2 transition-all shadow-lg"
              style={{
                backgroundColor: filteredCasos.length === 0 ? 'rgba(16, 122, 180, 0.4)' : '#107ab4',
                cursor: filteredCasos.length === 0 ? 'not-allowed' : 'pointer',
                opacity: filteredCasos.length === 0 ? 0.6 : 1
              }}
              title={filteredCasos.length === 0 ? 'No hay casos para exportar' : `Descargar ${filteredCasos.length} casos en Excel/CSV`}
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Excel</span>
              {filteredCasos.length > 0 && (
                <span className="px-1.5 py-0.5 rounded text-[10px]" style={{backgroundColor: 'rgba(255,255,255,0.2)'}}>
                  {filteredCasos.length}
                </span>
              )}
            </button>

            {/* Controles de vista */}
            <div className="flex items-center gap-1 p-1 rounded-lg border" style={{borderColor: 'rgba(148, 163, 184, 0.2)'}}>
              <button
                onClick={() => setViewMode('table')}
                className={`p-2 rounded transition-all ${viewMode === 'table' ? 'bg-blue-500 text-white' : ''}`}
                style={viewMode !== 'table' ? {color: styles.text.secondary} : {}}
                title="Vista tabla"
              >
                <List className="w-4 h-4" />
              </button>
              <button
                onClick={() => setViewMode('cards')}
                className={`p-2 rounded transition-all ${viewMode === 'cards' ? 'bg-blue-500 text-white' : ''}`}
                style={viewMode !== 'cards' ? {color: styles.text.secondary} : {}}
                title="Vista tarjetas"
              >
                <Grid3x3 className="w-4 h-4" />
              </button>
            </div>
            
            {!isAdmin && !isGerente && (
            <button 
              onClick={() => navigate('/app/casos/nuevo')}
              className="text-white px-4 py-2.5 rounded-2xl text-xs font-bold flex items-center gap-2 transition-all shadow-lg"
              style={{
                background: 'linear-gradient(135deg, var(--color-brand-red), var(--color-accent-red))',
                transform: 'scale(1)',
                transition: 'all 0.2s ease-in-out',
                animation: 'fadeInSlide 0.3s ease-out 0.2s both'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = 'scale(1.05) translateY(-2px)';
                e.currentTarget.style.boxShadow = '0 8px 16px rgba(200, 21, 27, 0.3)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = 'scale(1) translateY(0)';
                e.currentTarget.style.boxShadow = '0 4px 12px rgba(200, 21, 27, 0.2)';
              }}
            >
              <Plus className="w-5 h-5" /> Nuevo Caso
            </button>)}
          </div>
        </div>
      </div>

      {loading ? (
        <LoadingScreen message="Cargando Bandeja de Casos..." />
      ) : error ? (
        <div className="rounded-xl border p-12 text-center" style={{
          ...styles.card,
          borderColor: 'rgba(200, 21, 27, 0.3)'
        }}>
          <div className="w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-4" style={{backgroundColor: 'rgba(200, 21, 27, 0.2)'}}>
            <X className="w-10 h-10" style={{color: '#f87171'}} />
          </div>
          <h3 className="text-base font-bold mb-2" style={{color: styles.text.primary}}>Error al cargar casos</h3>
          <p className="text-sm mb-4" style={{color: '#ef4444'}}>{error}</p>
          <button
            onClick={loadCasos}
            className="px-6 py-2 rounded-lg font-semibold transition-colors"
            style={{background: 'linear-gradient(135deg, var(--color-brand-red), var(--color-accent-red))', color: '#ffffff'}}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'linear-gradient(135deg, var(--color-accent-red), var(--color-brand-red))';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'linear-gradient(135deg, var(--color-brand-red), var(--color-accent-red))';
            }}
          >
            Reintentar
          </button>
        </div>
      ) : filteredCasos.length === 0 ? (
        <div className="rounded-xl border p-12 text-center" style={{...styles.card}}>
          <div className="w-24 h-24 rounded-3xl flex items-center justify-center mx-auto mb-6 shadow-lg" style={{
            backgroundColor: theme === 'dark' ? '#0f172a' : '#f8fafc'
          }}>
            <Search className="w-12 h-12" style={{color: styles.text.tertiary}} />
          </div>
          <h3 className="text-base font-bold mb-2" style={{color: styles.text.primary}}>No se encontraron casos</h3>
          <p className="text-sm font-medium" style={{color: styles.text.secondary}}>
            {casos.length === 0 
              ? 'No hay casos registrados en el sistema'
              : 'Intenta ajustar los filtros de búsqueda'}
          </p>
        </div>
      ) : viewMode === 'table' ? (
        <div 
          className="rounded-xl border overflow-hidden" 
          style={{
            ...styles.card,
            animation: 'fadeInSlide 0.3s ease-out 0.1s both'
          }}
        >
          <div className="overflow-x-hidden">
            <table className="w-full" style={{borderCollapse: 'separate', borderSpacing: 0}}>
              <thead>
                <tr style={{
                  backgroundColor: theme === 'dark' ? '#0f172a' : '#f8fafc',
                  animation: 'fadeInSlide 0.3s ease-out'
                }}>
                  <th className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wider" style={{color: styles.text.secondary, borderBottom: '1px solid rgba(148, 163, 184, 0.2)'}}>ID Caso</th>
                  <th className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wider" style={{color: styles.text.secondary, borderBottom: '1px solid rgba(148, 163, 184, 0.2)'}}>Cliente</th>
                  <th className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wider" style={{color: styles.text.secondary, borderBottom: '1px solid rgba(148, 163, 184, 0.2)'}}>Empresa</th>
                  <th className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wider" style={{color: styles.text.secondary, borderBottom: '1px solid rgba(148, 163, 184, 0.2)'}}>Categoría</th>
                  <th className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wider" style={{color: styles.text.secondary, borderBottom: '1px solid rgba(148, 163, 184, 0.2)'}}>Estado</th>
                   <th className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wider" style={{color: styles.text.secondary, borderBottom: '1px solid rgba(148, 163, 184, 0.2)'}}>SLA Vencido</th>
                   <th className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wider" style={{color: styles.text.secondary, borderBottom: '1px solid rgba(148, 163, 184, 0.2)'}}>Email del solicitante</th>
                   <th className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wider" style={{color: styles.text.secondary, borderBottom: '1px solid rgba(148, 163, 184, 0.2)'}}>Fecha</th>
                  <th className="px-4 py-3 text-center text-xs font-bold uppercase tracking-wider" style={{color: styles.text.secondary, borderBottom: '1px solid rgba(148, 163, 184, 0.2)'}}>Archivos</th>
                  <th className="px-4 py-3 text-right text-xs font-bold uppercase tracking-wider" style={{color: styles.text.secondary, borderBottom: '1px solid rgba(148, 163, 184, 0.2)'}}>Acción</th>
                </tr>
              </thead>
              <tbody>
                {paginatedCasos.map((caso, idx) => (
                  <tr 
                    key={caso.id} 
                    className="hover:opacity-90 transition-opacity cursor-pointer"
                    style={{
                      backgroundColor: idx % 2 === 0 
                        ? (theme === 'dark' ? '#020617' : '#ffffff')
                        : (theme === 'dark' ? '#0f172a' : '#f8fafc'),
                      borderBottom: idx < paginatedCasos.length - 1 ? '1px solid rgba(148, 163, 184, 0.1)' : 'none',
                      animation: `fadeInSlide 0.3s ease-out ${idx * 0.03}s both`,
                      transform: 'translateY(0)'
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.transform = 'translateX(2px)';
                      e.currentTarget.style.transition = 'transform 0.2s ease-in-out';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.transform = 'translateY(0)';
                    }} 
                    onClick={() => navigate(`/app/casos/${caso.id}`)}
                  >
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-1 items-start">
                        <span className="text-xs font-bold transition-colors whitespace-nowrap" style={{color: styles.text.primary}}>{caso.ticketNumber || (caso as any).idCaso}</span>
                        {renderEtiquetaReaperturado(caso)}
                      </div>
                    </td>
                     <td className="px-4 py-3" style={{maxWidth: '320px'}}>
                       <div className="flex flex-col gap-1">
                         <span
                           className="text-sm font-bold leading-tight"
                           style={{
                             color: styles.text.primary,
                             wordBreak: 'break-word',
                             whiteSpace: 'normal',
                             width: '100%'
                           }}
                         >
                           {caso.clientName || caso.cliente?.CardName || 'Por definir'}
                         </span>
                         <span
                           className="inline-flex self-start px-1.5 py-0.5 text-[9px] font-medium rounded border whitespace-nowrap"
                           style={{
                             backgroundColor: theme === 'dark' ? 'rgba(59, 130, 246, 0.12)' : '#dbeafe',
                             color: theme === 'dark' ? '#60a5fa' : '#1d4ed8',
                             borderColor: theme === 'dark' ? 'rgba(59, 130, 246, 0.3)' : '#93c5fd',
                             opacity: 0.85
                           }}
                         >
                           {caso.clientId || caso.cliente?.CardCode || 'N/A'}
                         </span>
                       </div>
                     </td>
                    <td className="px-4 py-3">
                      {(() => {
                        const pais = (caso as any).pais || caso.cliente?.pais || '';
                        const paisNormalizado = pais ? String(pais).trim().toUpperCase() : '';
                        let paisCode = '';
                        
                        if (paisNormalizado === 'SV' || paisNormalizado === 'EL_SALVADOR' || paisNormalizado === 'EL SALVADOR' || paisNormalizado.includes('SALVADOR')) {
                          paisCode = 'SV';
                        } else if (paisNormalizado === 'GT' || paisNormalizado === 'GUATEMALA' || paisNormalizado.includes('GUATEMALA')) {
                          paisCode = 'GT';
                        } else if (pais) {
                          paisCode = paisNormalizado.substring(0, 2);
                        }
                        
                        if (!paisCode) {
                          return (
                            <span className="text-xs" style={{color: styles.text.tertiary}}>
                              N/A
                            </span>
                          );
                        }
                        const empresaStyle = getEmpresaBadgeStyle(paisCode);
                        return (
                          <span 
                            className="inline-flex items-center justify-center px-2 py-1 text-[10px] font-semibold rounded-lg border transition-all"
                            style={{
                              backgroundColor: empresaStyle.bg,
                              color: empresaStyle.text,
                              borderColor: empresaStyle.border,
                              transform: 'scale(1)',
                              transition: 'all 0.2s ease-in-out',
                              minWidth: '32px'
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.transform = 'scale(1.05)';
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.transform = 'scale(1)';
                            }}
                            title={paisNormalizado === 'SV' ? 'El Salvador' : paisNormalizado === 'GT' ? 'Guatemala' : pais}
                          >
                            {paisCode}
                          </span>
                        );
                      })()}
                    </td>
                    <td className="px-4 py-3">
                      {(() => {
                        const catStyle = getCategoriaBadgeStyle();
                        return (
                          <span 
                            className="inline-flex px-2 py-1 text-[10px] font-semibold rounded-lg border transition-all"
                            style={{
                              backgroundColor: catStyle.bg,
                              color: catStyle.text,
                              borderColor: catStyle.border,
                              transform: 'scale(1)',
                              transition: 'all 0.2s ease-in-out'
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.transform = 'scale(1.05)';
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.transform = 'scale(1)';
                            }}
                          >
                            {caso.category || caso.categoria?.nombre}
                          </span>
                        );
                      })()}
                    </td>
                    <td className="px-4 py-3">
                      {(() => {
                        const rawStatus = caso.status || (caso as any).estado;
                        const normalizedStatus = normalizeStatus(rawStatus);
                        const badgeStyle = getStatusBadgeStyle(normalizedStatus);
                        return (
                          <span 
                            className="inline-flex px-2 py-1 text-[10px] font-semibold rounded-lg border transition-all uppercase tracking-wide"
                            style={{
                              backgroundColor: badgeStyle.bg,
                              color: badgeStyle.text,
                              borderColor: badgeStyle.border,
                              transform: 'scale(1)',
                              transition: 'all 0.2s ease-in-out'
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.transform = 'scale(1.05)';
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.transform = 'scale(1)';
                            }}
                          >
                            {rawStatus}
                          </span>
                        );
                      })()}
                    </td>
                    <td className="px-4 py-3" style={{maxWidth: '180px'}}>
                      {(() => {
                        const slaExpired = (caso as any).slaExpired === true;
                        const etapas: string[] = Array.isArray((caso as any).etapasVencidas) ? (caso as any).etapasVencidas : [];
                        if (!slaExpired && etapas.length === 0) {
                          return (
                            <span className="text-xs font-medium" style={{color: styles.text.tertiary, opacity: 0.6}}>
                              —
                            </span>
                          );
                        }
                        return (
                          <div className="flex flex-col gap-1 items-start">
                            {slaExpired && (
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold rounded-md border"
                                style={{
                                  backgroundColor: theme === 'dark' ? 'rgba(239, 68, 68, 0.15)' : '#fee2e2',
                                  color: theme === 'dark' ? '#fca5a5' : '#b91c1c',
                                  borderColor: theme === 'dark' ? 'rgba(239, 68, 68, 0.3)' : '#fecaca'
                                }}
                              >
                                Global
                              </span>
                            )}
                            {etapas.map((etapa: string, i: number) => (
                              <span
                                key={i}
                                title={`Etapa con breach de SLA: ${etapa}`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded-md border"
                                style={{
                                  backgroundColor: theme === 'dark' ? 'rgba(251, 146, 60, 0.12)' : '#ffedd5',
                                  color: theme === 'dark' ? '#fdba74' : '#c2410c',
                                  borderColor: theme === 'dark' ? 'rgba(251, 146, 60, 0.3)' : '#fed7aa'
                                }}
                              >
                                Etapa: {etapa}
                              </span>
                            ))}
                          </div>
                        );
                      })()}
                    </td>
                     <td className="px-4 py-3" style={{color: styles.text.tertiary}}>
                       <span className="text-xs">
                         {caso.creador || '—'}
                       </span>
                     </td>
                      <td className="px-4 py-3" style={{color: styles.text.tertiary}}>
                        <span className="text-xs">
                          {caso.fechaCreacionFormateada || (caso.createdAt ? new Date(caso.createdAt).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—')}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        {(() => {
                          const hasDocs = (caso as any).documentos && (caso as any).documentos.length > 0;
                          return hasDocs ? (
                            <Paperclip
                              className="inline-block w-4 h-4"
                              style={{ color: '#107ab4' }}
                              title={`Tiene ${(caso as any).documentos.length} archivo(s) adjunto(s)`}
                            />
                          ) : (
                            <span className="text-xs" style={{color: styles.text.tertiary}}>—</span>
                          );
                        })()}
                      </td>
                     <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end">
                        <div 
                          className="p-2 rounded-lg transition-all"
                          style={{
                            backgroundColor: 'transparent',
                            transform: 'scale(1)',
                            transition: 'all 0.2s ease-in-out'
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.transform = 'scale(1.1)';
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.transform = 'scale(1)';
                          }}
                        >
                          <ChevronRight 
                            className="w-5 h-5 transition-all" 
                            style={{
                              color: styles.text.tertiary,
                              transform: 'translateX(0)',
                              transition: 'all 0.2s ease-in-out'
                            }} 
                            onMouseEnter={(e) => { 
                              e.currentTarget.style.color = styles.text.secondary; 
                              e.currentTarget.style.transform = 'translateX(4px)'; 
                            }} 
                            onMouseLeave={(e) => { 
                              e.currentTarget.style.color = styles.text.tertiary; 
                              e.currentTarget.style.transform = 'translateX(0)'; 
                            }} 
                          />
                        </div>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Vista de Tarjetas */
        <div 
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
          style={{
            animation: 'fadeInSlide 0.4s ease-out 0.1s both'
          }}
        >
          {paginatedCasos.map((caso, idx) => {
            const rawStatus = caso.status || (caso as any).estado;
            const normalizedStatus = normalizeStatus(rawStatus);
            const statusColor = (() => {
              if (normalizedStatus === CaseStatus.NUEVO) return '#2563eb';
              if (normalizedStatus === CaseStatus.EN_PROCESO) return '#d97706';
              if (normalizedStatus === CaseStatus.PENDIENTE_CLIENTE) return '#9333ea';
              if (normalizedStatus === CaseStatus.ESCALADO) return '#dc2626';
              if (normalizedStatus === CaseStatus.RESUELTO) return '#16a34a';
              if (normalizedStatus === CaseStatus.CERRADO) return '#64748b';
              return '#475569';
            })();
            
            // Calcular días abiertos
            const createdAt = caso.createdAt ? new Date(caso.createdAt) : null;
            const diasAbierto = createdAt 
              ? Math.floor((new Date().getTime() - createdAt.getTime()) / (1000 * 60 * 60 * 24))
              : 0;
            
            return (
              <div
                key={caso.id}
                className="rounded-xl border overflow-hidden cursor-pointer transition-all duration-200 hover:scale-[1.02]"
                style={{
                  ...styles.card,
                  borderLeftWidth: '4px',
                  borderLeftColor: statusColor,
                  animation: `fadeInSlide 0.3s ease-out ${0.15 + idx * 0.05}s both`
                }}
                onClick={() => navigate(`/app/casos/${caso.id}`)}
                onMouseEnter={(e) => {
                  e.currentTarget.style.boxShadow = '0 8px 24px rgba(0, 0, 0, 0.12)';
                  e.currentTarget.style.transform = 'translateY(-4px)';
                  e.currentTarget.style.borderColor = 'rgba(148, 163, 184, 0.4)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.boxShadow = '';
                  e.currentTarget.style.transform = 'translateY(0)';
                  e.currentTarget.style.borderColor = 'rgba(148, 163, 184, 0.2)';
                }}
              >
                {/* Header con ID y Estado */}
                <div className="p-4 border-b" style={{
                  backgroundColor: theme === 'dark' ? '#1e293b' : '#f8fafc',
                  borderColor: 'rgba(148, 163, 184, 0.2)'
                }}>
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex flex-col gap-1 items-start">
                      <span className="text-xs font-black" style={{color: styles.text.primary}}>
                        #{caso.ticketNumber || (caso as any).idCaso || caso.id}
                      </span>
                      {renderEtiquetaReaperturado(caso)}
                    </div>
                    <span 
                      className="text-[10px] font-semibold uppercase tracking-wide transition-all"
                      style={{
                        color: statusColor,
                        transform: 'scale(1)',
                        transition: 'all 0.2s ease-in-out'
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.transform = 'scale(1.05)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.transform = 'scale(1)';
                      }}
                    >
                      {rawStatus}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold line-clamp-2" style={{color: styles.text.primary}}>
                    {caso.subject || 'Sin asunto'}
                  </h3>
                </div>
                
                {/* Contenido */}
                <div className="p-4 space-y-3">
                  {/* Cliente */}
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold" style={{color: styles.text.secondary}}>Cliente:</span>
                    <span
                      className="text-xs font-bold flex-1 leading-tight"
                      style={{
                        color: styles.text.primary,
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                        wordBreak: 'break-word'
                      }}
                    >
                      {caso.clientName || caso.cliente?.CardName || 'Por definir'}
                    </span>
                  </div>
                  
                  {/* Categoría */}
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold" style={{color: styles.text.secondary}}>Categoría:</span>
                    <span 
                      className="text-[10px] font-semibold px-2 py-1 rounded-lg"
                      style={{
                        backgroundColor: theme === 'dark' ? '#0f172a' : '#f1f5f9',
                        color: styles.text.secondary,
                        borderColor: 'rgba(148, 163, 184, 0.2)'
                      }}
                    >
                      {caso.category || caso.categoria?.nombre || 'General'}
                    </span>
                  </div>

                  {/* Empresa */}
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold" style={{color: styles.text.secondary}}>Empresa:</span>
                    <span 
                      className="text-[10px] font-semibold px-2 py-1 rounded-lg"
                      style={{
                        backgroundColor: theme === 'dark' ? '#0f172a' : '#f1f5f9',
                        color: styles.text.secondary,
                        borderColor: 'rgba(148, 163, 184, 0.2)'
                      }}
                    >
                      {getCaseCountry(caso)}
                    </span>
                  </div>

                  {/* Email de notificaciones (solo si existe) */}
                  {(caso as any).emailNotificacion && (
                    <div className="flex items-center gap-2">
                      <Bell className="w-3.5 h-3.5 flex-shrink-0" style={{color: '#107ab4'}} />
                      <span 
                        className="text-[10px] font-semibold px-2 py-1 rounded-lg truncate max-w-[180px]"
                        title={(caso as any).emailNotificacion}
                        style={{
                          backgroundColor: 'rgba(16, 122, 180, 0.1)',
                          color: '#107ab4',
                          border: '1px solid rgba(16, 122, 180, 0.3)'
                        }}
                      >
                        Notifica a: {(caso as any).emailNotificacion}
                      </span>
                    </div>
                  )}
                  
                  {/* Agente y Tiempo */}
                  <div className="flex items-center justify-between pt-2 border-t" style={{borderColor: 'rgba(148, 163, 184, 0.15)'}}>
                    <div className="flex items-center gap-1.5">
                      {caso.agentName ? (
                        <>
                          <User className="w-3.5 h-3.5" style={{color: styles.text.tertiary}} />
                          <span className="text-xs truncate max-w-[100px]" style={{color: styles.text.primary}}>
                            {caso.agentName}
                          </span>
                        </>
                      ) : (
                        <span className="text-xs italic" style={{color: styles.text.tertiary}}>
                          Sin asignar
                        </span>
                      )}
                    </div>
                    {diasAbierto > 0 && (
                      <div className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" style={{color: styles.text.tertiary}} />
                        <span className="text-[10px] font-semibold" style={{color: styles.text.tertiary}}>
                          {diasAbierto}d
                        </span>
                      </div>
)}
            </div>
          </div>
                  
                {/* Footer con acción */}
                <div className="p-3 border-t flex items-center justify-end" style={{
                  backgroundColor: theme === 'dark' ? '#0f172a' : '#f8fafc',
                  borderColor: 'rgba(148, 163, 184, 0.2)'
                }}>
                  <div className="flex items-center gap-2">
                    <Eye className="w-4 h-4" style={{color: styles.text.tertiary}} />
                    <span className="text-[10px] font-semibold" style={{color: styles.text.secondary}}>
                      Ver detalle
                    </span>
                    <ChevronRight className="w-4 h-4" style={{color: styles.text.tertiary}} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Controles de paginación */}
      <div className="flex items-center justify-between px-2 py-3 rounded-xl border" style={{...styles.card}}>
        <p className="text-xs font-medium" style={{color: styles.text.tertiary}}>
          {totalPages > 1
            ? <>Mostrando {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, filteredCasos.length)} de {filteredCasos.length} casos</>
            : <>{filteredCasos.length} {filteredCasos.length === 1 ? 'caso' : 'casos'}</>
          }
        </p>
        {totalPages > 1 && (<div className="flex items-center gap-1">
            <button
              onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all disabled:opacity-40 disabled:cursor-not-allowed border"
              style={{
                borderColor: 'rgba(148,163,184,0.3)',
                color: styles.text.secondary,
                backgroundColor: 'transparent'
              }}
              onMouseEnter={(e) => { if (!e.currentTarget.disabled) e.currentTarget.style.backgroundColor = theme === 'dark' ? '#0f172a' : '#f8fafc'; }}
              onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; }}
            >
              ← Anterior
            </button>
            {Array.from({ length: Math.min(totalPages, 7) }, (_, i) => {
              const page = totalPages <= 7
                ? i + 1
                : currentPage <= 4
                  ? i + 1
                  : currentPage >= totalPages - 3
                    ? totalPages - 6 + i
                    : currentPage - 3 + i;
              return (
                <button
                  key={page}
                  onClick={() => setCurrentPage(page)}
                  className="w-8 h-8 rounded-lg text-xs font-bold transition-all"
                  style={{
                    backgroundColor: currentPage === page ? '#c8151b' : 'transparent',
                    color: currentPage === page ? '#ffffff' : styles.text.secondary,
                    border: currentPage === page ? 'none' : '1px solid rgba(148,163,184,0.2)'
                  }}
                >
                  {page}
                </button>
              );
            })}
            <button
              onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all disabled:opacity-40 disabled:cursor-not-allowed border"
              style={{
                borderColor: 'rgba(148,163,184,0.3)',
                color: styles.text.secondary,
                backgroundColor: 'transparent'
              }}
              onMouseEnter={(e) => { if (!e.currentTarget.disabled) e.currentTarget.style.backgroundColor = theme === 'dark' ? '#0f172a' : '#f8fafc'; }}
              onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; }}
            >
              Siguiente →
            </button>
            </div>
          )}
        </div>
    </div>
    );
};

export default BandejaCasos;
