
import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { api } from '../services/api';
import { Role } from '../types';
import { LayoutDashboard, Ticket, Users, BarChart3, LogOut, ShieldAlert, Sun, Moon, Menu, X, Settings, Calendar } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import FilterBar from './FilterBar';
import { getStoredFilters, setStoredFilters, ensureDefaultFilters } from '../services/filterService';

interface LayoutProps {
  children: React.ReactNode;
}

const Layout: React.FC<LayoutProps> = ({ children }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [user, setUser] = useState(api.getUser());
  const [sidebarVisible, setSidebarVisible] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const hideTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const sidebarRef = useRef<HTMLDivElement>(null);
  const { theme, toggleTheme } = useTheme();

  // Filtros globales persistentes (lectura inicial desde localStorage)
  const storedFilters = ensureDefaultFilters();
  const [paisFilterLocal, setPaisFilterLocal] = useState<string>(storedFilters.paisFilter || 'all');
  const [fechaInicioLocal, setFechaInicioLocal] = useState<string>(storedFilters.fechaInicio || '');
  const [fechaFinLocal, setFechaFinLocal] = useState<string>(storedFilters.fechaFin || '');
  const [mesFilterLocal, setMesFilterLocal] = useState<string>(storedFilters.mesFilter || '');
  const [yearFilterLocal, setYearFilterLocal] = useState<string>(storedFilters.yearFilter || '');

  // Re-sincronizar los estados locales si los filtros en localStorage cambian
  // (ej: otro tab, o ensureDefaultFilters migro de defaults antiguos a mes actual)
  useEffect(() => {
    const syncFromStorage = () => {
      const current = getStoredFilters();
      const newPais = current.paisFilter || 'all';
      const newMes = current.mesFilter || '';
      const newYear = current.yearFilter || '';
      if (newPais !== paisFilterLocal) setPaisFilterLocal(newPais);
      if (newMes !== mesFilterLocal) setMesFilterLocal(newMes);
      if (newYear !== yearFilterLocal) setYearFilterLocal(newYear);
      if ((current.fechaInicio || '') !== fechaInicioLocal) setFechaInicioLocal(current.fechaInicio || '');
      if ((current.fechaFin || '') !== fechaFinLocal) setFechaFinLocal(current.fechaFin || '');
    };
    window.addEventListener('storage', syncFromStorage);
    // Tambien sincronizar tras el primer render (caso ensureDefaultFilters migra de mount)
    const timeoutId = setTimeout(syncFromStorage, 50);
    return () => {
      window.removeEventListener('storage', syncFromStorage);
      clearTimeout(timeoutId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const persistFilters = useCallback((pais: string, mes: string, year: string, fechaInicio?: string, fechaFin?: string) => {
    const filters: any = { paisFilter: pais, mesFilter: mes, yearFilter: year };
    if (fechaInicio !== undefined) filters.fechaInicio = fechaInicio;
    if (fechaFin !== undefined) filters.fechaFin = fechaFin;
    setStoredFilters(filters);
  }, []);

  const handleSetPaisFilter = (value: string) => {
    setPaisFilterLocal(value);
  };
  const handleSetMesFilter = (value: string) => {
    setMesFilterLocal(value);
  };
  const handleSetYearFilter = (value: string) => {
    setYearFilterLocal(value);
  };
  const handleSetFechaInicio = (value: string) => {
    setFechaInicioLocal(value);
  };
  const handleSetFechaFin = (value: string) => {
    setFechaFinLocal(value);
  };
  const handleApplyFilters = () => {
    persistFilters(paisFilterLocal, mesFilterLocal, yearFilterLocal, fechaInicioLocal, fechaFinLocal);
    // Dispara evento global para que todas las vistas recarguen datos
    window.dispatchEvent(new CustomEvent('sac-filter-applied'));
  };

  // Actualizar usuario cuando cambie en localStorage o cuando cambie la ruta
  // Usar useRef para evitar loops infinitos
  const userRef = useRef(user);
  userRef.current = user;

  useEffect(() => {
    const updateUser = () => {
      const currentUser = api.getUser();
      // Solo actualizar si realmente cambió
      const userChanged = !currentUser || !userRef.current || 
        currentUser.id !== userRef.current.id || 
        currentUser.name !== userRef.current.name;
      
      if (userChanged) {
        setUser(currentUser);
        userRef.current = currentUser;
      }
    };

    // Actualizar al montar
    updateUser();

    // Escuchar cambios en localStorage (cuando otro tab o el mismo tab actualiza el usuario)
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'intelfon_user') {
        updateUser();
      }
    };

    window.addEventListener('storage', handleStorageChange);
    
    // Actualizar cuando cambie la ruta (por si el usuario se actualiza en el mismo tab)
    // Ya no usamos setInterval, solo actualizamos cuando cambia la vista
    updateUser();

    return () => {
      window.removeEventListener('storage', handleStorageChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]); // Remover 'user' de las dependencias para evitar loops

  // Validar que el usuario tenga token válido (debe estar registrado en n8n)
  useEffect(() => {
    const token = api.getToken();
    
    // Si no hay token, el usuario no está autenticado correctamente
    if (!token) {
      api.logout();
      navigate('/login');
      return;
    }
    
    // Validar estructura del usuario
    if (!user || !user.id || !user.name || !user.role) {
      api.logout();
      navigate('/login');
      return;
    }
    
    // Validar rol (solo cuentas registradas en n8n)
    if (!['AGENTE', 'SUPERVISOR', 'GERENTE', 'ADMIN', 'ADMINISTRADOR', 'ADMIN_GLOBAL'].includes(user.role)) {
      api.logout();
      navigate('/login');
      return;
    }
  }, [user, navigate]);

  const handleLogout = () => {
    api.logout();
    navigate('/login');
  };

  // Función para obtener el nombre del rol en formato legible
  const getRoleName = (role: Role | undefined): string => {
    if (!role) return 'Usuario';
    const roleNames: Record<string, string> = {
      'AGENTE': 'Agente',
      'SUPERVISOR': 'Supervisor',
      'GERENTE': 'Gerente',
      'ADMIN': 'Administrador',
      'ADMINISTRADOR': 'Administrador',
      'ADMIN_GLOBAL': 'Admin Global (Multi-país)'
    };
    return roleNames[role] || role;
  };

  const navItems = [
    {
        name: 'Bandeja de Casos',
        path: '/app/agente',
        icon: Ticket,
        roles: ['AGENTE'] as Role[]
    },
    {
        name: 'Panel Supervisor',
        path: '/app/supervisor',
        icon: LayoutDashboard,
        roles: ['SUPERVISOR'] as Role[]
    },
    {
        name: 'Bandeja de Casos Abiertos',
        path: '/app/casos',
        icon: Ticket,
        roles: ['SUPERVISOR'] as Role[]
    },
    {
        name: 'Bandeja de Finalizados',
        path: '/app/casos?filter=cerrados',
        icon: Ticket,
        roles: ['SUPERVISOR', 'ADMINISTRADOR'] as Role[]
    },
    {
        name: 'Gestión de Agentes',
        path: '/app/agentes',
        icon: Users,
        roles: ['SUPERVISOR'] as Role[]
    },
    {
        name: 'Panel Ejecutivo',
        path: '/app/gerencia',
        icon: BarChart3,
        roles: ['GERENTE'] as Role[]
    },
    {
        name: 'Alertas Críticas',
        path: '/app/alertas',
        icon: ShieldAlert,
        roles: ['SUPERVISOR', 'GERENTE', 'ADMIN_GLOBAL'] as Role[]
    },
    {
        name: 'Panel Admin',
        path: '/app/admin',
        icon: LayoutDashboard,
        roles: ['ADMIN', 'ADMINISTRADOR', 'ADMIN_GLOBAL'] as Role[]
    },
    {
        name: 'Bandeja de Casos',
        path: '/app/admin/casos',
        icon: Ticket,
        roles: ['ADMIN', 'ADMINISTRADOR', 'ADMIN_GLOBAL'] as Role[]
    },
    {
        name: 'Casos Cerrados',
        path: '/app/admin/casos?filter=cerrados',
        icon: Ticket,
        roles: ['ADMIN_GLOBAL'] as Role[]
    },
    {
        name: 'Administración de Usuarios',
        path: '/app/admin/usuarios',
        icon: Users,
        roles: ['ADMIN', 'ADMINISTRADOR', 'ADMIN_GLOBAL'] as Role[]
    },
    {
        // El supervisor entra a esta pantalla solo para gestionar los dias
        // festivos (asuetos), que alteran el SLA de todo el equipo. Por eso
        // ve una entrada propia, con su propio nombre e icono, en vez de la
        // "Configuracion" completa de los administradores.
        name: user?.role === 'SUPERVISOR' ? 'Días Festivos' : 'Configuración',
        path: '/app/admin/settings',
        icon: user?.role === 'SUPERVISOR' ? Calendar : Settings,
        roles: ['ADMIN', 'ADMINISTRADOR', 'ADMIN_GLOBAL', 'SUPERVISOR'] as Role[]
    },
  ];

  const getPageTitle = () => {
    const currentItem = navItems.find(item => item.path === currentFullPath);
    
    // Si es 'Casos Cerrados' (path con query string), usar el nombre del item
    if (location.pathname === '/app/casos' && location.search === '?filter=cerrados') {
      return currentItem ? currentItem.name : 'Casos Cerrados';
    }

    // Si es la bandeja de casos (/app/casos) sin query, mostrar "Bandeja de [nombre de usuario]" para cualquier usuario
    if (location.pathname === '/app/casos' && user?.name) {
      return `Bandeja de ${user.name}`;
    }
    
    if (currentItem) {
      // Si es la ruta /app/agente y el usuario es agente, mostrar nombre del agente
      if (location.pathname === '/app/agente' && user?.role === 'AGENTE' && user?.name) {
        return `Bandeja de ${user.name}`;
      }
      // Si es el panel supervisor y el usuario es supervisor, mostrar nombre del supervisor
      if (currentItem.path === '/app/supervisor' && user?.role === 'SUPERVISOR' && user?.name) {
        return `Panel Supervisor de ${user.name}`;
      }
      // Si es el panel ejecutivo y el usuario es gerente, mostrar nombre del gerente
      if (currentItem.path === '/app/gerencia' && user?.role === 'GERENTE' && user?.name) {
        return `Panel Ejecutivo de ${user.name}`;
      }
      return currentItem.name;
    }
    // Si es la ruta /app/agente y el usuario es agente, mostrar nombre del agente
    if (location.pathname === '/app/agente' && user?.role === 'AGENTE' && user?.name) {
      return `Bandeja de ${user.name}`;
    }
    // Si es la ruta /app/supervisor y el usuario es supervisor, mostrar nombre del supervisor
    if (location.pathname === '/app/supervisor' && user?.role === 'SUPERVISOR' && user?.name) {
      return `Panel Supervisor de ${user.name}`;
    }
    // Si es la ruta /app/gerencia y el usuario es gerente, mostrar nombre del gerente
    if (location.pathname === '/app/gerencia' && user?.role === 'GERENTE' && user?.name) {
      return `Panel Ejecutivo de ${user.name}`;
    }
    if (location.pathname.includes('/casos/nuevo')) return 'Nuevo Caso';
    if (location.pathname.includes('/casos/')) return 'Detalle de Caso';
    if (location.pathname === '/app/crear-cuenta') return 'Crear nueva cuenta';
    if (location.pathname === '/app/admin') return 'Panel Admin';
    if (location.pathname === '/app/admin/casos') return 'Bandeja de Casos';
    if (location.pathname === '/app/admin/usuarios') return 'Administración de Usuarios';
    if (location.pathname === '/app/admin/settings') return 'Configuración';
    return 'Sistema SAC';
  };

  const filteredNavItems = navItems.filter(item => item.roles.includes(user?.role as Role));
  // Compara path con query string para soportar rutas como '/app/casos?filter=cerrados'
  const currentFullPath = location.pathname + location.search;
  const isActive = (path: string) => {
    if (path.includes('?')) {
      // El item define un query string especifico: comparar exacto
      return currentFullPath === path;
    }
    // El item no define query string: solo marcar activo si pathname coincide
    // Y el query actual esta vacio (asi Bandeja Global y Casos Cerrados son exclusivos).
    return location.pathname === path && location.search === '';
  };

  // Estilos dinámicos basados en el tema
  const styles = {
    sidebar: {
      backgroundColor: theme === 'dark' ? '#0f172a' : 'rgb(15, 23, 42)',
      borderColor: theme === 'dark' ? 'rgba(200, 21, 27, 0.2)' : 'rgba(148, 163, 184, 0.2)'
    },
    main: {
      backgroundColor: theme === 'dark' ? '#0f172a' : '#ffffff'
    },
    header: {
      backgroundColor: theme === 'dark' ? '#1e293b' : 'rgb(15, 23, 42)'
    }
  };

  // Función para mostrar el sidebar (solo desktop)
  const showSidebar = () => {
    if (isMobile) return; // No usar hover en móvil
    if (hideTimeoutRef.current) {
      clearTimeout(hideTimeoutRef.current);
      hideTimeoutRef.current = null;
    }
    setSidebarVisible(true);
  };

  // Función para ocultar el sidebar con delay (solo desktop)
  const hideSidebar = () => {
    if (isMobile) return; // No usar hover en móvil
    if (hideTimeoutRef.current) {
      clearTimeout(hideTimeoutRef.current);
    }
    hideTimeoutRef.current = setTimeout(() => {
      setSidebarVisible(false);
      hideTimeoutRef.current = null;
    }, 1500); // 1.5 segundos de delay
  };

  // Detectar si es móvil
  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768);
    };
    
    checkMobile();
    window.addEventListener('resize', checkMobile);
    
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // Limpiar timeout al desmontar
  useEffect(() => {
    return () => {
      if (hideTimeoutRef.current) {
        clearTimeout(hideTimeoutRef.current);
      }
    };
  }, []);

  // Toggle del menú móvil
  const toggleMobileMenu = () => {
    setMobileMenuOpen(!mobileMenuOpen);
  };

  // Cerrar menú móvil al hacer clic en un enlace
  const handleNavClick = (path: string) => {
    navigate(path);
    if (isMobile) {
      setMobileMenuOpen(false);
    }
  };

  return (
    <div className="flex relative" style={{ minHeight: '100vh' }}>
      {/* Área de detección de hover en el borde izquierdo (solo desktop) */}
      {!isMobile && (
        <div
          className="fixed left-0 top-0 h-full z-20"
          style={{
            width: '20px',
            backgroundColor: 'transparent'
          }}
          onMouseEnter={showSidebar}
          onMouseLeave={hideSidebar}
        />
      )}

      {/* Overlay oscuro para móvil cuando el menú está abierto */}
      {isMobile && mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-black z-40 transition-opacity duration-300"
          style={{
            opacity: 0.5,
          }}
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside 
        ref={sidebarRef}
        className="text-white flex flex-col fixed h-full z-50 transition-all duration-300 ease-in-out"
        style={{
          width: isMobile 
            ? (mobileMenuOpen ? '256px' : '0px')
            : (sidebarVisible ? '256px' : '0px'),
          backgroundColor: styles.sidebar.backgroundColor,
          overflowY: (isMobile ? mobileMenuOpen : sidebarVisible) ? 'auto' : 'hidden',
          overflowX: 'hidden',
          borderRight: (isMobile ? mobileMenuOpen : sidebarVisible) ? `1px solid ${styles.sidebar.borderColor}` : 'none',
          opacity: (isMobile ? mobileMenuOpen : sidebarVisible) ? 1 : 0,
          pointerEvents: (isMobile ? mobileMenuOpen : sidebarVisible) ? 'auto' : 'none',
          transform: isMobile 
            ? (mobileMenuOpen ? 'translateX(0)' : 'translateX(-100%)')
            : 'none'
        }}
        onMouseEnter={!isMobile ? showSidebar : undefined}
        onMouseLeave={!isMobile ? hideSidebar : undefined}
      >
        <div 
          className="p-6 border-b flex-shrink-0 flex flex-col items-center" 
          style={{
            borderColor: 'rgba(255, 255, 255, 0.08)',
            minWidth: '256px',
            opacity: (isMobile ? mobileMenuOpen : sidebarVisible) ? 1 : 0,
            transition: 'opacity 0.2s ease-in-out'
          }}
        >
          <img 
            src="https://static.wixstatic.com/media/98a19d_504d5e7478054d2484448813ac235267~mv2.png/v1/fill/w_192,h_176,al_c,q_85,usm_0.66_1.00_0.01,enc_avif,quality_auto/red256.png"
            alt="INTELFON Logo"
            className="w-16 h-16 object-contain"
            style={{
              filter: 'drop-shadow(0 4px 12px rgba(200, 21, 27, 0.3))',
            }}
          />
          <p className="text-xs text-slate-300 mt-2 uppercase tracking-widest font-semibold">Gestión de Casos</p>
        </div>
        
        <nav 
          className="flex-1 mt-6 px-4 space-y-2 overflow-y-auto"
          style={{
            minWidth: '256px',
            opacity: (isMobile ? mobileMenuOpen : sidebarVisible) ? 1 : 0,
            transition: 'opacity 0.2s ease-in-out'
          }}
        >
          {filteredNavItems.map((item, index) => {
            const active = isActive(item.path);
            const Icon = item.icon;
            const prevItem = index > 0 ? filteredNavItems[index - 1] : null;
            const showSeparator = prevItem && 
              (prevItem.roles.length !== item.roles.length || 
               !prevItem.roles.some(r => item.roles.includes(r)));
            
            return (
              <React.Fragment key={item.name}>
                {showSeparator && (
                  <div className="my-3 h-px" style={{backgroundColor: 'rgba(148, 163, 184, 0.12)'}} />
                )}
                <button
                  onClick={() => handleNavClick(item.path)}
                  className="flex items-center w-full px-3 py-2 text-xs font-medium rounded-lg transition-all duration-200 relative"
                  style={active ? {
                    background: 'linear-gradient(135deg, var(--color-brand-red), var(--color-accent-red))',
                    color: '#ffffff',
                    borderLeft: '3px solid rgba(255, 255, 255, 0.5)',
                    boxShadow: '0 4px 12px rgba(200, 21, 27, 0.3)',
                  } : {
                    color: '#cbd5e1',
                    backgroundColor: 'transparent',
                  }}
                  onMouseEnter={(e) => {
                    if (!active) {
                      e.currentTarget.style.backgroundColor = 'rgba(30, 41, 59, 0.4)';
                      e.currentTarget.style.color = '#94a3b8';
                      const icon = e.currentTarget.querySelector('svg');
                      if (icon) icon.style.color = '#94a3b8';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!active) {
                      e.currentTarget.style.backgroundColor = 'transparent';
                      e.currentTarget.style.color = '#cbd5e1';
                      const icon = e.currentTarget.querySelector('svg');
                      if (icon) icon.style.color = '#64748b';
                    }
                  }}
                >
                  <Icon 
                    className="w-5 h-5 mr-3 transition-colors duration-200" 
                    style={{
                      color: active ? '#ffffff' : '#64748b'
                    }}
                  />
                  {item.name}
                </button>
              </React.Fragment>
            );
          })}
        </nav>

        <div 
          className="p-4 border-t flex-shrink-0 transition-colors duration-200" 
          style={{
            borderColor: 'rgba(148, 163, 184, 0.15)',
            backgroundColor: 'rgba(15, 23, 42, 0.3)',
            minWidth: '256px',
            opacity: (isMobile ? mobileMenuOpen : sidebarVisible) ? 1 : 0,
            transition: 'opacity 0.2s ease-in-out'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = 'rgba(15, 23, 42, 0.5)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = 'rgba(15, 23, 42, 0.3)';
          }}
        >
          <div 
            className="flex items-center mb-4 px-3 py-2.5 rounded-lg transition-all duration-200 cursor-default"
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = 'rgba(30, 41, 59, 0.3)';
              const img = e.currentTarget.querySelector('img');
              if (img) {
                img.style.borderColor = 'rgba(148, 163, 184, 0.6)';
                img.style.boxShadow = '0 2px 12px rgba(148, 163, 184, 0.2)';
              }
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
              const img = e.currentTarget.querySelector('img');
              if (img) {
                img.style.borderColor = 'rgba(148, 163, 184, 0.4)';
                img.style.boxShadow = '0 2px 8px rgba(0, 0, 0, 0.2)';
              }
            }}
          >
            <img 
              src={user?.avatar} 
              alt={user?.name} 
              className="w-10 h-10 rounded-full transition-all duration-200"
              style={{
                border: '2px solid rgba(148, 163, 184, 0.4)',
                boxShadow: '0 2px 8px rgba(0, 0, 0, 0.2)'
              }}
            />
            <div className="ml-3 overflow-hidden">
              <p className="text-xs font-medium truncate" style={{color: '#ffffff'}}>{user?.name}</p>
              <p className="text-[9px] truncate uppercase font-bold tracking-tighter" style={{color: '#cbd5e1'}}>
                {user?.role}
              </p>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="flex items-center w-full px-3 py-2 text-xs font-medium rounded-lg transition-all duration-200"
            style={{
              color: '#94a3b8',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = 'rgba(200, 21, 27, 0.15)';
              e.currentTarget.style.color = '#f87171';
              const icon = e.currentTarget.querySelector('svg');
              if (icon) icon.style.color = '#f87171';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
              e.currentTarget.style.color = '#94a3b8';
              const icon = e.currentTarget.querySelector('svg');
              if (icon) icon.style.color = '#94a3b8';
            }}
          >
            <LogOut className="w-5 h-5 mr-3 transition-colors duration-200" />
            Cerrar Sesión
          </button>
        </div>
      </aside>

      <main
        className="flex-1 transition-all duration-300 ease-in-out"
          style={{
          display: 'flex',
          flexDirection: 'column',
          minHeight: '100vh',
          padding: '1.5rem',
          backgroundColor: styles.main.backgroundColor,
          marginLeft: isMobile ? '0px' : (sidebarVisible ? '256px' : '0px'),
          overflowX: 'hidden'
        }}
      >
        <header className="flex-shrink-0 mb-6 px-6 py-3 -mx-6" style={{backgroundColor: styles.header.backgroundColor, marginTop: '-1.5rem'}}>
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              {/* Botón de menú hamburguesa para móvil */}
              {isMobile && (
                <button
                  onClick={toggleMobileMenu}
                  className="p-2 rounded-lg transition-all duration-200"
                  style={{
                    color: '#ffffff',
                    backgroundColor: 'rgba(255, 255, 255, 0.1)'
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.2)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.1)';
                  }}
                >
                  {mobileMenuOpen ? (
                    <X className="w-6 h-6" />
                  ) : (
                    <Menu className="w-6 h-6" />
                  )}
                </button>
              )}
              <div>
                <h2 className="text-lg font-black" style={{color: '#ffffff'}}>
            {getPageTitle()}
          </h2>
                <p className="text-xs" style={{color: '#94a3b8'}}>{getRoleName(user?.role)}</p>
              </div>
            </div>
          </div>
          
          {(() => {
            // Buscar la última actualización de cualquier vista
            const bandejaUpdate = localStorage.getItem('bandeja_last_update');
            const gestionAgentesUpdate = localStorage.getItem('gestion_agentes_last_update');
            
            // Obtener la más reciente
            let lastUpdateStr = null;
            if (bandejaUpdate && gestionAgentesUpdate) {
              const bandejaDate = new Date(bandejaUpdate);
              const gestionDate = new Date(gestionAgentesUpdate);
              lastUpdateStr = bandejaDate > gestionDate ? bandejaUpdate : gestionAgentesUpdate;
            } else if (bandejaUpdate) {
              lastUpdateStr = bandejaUpdate;
            } else if (gestionAgentesUpdate) {
              lastUpdateStr = gestionAgentesUpdate;
            }
            
            if (lastUpdateStr) {
              const lastUpdate = new Date(lastUpdateStr);
              return (
                <div className="text-xs absolute bottom-2 right-4" style={{color: '#64748b'}}>
                  Última actualización: {lastUpdate.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}
                </div>
              );
            }
            return null;
          })()}
        </header>

        {/* FilterBar Global - persistente en localStorage, visible en todas las vistas */}
        <div className="flex-shrink-0 mb-4 px-2">
          <FilterBar
            isAdminGlobal={user?.role === 'ADMIN_GLOBAL'}
            paisFilter={paisFilterLocal}
            setPaisFilter={handleSetPaisFilter}
            mesFilter={mesFilterLocal}
            setMesFilter={handleSetMesFilter}
            yearFilter={yearFilterLocal}
            setYearFilter={handleSetYearFilter}
            fechaInicio={fechaInicioLocal}
            fechaFin={fechaFinLocal}
            setFechaInicio={handleSetFechaInicio}
            setFechaFin={handleSetFechaFin}
            theme={theme}
            onApply={handleApplyFilters}
          />
        </div>

        <div style={{ flex: '1 1 auto', overflowY: 'auto', overflowX: 'hidden', minHeight: 0 }}>
          {children}
        </div>
      </main>

      {/* Botón flotante de cambio de tema */}
      <button
        onClick={toggleTheme}
        className="fixed bottom-6 right-6 w-14 h-14 rounded-full shadow-2xl flex items-center justify-center transition-all hover:scale-110 active:scale-95"
        style={{
          backgroundColor: theme === 'dark' ? '#1e293b' : '#ffffff',
          border: '2px solid rgba(148, 163, 184, 0.2)',
          color: theme === 'dark' ? '#f1f5f9' : '#0f172a',
          zIndex: 9999,
          boxShadow: '0 10px 40px rgba(0, 0, 0, 0.15)',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.boxShadow = '0 15px 50px rgba(0, 0, 0, 0.25)';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.boxShadow = '0 10px 40px rgba(0, 0, 0, 0.15)';
        }}
        title={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
      >
        {theme === 'dark' ? (
          <Sun className="w-6 h-6" />
        ) : (
          <Moon className="w-6 h-6" />
        )}
      </button>
    </div>
  );
};

export default Layout;
