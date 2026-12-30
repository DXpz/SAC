import React, { useEffect, useState, useMemo, useRef } from 'react';
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { api } from '../services/api';
import { API_CONFIG } from '../config';
import { sapService, ClienteListado } from '../services/sapService';
import { getUserCountry } from '../services/caseService';
import { Case, CaseStatus, Cliente, Categoria, Agente } from '../types';
import { Search, Plus, Filter, ChevronRight, X, Calendar, User, Clock, AlertTriangle, Timer, HelpCircle, CheckCircle2, List, Grid3x3, Download, FileSpreadsheet, RotateCcw } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import LoadingScreen from '../components/LoadingScreen';
import LoadingLogo from '../components/LoadingLogo';
import { getStoredFilters, getDateFiltros, getPaisFromFilters } from '../services/filterService';
import { exportToExcel, ExcelColumn } from '../utils/excelExport';

const AdminBandejaCasos: React.FC = () => {
  const [casos, setCasos] = useState<Case[]>([]);
  const [filtered, setFiltered] = useState<Case[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [estados, setEstados] = useState<Array<{ id: string; name: string; order?: number; isFinal?: boolean }>>([]);
  const [categoriaFilter, setCategoriaFilter] = useState<string>('all');
  const [clienteFilter, setClienteFilter] = useState<string>('all');
  const [agenteFilter, setAgenteFilter] = useState<string>('all');
  const [slaFilter, setSlaFilter] = useState<string>('all'); // all, vencido, en-riesgo, dentro-sla
  const [prioridadFilter, setPrioridadFilter] = useState<string>('all'); // all, Critica, Alta, Media
  const [fechaFilter, setFechaFilter] = useState<string>('all'); // all, hoy, semana, mes
  const [paisFilter, setPaisFilter] = useState<string>('all'); // all, Guatemala, ElSalvador - solo para ADMIN_GLOBAL
  const [showCerrados, setShowCerrados] = useState<boolean>(false); // menu 'Casos Cerrados'
  const [reaperturaFilter, setReaperturaFilter] = useState<string>('all'); // all | reaperturados
  const [clientes, setClientes] = useState<ClienteListado[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [agentes, setAgentes] = useState<Agente[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { theme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [userCountry, setUserCountry] = useState<'SV' | 'GT' | null>(null);
  const [isAdminGlobal, setIsAdminGlobal] = useState(false);

  // Cargar país del usuario
  useEffect(() => {
    const loadCountry = async () => {
      const country = await getUserCountry();
      setUserCountry(country);
      // Detectar si es ADMIN_GLOBAL
      const currentUser = api.getUser();
      setIsAdminGlobal(currentUser?.role === 'ADMIN_GLOBAL');
    };
    loadCountry();
  }, []);

  // Función para normalizar el estado del caso
  const normalizeStatus = (status: string | CaseStatus | undefined): CaseStatus => {
    if (!status) return CaseStatus.NUEVO;
    const statusStr = String(status).trim();
    const statusValues = Object.values(CaseStatus);
    const matchedStatus = statusValues.find(s => {
      const sNormalized = s.toLowerCase().replace(/\s+/g, '');
      const statusNormalized = statusStr.toLowerCase().replace(/\s+/g, '');
      return s === statusStr || s.toLowerCase() === statusStr.toLowerCase() || sNormalized === statusNormalized;
    });
    return (matchedStatus as CaseStatus) || CaseStatus.NUEVO;
  };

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

  const getPaisFilter = useMemo(() => {
    const stored = getStoredFilters();
    return stored.paisFilter || 'all';
  }, []);

// Cargar datos iniciales y cuando cambia la vista
  const [initialLoadComplete, setInitialLoadComplete] = useState(false);
  
  useEffect(() => {
    const initializeData = async () => {
      try {
        // ADMIN_GLOBAL no filtra por país (userCountry es null)
        const pais = userCountry || undefined; // undefined = no filtro (todos los países)
        console.log('[AdminBandejaCasos] init with pais:', pais || 'TODOS (ADMIN_GLOBAL)');
        const [clientesData, categoriasData, allAgentesData, casosData, estadosData] = await Promise.all([
          // Para SAP clientes, solo pasamos país si no es ADMIN_GLOBAL
          sapService.getClientesListado(pais as any),
          api.getCategorias(),
          api.getAgentes(pais as any),
          api.getCases(true, true, { ...getDateFiltros(getStoredFilters()), pais: getPaisFromFilters() }),
          fetch(`${API_CONFIG.WEBHOOK_ESTADOS_URL}`, {
            headers: { }
          }).then(r => r.json()).catch(() => [])
        ]);
setAgentes(allAgentesData);
        setCasos(casosData);
        setClientes(clientesData);
        setCategorias(categoriasData);
        setEstados(estadosData.map((e: any) => ({ id: String(e.id), name: e.nombre, order: e.orden, isFinal: e.estado_final })));
      } catch (err) {
        console.error('[AdminBandejaCasos] init error:', err);
      } finally {
        setLoading(false);
        setInitialLoadComplete(true);
      }
    };
    if (userCountry !== undefined) {
      initializeData();
    }
    // eslint-disable-next-line react-hooks-exhaustive-deps
  }, [location.pathname, userCountry]);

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

  // Recargar casos cuando cambia showCerrados (menu 'Casos Cerrados')
  useEffect(() => {
    loadCasosRef.current();
  }, [showCerrados]);

  // Sincronizar URL con showCerrados para que el Layout muestre el titulo correcto
  // y el menu marque solo "Casos Cerrados" como activo (no ambos a la vez).
  useEffect(() => {
    if (showCerrados && location.search !== '?filter=cerrados') {
      navigate('/app/admin/casos?filter=cerrados', { replace: true });
    } else if (!showCerrados && location.search === '?filter=cerrados') {
      navigate('/app/admin/casos', { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showCerrados]);

  // Leer ?filter= de la URL al montar y cuando cambia (deep-link desde cards o menu).
  // Importante: este efecto debe correr tambien cuando el usuario navega entre
  // Bandeja y Casos Cerrados, porque el componente NO se re-monta.
  useEffect(() => {
    const f = searchParams.get('filter');
    if (f === 'etapas-vencidas' || f === 'vencidos') {
      setSlaFilter('vencido');
    } else if (f === 'sin-asignar') {
      setAgenteFilter('sin-asignar');
    } else if (f === 'cerrados') {
      setShowCerrados(true);
      setSlaFilter('all');
    } else if (f && f.startsWith('estado:')) {
      const estadoNombre = f.substring('estado:'.length);
      setStatusFilter(estadoNombre);
    } else {
      setShowCerrados(false);
    }
    // No limpiamos el query string: el URL debe reflejar el filtro activo
    // para que el Layout muestre el titulo correcto y el menu marque solo
    // el item activo correspondiente.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search]);

  // Enriquecer casos con clientes y categorías - SOLO UNA VEZ
  useEffect(() => {
    if (!initialLoadComplete) return;
    if (casos.length === 0 || (clientes.length === 0 && categorias.length === 0)) {
      return;
    }

    console.log('[AdminBandejaCasos] enriching', casos.length, 'casos with', clientes.length, 'clientes');

    const casosEnriquecidos = casos.map(caso => {
      let casoActualizado = { ...caso };

      // Enriquecer con cliente
      const getClientId = (caso: any): string =>
        caso.clientId || caso.clienteId || caso.cliente_id || '';

      // Si el backend ya envio el cliente enriquecido, usarlo (es la fuente de verdad)
      if (caso.cliente && caso.cliente.CardCode === getClientId(caso)) {
        casoActualizado = {
          ...casoActualizado,
          clientName: caso.cliente.CardName || caso.clientName,
          cliente: caso.cliente
        };
      } else if (clientes.length > 0 && getClientId(caso)) {
        const clienteIdStr = String(getClientId(caso)).trim();
        // Pais del caso: SV -> ElSalvador, GT -> Guatemala
        const casoPais = caso.pais === 'SV' ? 'ElSalvador' : (caso.pais === 'GT' ? 'Guatemala' : caso.pais);
        // Buscar SOLO en clientes del mismo pais del caso (evita match cruzado SV/GT)
        const clienteCompleto = clientes.find(c => {
          if (!c?.CardCode) return false;
          const cardCodeStr = String(c.CardCode).trim();
          const matchByCode = cardCodeStr === clienteIdStr
            || cardCodeStr.toLowerCase() === clienteIdStr.toLowerCase()
            || cardCodeStr.replace(/\D/g, '') === clienteIdStr.replace(/\D/g, '');
          // Si hay lista mezclada, exigir match por pais
          if (casoPais) {
            return matchByCode && c.pais === casoPais;
          }
          return matchByCode;
        });

        if (clienteCompleto) {
          casoActualizado = {
            ...casoActualizado,
            clientName: clienteCompleto.CardName,
            clientId: clienteCompleto.CardCode || getClientId(caso),
            cliente: clienteCompleto,
            clientEmail: caso.clientEmail || clienteCompleto.Email,
            clientPhone: caso.clientPhone || clienteCompleto.Telefono,
          };
        }
      }

      // Enriquecer con categoría
      if (categorias.length > 0) {
        const categoriaId = caso.categoria?.idCategoria || (caso as any).categoria_id || (caso as any).categoriaId;
        if (categoriaId) {
          const categoriaCompleta = categorias.find(cat => 
            String(cat.idCategoria) === String(categoriaId)
          );
          if (categoriaCompleta) {
            casoActualizado = {
              ...casoActualizado,
              category: categoriaCompleta.nombre,
              categoria: categoriaCompleta,
            };
          }
        }
      }

      // Enriquecer con agente
      if (agentes.length > 0) {
        const agentObject = (caso as any).agent || caso.agenteAsignado || null;
        const agenteIdFromAgent = agentObject?.idAgente || agentObject?.id || agentObject?.id_agente || agentObject?.agente_id || agentObject?.user_id || '';
        const agenteIdFromObject = caso.agenteAsignado?.idAgente || caso.agenteAsignado?.id || (caso.agenteAsignado as any)?.id_agente || (caso.agenteAsignado as any)?.agente_id;
        const agenteIdFromCase = caso.agentId || (caso as any).agente_id || (caso as any).agente_user_id;
        const agenteId = agenteIdFromAgent || agenteIdFromObject || agenteIdFromCase;

        if (agenteId) {
          const extractIdNumber = (id: string): string => {
            const match = id.match(/(\d+)$/);
            return match ? match[1] : id;
          };
          
          const normalizeId = (id: string): string => {
            const numStr = extractIdNumber(id);
            if (/^\d+$/.test(numStr)) {
              return String(Number(numStr));
            }
            return numStr;
          };

          const agenteEncontrado = agentes.find(a => {
            const aId = String(a.id_agente || a.idAgente || '').trim();
            const searchId = String(agenteId).trim();
            if (aId === searchId) return true;
            if (aId.toLowerCase() === searchId.toLowerCase()) return true;
            const aIdNormalized = normalizeId(aId);
            const searchIdNormalized = normalizeId(searchId);
            if (aIdNormalized === searchIdNormalized) return true;
            const aIdNum = Number(aId.replace(/[^\d]/g, ''));
            const searchIdNum = Number(searchId.replace(/[^\d]/g, ''));
            if (!isNaN(aIdNum) && !isNaN(searchIdNum) && aIdNum > 0 && searchIdNum > 0 && aIdNum === searchIdNum) return true;
            return false;
          });

          if (agenteEncontrado && (!caso.agenteAsignado || !caso.agentName)) {
            casoActualizado = {
              ...casoActualizado,
              agentId: agenteEncontrado.id_agente || agenteEncontrado.idAgente,
              agentName: agenteEncontrado.nombre,
              agenteAsignado: agenteEncontrado,
            };
          }
        }
      }

      return casoActualizado;
    });

    console.log('[AdminBandejaCasos] sample enriched caso:', JSON.stringify(casosEnriquecidos[0]).slice(0, 300));

    const hasChanges = casosEnriquecidos.some((caso, idx) => {
      const original = casos[idx];
      return (
        caso.clientName !== original.clientName ||
        (caso.clientId || caso.cliente_id) !== (original.clientId || original.cliente_id) ||
        caso.cliente?.CardCode !== original.cliente?.CardCode ||
        caso.category !== original.category ||
        caso.categoria?.idCategoria !== original.categoria?.idCategoria ||
        caso.agentName !== original.agentName ||
        caso.agenteAsignado?.idAgente !== original.agenteAsignado?.idAgente
      );
    });

    console.log('[AdminBandejaCasos] hasChanges:', hasChanges);

    if (hasChanges) {
      setCasos(casosEnriquecidos);
    }
  }, [casos, clientes, categorias, agentes]);

  const loadClientes = async () => {
    try {
      // Para ADMIN_GLOBAL: usar el pais del filtro global.
      // Si no hay filtro (all), cargar SV + GT y combinar.
      let data: any[] = [];
      const paisFiltro = getPaisFromFilters();
      if (paisFiltro && paisFiltro !== 'all') {
        const code = paisFiltro === 'Guatemala' ? 'GT' : 'SV';
        console.log('[AdminBandejaCasos] loadClientes pais (filtro):', code);
        data = await sapService.getClientesListado(code);
      } else if (userCountry) {
        const code = userCountry === 'Guatemala' ? 'GT' : 'SV';
        data = await sapService.getClientesListado(code);
      } else {
        // ADMIN_GLOBAL sin filtro: cargar ambos paises
        console.log('[AdminBandejaCasos] loadClientes ADMIN_GLOBAL todos');
        const [sv, gt] = await Promise.all([
          sapService.getClientesListado('SV'),
          sapService.getClientesListado('GT')
        ]);
        data = [...sv, ...gt];
      }
      console.log('[AdminBandejaCasos] loaded clientes:', data.length);
      setClientes(data);
      return data;
    } catch (err) {
      console.error('[AdminBandejaCasos] loadClientes error:', err);
      return [];
    }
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
      // ADMIN_GLOBAL: userCountry es null, no filtrar por país
      const pais = userCountry || undefined;
      const agentesData = await api.getAgentes(pais as any);
      setAgentes(agentesData);
      return agentesData;
    } catch (err) {
      return [];
    }
  };

  const loadCasos = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getCases(true, true, { ...getDateFiltros(getStoredFilters()), pais: getPaisFromFilters() });
      setCasos(data);
      const updateTime = new Date();
      localStorage.setItem('bandeja_last_update', updateTime.toISOString());
      return data;
    } catch (err: any) {
      setError(err.message || 'Error al cargar los casos desde el servidor.');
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
    const paisUsuario = (currentUser as any)?.pais || '';
    const sufijo = showCerrados ? 'finalizados' : 'abiertos';
    const fecha = new Date().toISOString().slice(0, 10);
    const filename = `admin_bandeja_${sufijo}_${paisUsuario || 'todos'}_${fecha}`;

    const filas: any[] = [];
    for (const c of filtered) {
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

  // Aplicar todos los filtros
  useEffect(() => {
    const term = searchTerm.toLowerCase();
    let result = casos.filter(c => {
      const id = (c.id || c.ticketNumber || '').toLowerCase();
      const client = (c.clientName || (c.cliente as any)?.CardName || '').toLowerCase();
      const subject = (c.subject || '').toLowerCase();
      const agent = (c.agentName || c.agenteAsignado?.nombre || '').toLowerCase();

      return id.includes(term) || client.includes(term) || subject.includes(term) || agent.includes(term);
    });

    // Filtro Casos Cerrados: solo estados finales (Cerrado/Resuelto/Finalizado)
    if (showCerrados) {
      result = result.filter(c => {
        const estado = (c.status || (c as any).estado || '').toLowerCase().trim();
        return ['cerrado', 'resuelto', 'finalizado'].includes(estado);
      });
    }

    // Filtro por estado
    if (statusFilter !== 'all') {
      result = result.filter(c => {
        const rawStatus = c.status || (c as any).estado;
        if (!rawStatus) return false;
        const rawLower = String(rawStatus).toLowerCase().trim();
        const filterLower = String(statusFilter).toLowerCase().trim();
        // Solo hacer comparación exacta, no usar normalizeStatus que mapea desconocidos a NUEVO
        return rawLower === filterLower;
      });
    }

    // Filtro por categoría
    if (categoriaFilter !== 'all') {
      result = result.filter(c => {
        const categoriaId = c.categoria?.idCategoria || (c as any).categoria_id || (c as any).categoriaId;
        return String(categoriaId) === String(categoriaFilter) || c.category === categoriaFilter;
      });
    }

    // Filtro por cliente
    if (clienteFilter !== 'all') {
      result = result.filter(c => {
        const clienteId = c.clientId || c.cliente?.CardCode;
        return String(clienteId) === String(clienteFilter);
      });
    }

    // Filtro por agente
    if (agenteFilter !== 'all') {
      result = result.filter(c => {
        const agentObject = (c as any).agent || c.agenteAsignado || null;
        const agenteIdFromAgent = agentObject?.idAgente || agentObject?.id || agentObject?.id_agente || agentObject?.agente_id || agentObject?.user_id || '';
        const agenteIdFromObject = c.agenteAsignado?.idAgente || c.agenteAsignado?.id || (c.agenteAsignado as any)?.id_agente || (c.agenteAsignado as any)?.agente_id;
        const agenteIdFromCase = c.agentId || (c as any).agente_id || (c as any).agente_user_id;
        const agenteId = agenteIdFromAgent || agenteIdFromObject || agenteIdFromCase;
        
        const extractIdNumber = (id: string): string => {
          const match = id.match(/(\d+)$/);
          return match ? match[1] : id;
        };
        
        const normalizeId = (id: string): string => {
          const numStr = extractIdNumber(id);
          if (/^\d+$/.test(numStr)) {
            return String(Number(numStr));
          }
          return numStr;
        };

        const agenteIdStr = agenteId ? String(agenteId).trim() : '';
        const filterIdStr = String(agenteFilter).trim();
        
        if (agenteIdStr === filterIdStr) return true;
        if (agenteIdStr.toLowerCase() === filterIdStr.toLowerCase()) return true;
        const agenteIdNormalized = normalizeId(agenteIdStr);
        const filterIdNormalized = normalizeId(filterIdStr);
        if (agenteIdNormalized === filterIdNormalized) return true;
        const agenteIdNum = Number(agenteIdStr.replace(/[^\d]/g, ''));
        const filterIdNum = Number(filterIdStr.replace(/[^\d]/g, ''));
        if (!isNaN(agenteIdNum) && !isNaN(filterIdNum) && agenteIdNum > 0 && filterIdNum > 0 && agenteIdNum === filterIdNum) return true;
        return false;
      });
    }

    // Filtro por prioridad
    if (prioridadFilter !== 'all') {
      result = result.filter(c => {
        const prioridad = c.priority || (c as any).prioridad || 'Media';
        return prioridad === prioridadFilter;
      });
    }

    // Filtro por país (solo para ADMIN_GLOBAL)
    if (isAdminGlobal && paisFilter !== 'all') {
      result = result.filter(c => {
        const casoPais = (c.pais || (c as any).country || '').toLowerCase();
        return casoPais === paisFilter.toLowerCase() ||
               (paisFilter === 'Guatemala' && casoPais.includes('guatemala')) ||
               (paisFilter === 'ElSalvador' && casoPais.includes('salvador'));
      });
    }

    // Filtro por SLA
    if (slaFilter !== 'all') {
      result = result.filter(c => {
        const slaExpired = (c as any).slaExpired === true;
        const diasRestantes = (c as any).diasRestantes ?? 0;
        const catId = (c as any).categoria_id || (c as any).categoria?.id || (c as any).categoria?.idCategoria;
        const tieneCategoriaReal = catId && String(catId) !== '1';

        // Casos sin categoría real no se evalúan en filtros SLA
        if (!tieneCategoriaReal) return false;

        if (slaFilter === 'vencido') {
          return slaExpired;
        } else if (slaFilter === 'en-riesgo') {
          return !slaExpired && diasRestantes != null && diasRestantes <= 1;
        } else if (slaFilter === 'dentro-sla') {
          return !slaExpired && diasRestantes != null && diasRestantes > 0;
        }
        return true;
      });
    }

    // Filtro por fecha
    if (fechaFilter !== 'all') {
      const now = new Date();
      let startDate = new Date();
      
      if (fechaFilter === 'hoy') {
        startDate = new Date(now.setHours(0, 0, 0, 0));
      } else if (fechaFilter === 'semana') {
        const dayOfWeek = now.getDay();
        startDate = new Date(now.setDate(now.getDate() - dayOfWeek));
        startDate.setHours(0, 0, 0, 0);
      } else if (fechaFilter === 'mes') {
        startDate = new Date(now.getFullYear(), now.getMonth(), 1);
      }
      
      result = result.filter(c => new Date(c.createdAt) >= startDate);
    }

    // Filtro de reapertura: Todos muestra la bandeja completa; Reaperturados
    // deja solo los casos que ya fueron reabiertos al menos una vez.
    if (reaperturaFilter === 'reaperturados') {
      result = result.filter(c => esCasoReaperturado(c));
    }

    setFiltered(result);
  }, [searchTerm, statusFilter, categoriaFilter, clienteFilter, agenteFilter, prioridadFilter, slaFilter, fechaFilter, reaperturaFilter, showCerrados, paisFilter, casos]);

  // Estilos dinámicos basados en el tema (usando useMemo para recalcular cuando cambia el tema)
  const styles = useMemo(() => ({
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
  }), [theme]);

  const getSlaStatus = (caso: Case) => {
    const estado = caso.status || (caso as any).estado || '';
    // Caso cerrado/finalizado: SLA no aplica, no es vencido ni en riesgo
    const isClosedState = ['Cerrado', 'Resuelto', 'Finalizado', 'cerrado', 'resuelto', 'finalizado'].includes(estado);
    if (isClosedState) {
      return { label: 'Cerrado', color: '#22c55e', bg: 'rgba(34, 197, 94, 0.1)', icon: CheckCircle2 };
    }

    // Sin categoría real: SLA aún no definido
    const catId = (caso as any).categoria_id || (caso as any).categoria?.id || (caso as any).categoria?.idCategoria;
    const tieneCategoriaReal = catId && String(catId) !== '1';
    if (!tieneCategoriaReal) {
      return { label: 'Sin SLA', color: '#94a3b8', bg: 'rgba(148, 163, 184, 0.1)', icon: AlertTriangle };
    }

    const slaExpired = (caso as any).slaExpired === true;
    const diasRestantes = (caso as any).diasRestantes; // puede ser null si el caso esta cerrado o sin SLA

    if (slaExpired) {
      return { label: 'Vencido', color: '#dc2626', bg: 'rgba(220, 38, 38, 0.1)', icon: Timer };
    } else if (diasRestantes == null) {
      return { label: 'Sin SLA', color: '#94a3b8', bg: 'rgba(148, 163, 184, 0.1)', icon: AlertTriangle };
    } else if (diasRestantes <= 1) {
      return { label: 'En Riesgo', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.1)', icon: AlertTriangle };
    }
    return { label: 'Dentro SLA', color: '#22c55e', bg: 'rgba(34, 197, 94, 0.1)', icon: Clock };
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString('es-ES', { timeZone: 'America/Guatemala', day: '2-digit', month: '2-digit', year: 'numeric' });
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

  // Badges con color (como en Admin de usuarios)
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
  const getEmpresaBadgeStyle = (paisCode: string): { bg: string; text: string; border: string } => {
    if (paisCode === 'SV') return theme === 'dark' ? { bg: 'rgba(59, 130, 246, 0.15)', text: '#60a5fa', border: 'rgba(59, 130, 246, 0.3)' } : { bg: '#dbeafe', text: '#1d4ed8', border: '#3b82f6' };
    if (paisCode === 'GT') return theme === 'dark' ? { bg: 'rgba(34, 197, 94, 0.15)', text: '#4ade80', border: 'rgba(34, 197, 94, 0.3)' } : { bg: '#dcfce7', text: '#166534', border: '#22c55e' };
    return theme === 'dark' ? { bg: 'rgba(148, 163, 184, 0.15)', text: '#94a3b8', border: 'rgba(148, 163, 184, 0.3)' } : { bg: '#f1f5f9', text: '#475569', border: '#cbd5e1' };
  };
  const getCategoriaBadgeStyle = (): { bg: string; text: string; border: string } => {
    return theme === 'dark' ? { bg: 'rgba(100, 116, 139, 0.15)', text: '#94a3b8', border: 'rgba(148, 163, 184, 0.3)' } : { bg: '#f1f5f9', text: '#475569', border: '#cbd5e1' };
  };

  return (
    <div className="space-y-6" style={styles.container}>
      {/* Barra de búsqueda y filtros */}
      <div 
        className="flex flex-col gap-4 p-4 rounded-xl border flex-shrink-0 flex flex-col gap-3"
        style={{
          ...styles.card,
          animation: 'fadeInSlide 0.3s ease-out'
        }}
      >
        {/* Búsqueda */}
        <div className="relative flex-1 w-full">
          <Search className="absolute left-5 top-1/2 -translate-y-1/2 w-5 h-5 pointer-events-none" style={{color: styles.text.tertiary}} />
          <input
            type="text"
            placeholder="Buscar por ID, Cliente, Asunto o Agente..."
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

        {/* Filtros en grid */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-8 gap-3">
          {/* Estado */}
          <div className="relative">
            <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none z-10" style={{color: statusFilter === 'all' ? '#64748b' : '#107ab4'}} />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full pl-10 pr-8 py-2.5 border rounded-xl focus:outline-none transition-all text-xs font-semibold appearance-none cursor-pointer"
              style={{
                backgroundColor: statusFilter === 'all' 
                  ? (theme === 'dark' ? '#020617' : '#ffffff')
                  : (theme === 'dark' ? 'rgba(16, 122, 180, 0.15)' : '#e0f2fe'),
                borderColor: statusFilter === 'all' 
                  ? styles.card.borderColor
                  : '#107ab4',
                color: statusFilter === 'all' 
                  ? styles.text.secondary
                  : (theme === 'dark' ? '#93c5fd' : '#0c4a6e'),
                boxShadow: statusFilter === 'all' ? '0 1px 2px rgba(0, 0, 0, 0.05)' : '0 2px 4px rgba(16, 122, 180, 0.15)'
              }}
            >
              <option value="all">Todos los Estados</option>
              {(estados.length > 0 ? estados : Object.values(CaseStatus)).map(s => (
                <option key={estados.length > 0 ? s.id : s} value={estados.length > 0 ? s.name : s}>
                  {estados.length > 0 ? s.name : s}
                </option>
              ))}
            </select>
            <ChevronRight className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none" style={{
              color: statusFilter === 'all' ? styles.text.tertiary : '#107ab4',
              transform: 'rotate(90deg)'
            }} />
          </div>

          {/* Categoría */}
          <div className="relative">
            <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none z-10" style={{color: categoriaFilter === 'all' ? '#64748b' : '#107ab4'}} />
            <select
              value={categoriaFilter}
              onChange={(e) => setCategoriaFilter(e.target.value)}
              className="w-full pl-10 pr-8 py-2.5 border rounded-xl focus:outline-none transition-all text-xs font-semibold appearance-none cursor-pointer"
              style={{
                backgroundColor: categoriaFilter === 'all' 
                  ? (theme === 'dark' ? '#020617' : '#ffffff')
                  : (theme === 'dark' ? 'rgba(16, 122, 180, 0.15)' : '#e0f2fe'),
                borderColor: categoriaFilter === 'all' 
                  ? styles.card.borderColor
                  : '#107ab4',
                color: categoriaFilter === 'all' 
                  ? styles.text.secondary
                  : (theme === 'dark' ? '#93c5fd' : '#0c4a6e'),
                boxShadow: categoriaFilter === 'all' ? '0 1px 2px rgba(0, 0, 0, 0.05)' : '0 2px 4px rgba(16, 122, 180, 0.15)'
              }}
            >
              <option value="all">Todas las Categorías</option>
              {categorias.map(cat => (
                <option key={cat.idCategoria} value={cat.idCategoria}>
                  {cat.nombre}
                </option>
              ))}
            </select>
            <ChevronRight className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none" style={{
              color: categoriaFilter === 'all' ? styles.text.tertiary : '#107ab4',
              transform: 'rotate(90deg)'
            }} />
            {categoriaFilter !== 'all' && (() => {
              const categoriaSeleccionada = categorias.find(c => String(c.idCategoria) === String(categoriaFilter));
              return categoriaSeleccionada && (categoriaSeleccionada.descripcion || (categoriaSeleccionada as any).description) ? (
                <div className="absolute right-10 top-1/2 -translate-y-1/2 group">
                  <HelpCircle 
                    className="w-3.5 h-3.5 cursor-help transition-colors flex-shrink-0" 
                    style={{ color: styles.text.tertiary }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.color = theme === 'dark' ? '#94a3b8' : '#64748b';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.color = styles.text.tertiary;
                    }}
                  />
                  <div 
                    className="absolute left-full ml-2 px-3 py-2 rounded-lg text-xs font-medium whitespace-normal opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-[100] pointer-events-none"
                    style={{
                      backgroundColor: theme === 'dark' ? '#020617' : '#0f172a',
                      color: theme === 'dark' ? '#f1f5f9' : '#ffffff',
                      border: `1px solid ${theme === 'dark' ? 'rgba(148, 163, 184, 0.3)' : 'rgba(148, 163, 184, 0.4)'}`,
                      boxShadow: theme === 'dark' 
                        ? '0 4px 12px rgba(0, 0, 0, 0.5)' 
                        : '0 4px 12px rgba(0, 0, 0, 0.3)',
                      width: 'max-content',
                      maxWidth: '300px',
                      top: '50%',
                      transform: 'translateY(-50%)'
                    }}
                  >
                    {categoriaSeleccionada.descripcion || (categoriaSeleccionada as any).description || 'Sin descripción disponible'}
                    <div 
                      className="absolute right-full top-1/2 -translate-y-1/2 w-0 h-0"
                      style={{
                        borderTop: '4px solid transparent',
                        borderBottom: '4px solid transparent',
                        borderRight: `4px solid ${theme === 'dark' ? '#020617' : '#0f172a'}`
                      }}
                    />
                  </div>
                </div>
              ) : null;
            })()}
          </div>

          {/* Cliente */}
          <div className="relative">
            <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none z-10" style={{color: clienteFilter === 'all' ? '#64748b' : '#107ab4'}} />
            <select
              value={clienteFilter}
              onChange={(e) => setClienteFilter(e.target.value)}
              className="w-full pl-10 pr-8 py-2.5 border rounded-xl focus:outline-none transition-all text-xs font-semibold appearance-none cursor-pointer"
              style={{
                backgroundColor: clienteFilter === 'all' 
                  ? styles.card.backgroundColor
                  : (theme === 'dark' ? 'rgba(16, 122, 180, 0.15)' : '#e0f2fe'),
                borderColor: clienteFilter === 'all' 
                  ? styles.card.borderColor
                  : '#107ab4',
                color: clienteFilter === 'all' 
                  ? styles.text.secondary
                  : (theme === 'dark' ? '#93c5fd' : '#0c4a6e'),
                boxShadow: clienteFilter === 'all' ? '0 1px 2px rgba(0, 0, 0, 0.05)' : '0 2px 4px rgba(16, 122, 180, 0.15)'
              }}
            >
              <option value="all">Todos los Clientes</option>
              {clientes.map(cli => (
                <option key={cli.CardCode} value={cli.CardCode}>
                  {cli.CardName}
                </option>
              ))}
            </select>
            <ChevronRight className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none" style={{
              color: clienteFilter === 'all' ? styles.text.tertiary : '#107ab4',
              transform: 'rotate(90deg)'
            }} />
          </div>

          {/* Agente */}
          <div className="relative">
            <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none z-10" style={{color: agenteFilter === 'all' ? '#64748b' : '#107ab4'}} />
            <select
              value={agenteFilter}
              onChange={(e) => setAgenteFilter(e.target.value)}
              className="w-full pl-10 pr-8 py-2.5 border rounded-xl focus:outline-none transition-all text-xs font-semibold appearance-none cursor-pointer"
              style={{
                backgroundColor: agenteFilter === 'all' 
                  ? styles.card.backgroundColor
                  : (theme === 'dark' ? 'rgba(16, 122, 180, 0.15)' : '#e0f2fe'),
                borderColor: agenteFilter === 'all' 
                  ? styles.card.borderColor
                  : '#107ab4',
                color: agenteFilter === 'all' 
                  ? styles.text.secondary
                  : (theme === 'dark' ? '#93c5fd' : '#0c4a6e'),
                boxShadow: agenteFilter === 'all' ? '0 1px 2px rgba(0, 0, 0, 0.05)' : '0 2px 4px rgba(16, 122, 180, 0.15)'
              }}
            >
              <option value="all">Todos los Agentes</option>
              {agentes.map(ag => (
                <option key={ag.id_agente || ag.idAgente} value={ag.id_agente || ag.idAgente}>
                  {ag.nombre}
                </option>
              ))}
            </select>
            <ChevronRight className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none" style={{
              color: agenteFilter === 'all' ? styles.text.tertiary : '#107ab4',
              transform: 'rotate(90deg)'
            }} />
          </div>

          {/* Prioridad */}
          <div className="relative">
            <AlertTriangle className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none z-10" style={{color: prioridadFilter === 'all' ? '#64748b' : '#107ab4'}} />
            <select
              value={prioridadFilter}
              onChange={(e) => setPrioridadFilter(e.target.value)}
              className="w-full pl-10 pr-8 py-2.5 border rounded-xl focus:outline-none transition-all text-xs font-semibold appearance-none cursor-pointer"
              style={{
                backgroundColor: prioridadFilter === 'all' 
                  ? styles.card.backgroundColor
                  : (theme === 'dark' ? 'rgba(16, 122, 180, 0.15)' : '#e0f2fe'),
                borderColor: prioridadFilter === 'all' 
                  ? styles.card.borderColor
                  : '#107ab4',
                color: prioridadFilter === 'all' 
                  ? styles.text.secondary
                  : (theme === 'dark' ? '#93c5fd' : '#0c4a6e'),
                boxShadow: prioridadFilter === 'all' ? '0 1px 2px rgba(0, 0, 0, 0.05)' : '0 2px 4px rgba(16, 122, 180, 0.15)'
              }}
            >
              <option value="all">Todas las Prioridades</option>
              <option value="Critica">Crítica</option>
              <option value="Alta">Alta</option>
              <option value="Media">Media</option>
            </select>
            <ChevronRight className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none" style={{
              color: prioridadFilter === 'all' ? styles.text.tertiary : '#107ab4',
              transform: 'rotate(90deg)'
            }} />
          </div>

          {/* SLA */}
          <div className="relative">
            <Clock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none z-10" style={{color: slaFilter === 'all' ? '#64748b' : '#107ab4'}} />
            <select
              value={slaFilter}
              onChange={(e) => setSlaFilter(e.target.value)}
              className="w-full pl-10 pr-8 py-2.5 border rounded-xl focus:outline-none transition-all text-xs font-semibold appearance-none cursor-pointer"
              style={{
                backgroundColor: slaFilter === 'all' 
                  ? styles.card.backgroundColor
                  : (theme === 'dark' ? 'rgba(16, 122, 180, 0.15)' : '#e0f2fe'),
                borderColor: slaFilter === 'all' 
                  ? styles.card.borderColor
                  : '#107ab4',
                color: slaFilter === 'all' 
                  ? styles.text.secondary
                  : (theme === 'dark' ? '#93c5fd' : '#0c4a6e'),
                boxShadow: slaFilter === 'all' ? '0 1px 2px rgba(0, 0, 0, 0.05)' : '0 2px 4px rgba(16, 122, 180, 0.15)'
              }}
            >
              <option value="all">Todos los SLA</option>
              <option value="vencido">Vencido</option>
              <option value="en-riesgo">En Riesgo</option>
              <option value="dentro-sla">Dentro de SLA</option>
            </select>
            <ChevronRight className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none" style={{
              color: slaFilter === 'all' ? styles.text.tertiary : '#107ab4',
              transform: 'rotate(90deg)'
            }} />
          </div>

          {/* Fecha */}
          <div className="relative">
            <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none z-10" style={{color: fechaFilter === 'all' ? '#64748b' : '#107ab4'}} />
            <select
              value={fechaFilter}
              onChange={(e) => setFechaFilter(e.target.value)}
              className="w-full pl-10 pr-8 py-2.5 border rounded-xl focus:outline-none transition-all text-xs font-semibold appearance-none cursor-pointer"
              style={{
                backgroundColor: fechaFilter === 'all' 
                  ? styles.card.backgroundColor
                  : (theme === 'dark' ? 'rgba(16, 122, 180, 0.15)' : '#e0f2fe'),
                borderColor: fechaFilter === 'all' 
                  ? styles.card.borderColor
                  : '#107ab4',
                color: fechaFilter === 'all' 
                  ? styles.text.secondary
                  : (theme === 'dark' ? '#93c5fd' : '#0c4a6e'),
                boxShadow: fechaFilter === 'all' ? '0 1px 2px rgba(0, 0, 0, 0.05)' : '0 2px 4px rgba(16, 122, 180, 0.15)'
              }}
            >
              <option value="all">Todas las Fechas</option>
              <option value="hoy">Hoy</option>
              <option value="semana">Esta Semana</option>
              <option value="mes">Este Mes</option>
            </select>
            <ChevronRight className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none" style={{
              color: fechaFilter === 'all' ? styles.text.tertiary : '#107ab4',
              transform: 'rotate(90deg)'
            }} />
          </div>

          {/* Reapertura */}
          <div className="relative">
            <RotateCcw className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none z-10" style={{color: reaperturaFilter === 'all' ? '#64748b' : '#107ab4'}} />
            <select
              value={reaperturaFilter}
              onChange={(e) => setReaperturaFilter(e.target.value)}
              className="w-full pl-10 pr-8 py-2.5 border rounded-xl focus:outline-none transition-all text-xs font-semibold appearance-none cursor-pointer"
              style={{
                backgroundColor: reaperturaFilter === 'all'
                  ? styles.card.backgroundColor
                  : (theme === 'dark' ? 'rgba(16, 122, 180, 0.15)' : '#e0f2fe'),
                borderColor: reaperturaFilter === 'all'
                  ? styles.card.borderColor
                  : '#107ab4',
                color: reaperturaFilter === 'all'
                  ? styles.text.secondary
                  : (theme === 'dark' ? '#93c5fd' : '#0c4a6e'),
                boxShadow: reaperturaFilter === 'all' ? '0 1px 2px rgba(0, 0, 0, 0.05)' : '0 2px 4px rgba(16, 122, 180, 0.15)'
              }}
              title="Filtrar casos reaperturados"
            >
              <option value="all">Todos</option>
              <option value="reaperturados">Reaperturados</option>
            </select>
            <ChevronRight className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none" style={{
              color: reaperturaFilter === 'all' ? styles.text.tertiary : '#107ab4',
              transform: 'rotate(90deg)'
            }} />
          </div>

          {/* Botón de descarga Excel */}
          <button
            onClick={handleExportExcel}
            disabled={filtered.length === 0}
            className="text-white px-3 py-2.5 rounded-2xl text-xs font-bold flex items-center justify-center gap-2 transition-all shadow-lg"
            style={{
              backgroundColor: filtered.length === 0 ? 'rgba(16, 122, 180, 0.4)' : '#107ab4',
              cursor: filtered.length === 0 ? 'not-allowed' : 'pointer',
              opacity: filtered.length === 0 ? 0.6 : 1
            }}
            title={filtered.length === 0 ? 'No hay casos para exportar' : `Descargar ${filtered.length} casos en Excel/CSV`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Excel</span>
            {filtered.length > 0 && (
              <span className="px-1.5 py-0.5 rounded text-[10px]" style={{backgroundColor: 'rgba(255,255,255,0.2)'}}>
                {filtered.length}
              </span>
            )}
          </button>
</div>
      </div>

      {/* Tabla de casos */}
      {loading ? (
        <LoadingScreen message="Cargando casos..." />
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
          >
            Reintentar
          </button>
        </div>
      ) : filtered.length === 0 ? (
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
      ) : (
        <div className="rounded-xl border overflow-hidden" style={{...styles.card, animation: 'fadeInSlide 0.3s ease-out 0.1s both'}}>
          <div className="overflow-x-auto">
            <table className="w-full" style={{borderCollapse: 'separate', borderSpacing: 0}}>
              <thead>
                <tr style={{
                  backgroundColor: theme === 'dark' ? '#0f172a' : '#f8fafc',
                  animation: 'fadeInSlide 0.3s ease-out'
                }}>
                  <th className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wider" style={{color: styles.text.secondary, borderBottom: '1px solid rgba(148, 163, 184, 0.2)', width: '140px', minWidth: '140px'}}>ID Caso</th>
                  <th className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wider" style={{color: styles.text.secondary, borderBottom: '1px solid rgba(148, 163, 184, 0.2)', width: '280px', minWidth: '280px'}}>Cliente</th>
                   <th className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wider" style={{color: styles.text.secondary, borderBottom: '1px solid rgba(148, 163, 184, 0.2)'}}>Empresa</th>
                   <th className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wider" style={{color: styles.text.secondary, borderBottom: '1px solid rgba(148, 163, 184, 0.2)'}}>Categoría</th>
                  <th className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wider" style={{color: styles.text.secondary, borderBottom: '1px solid rgba(148, 163, 184, 0.2)'}}>Prioridad</th>
                  <th className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wider" style={{color: styles.text.secondary, borderBottom: '1px solid rgba(148, 163, 184, 0.2)'}}>Estado</th>
                  <th className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wider" style={{color: styles.text.secondary, borderBottom: '1px solid rgba(148, 163, 184, 0.2)'}}>Agente</th>
                  <th className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wider" style={{color: styles.text.secondary, borderBottom: '1px solid rgba(148, 163, 184, 0.2)'}}>SLA</th>
                  <th className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wider" style={{color: styles.text.secondary, borderBottom: '1px solid rgba(148, 163, 184, 0.2)'}}>Fecha</th>
                  <th className="px-4 py-3 text-right text-xs font-bold uppercase tracking-wider" style={{color: styles.text.secondary, borderBottom: '1px solid rgba(148, 163, 184, 0.2)'}}>Acción</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((caso, idx) => {
                  const rawStatus = caso.status || (caso as any).estado;
                  const normalizedStatus = normalizeStatus(rawStatus);
                  const slaStatus = getSlaStatus(caso);
                  const StatusIcon = slaStatus.icon;
                  const prioridad = caso.priority || (caso as any).prioridad || 'Media';
                  
                  return (
                    <tr 
                      key={caso.id} 
                      className="hover:opacity-90 transition-opacity cursor-pointer"
                      style={{
                        backgroundColor: idx % 2 === 0 
                          ? (theme === 'dark' ? '#020617' : '#ffffff')
                          : (theme === 'dark' ? '#0f172a' : '#f8fafc'),
                        borderBottom: idx < filtered.length - 1 ? '1px solid rgba(148, 163, 184, 0.1)' : 'none',
                        borderLeft: prioridad === 'Critica' ? '4px solid #c8151b' : 'none',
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
                      <td className="px-4 py-3" style={{width: '140px', minWidth: '140px'}}>
                        <div className="flex flex-col gap-1 items-start">
                          <span className="text-xs font-bold transition-colors" style={{color: styles.text.primary}}>
                            {caso.ticketNumber || (caso as any).idCaso || caso.id}
                          </span>
                          {renderEtiquetaReaperturado(caso)}
                        </div>
                      </td>
                      <td className="px-4 py-3" style={{width: '280px', minWidth: '280px'}}>
                        <div className="flex items-center gap-2">
                          <span className="inline-flex px-2 py-1 text-[10px] font-semibold rounded-lg border transition-all" style={{
                            backgroundColor: theme === 'dark' ? 'rgba(59, 130, 246, 0.12)' : '#dbeafe',
                            color: theme === 'dark' ? '#60a5fa' : '#1d4ed8',
                            borderColor: theme === 'dark' ? 'rgba(59, 130, 246, 0.3)' : '#93c5fd'
                          }}>
                            {caso.clientId || caso.cliente_id || caso.cliente?.CardCode || 'N/A'}
                          </span>
                          <span
                            className="text-xs font-semibold max-w-[180px] leading-tight"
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
                      </td>
                      <td className="px-4 py-3">
                        {(() => {
                          const paisCode = getCaseCountry(caso);
                          if (!paisCode || paisCode === 'N/A') return <span className="text-xs" style={{color: styles.text.tertiary}}>N/A</span>;
                          const empresaStyle = getEmpresaBadgeStyle(paisCode);
                          return (
                            <span className="inline-flex items-center justify-center px-2 py-1 text-[10px] font-semibold rounded-lg border transition-all" style={{ backgroundColor: empresaStyle.bg, color: empresaStyle.text, borderColor: empresaStyle.border, minWidth: '32px' }}>
                              {paisCode}
                            </span>
                          );
                        })()}
                      </td>
                       <td className="px-4 py-3">
                         <div className="inline-flex items-center gap-1.5">
                          {(() => {
                            const catStyle = getCategoriaBadgeStyle();
                            return (
                              <span className="inline-flex items-center px-2 py-1 text-[10px] font-semibold rounded-lg border transition-all" style={{ backgroundColor: catStyle.bg, color: catStyle.text, borderColor: catStyle.border }}>
                                {caso.category || caso.categoria?.nombre || 'General'}
                              </span>
                            );
                          })()}
                          {caso.categoria && (caso.categoria.descripcion || (caso.categoria as any).description) && (
                            <div className="relative group">
                              <HelpCircle 
                                className="w-3.5 h-3.5 cursor-help transition-colors flex-shrink-0" 
                                style={{ color: styles.text.tertiary }}
                                onMouseEnter={(e) => {
                                  e.currentTarget.style.color = theme === 'dark' ? '#94a3b8' : '#64748b';
                                }}
                                onMouseLeave={(e) => {
                                  e.currentTarget.style.color = styles.text.tertiary;
                                }}
                              />
                              <div 
                                className="absolute left-full ml-2 px-3 py-2 rounded-lg text-xs font-medium whitespace-normal opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-[100] pointer-events-none"
                                style={{
                                  backgroundColor: theme === 'dark' ? '#020617' : '#0f172a',
                                  color: theme === 'dark' ? '#f1f5f9' : '#ffffff',
                                  border: `1px solid ${theme === 'dark' ? 'rgba(148, 163, 184, 0.3)' : 'rgba(148, 163, 184, 0.4)'}`,
                                  boxShadow: theme === 'dark' 
                                    ? '0 4px 12px rgba(0, 0, 0, 0.5)' 
                                    : '0 4px 12px rgba(0, 0, 0, 0.3)',
                                  width: 'max-content',
                                  maxWidth: '300px',
                                  top: '50%',
                                  transform: 'translateY(-50%)'
                                }}
                              >
                                {caso.categoria.descripcion || (caso.categoria as any).description || 'Sin descripción disponible'}
                                <div 
                                  className="absolute right-full top-1/2 -translate-y-1/2 w-0 h-0"
                                  style={{
                                    borderTop: '4px solid transparent',
                                    borderBottom: '4px solid transparent',
                                    borderRight: `4px solid ${theme === 'dark' ? '#020617' : '#0f172a'}`
                                  }}
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {(() => {
const prioridad = caso.priority || (caso as any).prioridad || 'Media';
                          return (
                            <span className="inline-flex px-2 py-1 text-[10px] font-semibold rounded-lg border transition-all uppercase tracking-wide" style={{
                              backgroundColor: prioridad === 'Critica' 
                                ? (theme === 'dark' ? 'rgba(200, 21, 27, 0.15)' : 'rgba(200, 21, 27, 0.05)')
                                : prioridad === 'Alta'
                                ? (theme === 'dark' ? 'rgba(245, 158, 11, 0.15)' : 'rgba(245, 158, 11, 0.05)')
                                : (theme === 'dark' ? 'rgba(100, 116, 139, 0.15)' : 'rgba(100, 116, 139, 0.05)'),
                              color: prioridad === 'Critica' ? '#c8151b' : prioridad === 'Alta' ? '#f59e0b' : '#64748b',
                              borderColor: prioridad === 'Critica' ? 'rgba(200, 21, 27, 0.3)' : prioridad === 'Alta' ? 'rgba(245, 158, 11, 0.3)' : 'rgba(100, 116, 139, 0.3)'
                            }}>
                              {prioridad}
                            </span>
                          );
                        })()}
                      </td>
                      <td className="px-4 py-3">
                        {(() => {
                          const badgeStyle = getStatusBadgeStyle(normalizedStatus);
                          return (
                            <span className="inline-flex px-2 py-1 text-[10px] font-semibold rounded-lg border transition-all uppercase tracking-wide" style={{ backgroundColor: badgeStyle.bg, color: badgeStyle.text, borderColor: badgeStyle.border }}>
                              {rawStatus}
                            </span>
                          );
                        })()}
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-xs font-medium" style={{color: styles.text.secondary}}>
                          {caso.agentName || caso.agenteAsignado?.nombre || 'Sin asignar'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <StatusIcon className="w-3.5 h-3.5" style={{color: slaStatus.color}} />
                          <span 
                            className="text-[10px] font-semibold"
                            style={{
                              color: slaStatus.color
                            }}
                          >
                            {slaStatus.label}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-xs font-medium" style={{color: styles.text.tertiary}}>
                          {caso.fechaCreacionFormateada || formatDate(caso.createdAt)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end">
                          <div className="p-2 rounded-lg transition-all" style={{
                            backgroundColor: 'transparent'
                          }}>
                            <ChevronRight className="w-5 h-5 transition-all" style={{color: styles.text.tertiary}} onMouseEnter={(e) => { e.currentTarget.style.color = styles.text.secondary; e.currentTarget.style.transform = 'translateX(4px)'; }} onMouseLeave={(e) => { e.currentTarget.style.color = styles.text.tertiary; e.currentTarget.style.transform = ''; }} />
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminBandejaCasos;
