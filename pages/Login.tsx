import React, { useState, useRef, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api } from '../services/api';
import { ensureDefaultFilters } from '../services/filterService';
import { LogIn, AlertCircle, ShieldCheck, Mail, Lock, Eye, EyeOff, CheckCircle2 } from 'lucide-react';
import AnimatedBackground from '../components/AnimatedBackground';
import LoadingLogo from '../components/LoadingLogo';

const REMEMBER_KEY = 'sac_login_remember';

const inferRoleFromEmail = (emailValue: string): string | null => {
  const e = (emailValue || '').toLowerCase();
  if (!e.includes('@')) return null;
  // Heuristica: emails que contienen palabras clave suelen pertenecer a roles especificos.
  // Si el usuario usa el remember-me, podemos saltar la pantalla intermedia.
  if (e.includes('supervisor') || e.includes('super') || e.startsWith('cche') || e.startsWith('rramirez')) return 'SUPERVISOR';
  if (e.includes('gerente') || e.includes('gerencia')) return 'GERENTE';
  if (e.includes('admin') || e.includes('gerencia@')) return 'ADMIN';
  return null;
};

const Login: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [emailTouched, setEmailTouched] = useState(false);
  const [passwordTouched, setPasswordTouched] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [showSuccessAnimation, setShowSuccessAnimation] = useState(false);
  const [showErrorAnimation, setShowErrorAnimation] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const navigate = useNavigate();

  // Hidratar email recordado y enfocar password si ya hay email
  useEffect(() => {
    try {
      const remembered = localStorage.getItem(REMEMBER_KEY);
      if (remembered) {
        setEmail(remembered);
        setEmailTouched(true);
      }
    } catch (e) { /* localStorage no disponible */ }
  }, []);

  // Validación de email
  const validateEmail = (emailValue: string): boolean => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(emailValue);
  };

  // Validación de contraseña
  const validatePassword = (passwordValue: string): boolean => {
    return passwordValue.length >= 8;
  };

  // Validar formulario completo
  const isFormValid = (): boolean => {
    return validateEmail(email) && validatePassword(password);
  };

  // Manejar cambio de email
  const handleEmailChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setEmail(value);
    if (emailTouched) {
      if (value && !validateEmail(value)) {
        setEmailError('Formato de correo inválido');
      } else {
        setEmailError('');
      }
    }
  };

  // Manejar blur de email
  const handleEmailBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    setEmailTouched(true);
    if (e.target.value && !validateEmail(e.target.value)) {
      setEmailError('Formato de correo inválido');
    } else {
      setEmailError('');
    }
  };

  // Manejar cambio de contraseña
  const handlePasswordChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setPassword(value);
    if (passwordTouched) {
      if (value && !validatePassword(value)) {
        setPasswordError('La contraseña debe tener al menos 8 caracteres');
      } else {
        setPasswordError('');
      }
    }
  };

  // Manejar blur de contraseña
  const handlePasswordBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    setPasswordTouched(true);
    if (e.target.value && !validatePassword(e.target.value)) {
      setPasswordError('La contraseña debe tener al menos 8 caracteres');
    } else {
      setPasswordError('');
    }
  };

  // Manejar login
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validar antes de enviar
    setEmailTouched(true);
    setPasswordTouched(true);

    if (!validateEmail(email)) {
      setEmailError('Formato de correo inválido');
      return;
    }

    if (!validatePassword(password)) {
      setPasswordError('La contraseña debe tener al menos 8 caracteres');
      return;
    }

    // Prevenir múltiples envíos
    if (isSubmitting || loading) return;

    setIsSubmitting(true);
    setLoading(true);
    setError('');
    setEmailError('');
    setPasswordError('');

    // Pre-fetch del bundle de la ruta destino segun rol inferido.
    // Esto se hace en paralelo con el POST /api/auth/login para que cuando
    // el usuario aterrice en /app/agente o /app/supervisor el codigo ya este
    // en cache del browser.
    const inferredRole = inferRoleFromEmail(email);
    const prefetchMap: Record<string, string> = {
      'AGENTE': '/app/agente',
      'SUPERVISOR': '/app/supervisor',
      'GERENTE': '/app/gerencia',
      'ADMIN': '/app/admin',
    };
    const prefetchPath = inferredRole ? prefetchMap[inferredRole] : null;
    let prefetchStarted = false;
    if (prefetchPath) {
      prefetchStarted = true;
      // Disparamos el prefetch via <link rel="prefetch"> en background.
      // No bloquea ni afecta el flujo de login.
      const link = document.createElement('link');
      link.rel = 'prefetch';
      link.as = 'fetch';
      link.href = prefetchPath;
      document.head.appendChild(link);
    }

    try {
      const user = await api.authenticate(email, password);

      // Inicializar filtros globales por defecto (mes/año actual)
      ensureDefaultFilters();

      // Remember email (para autocompletar la proxima vez)
      if (rememberMe) {
        try { localStorage.setItem(REMEMBER_KEY, email); } catch (e) { /* ignore */ }
      } else {
        try { localStorage.removeItem(REMEMBER_KEY); } catch (e) { /* ignore */ }
      }

      // Mapeo de roles para redirección
      let targetPath = '/app/agente';
      if (user.role === 'SUPERVISOR') targetPath = '/app/supervisor';
      if (user.role === 'GERENTE') targetPath = '/app/gerencia';
      if (user.role === 'ADMIN' || user.role === 'ADMINISTRADOR' || user.role === 'ADMIN_GLOBAL') targetPath = '/app/admin';

      // OPTIMIZACION: navegamos inmediatamente. La animación de éxito se
      // muestra pero NO bloquea la navegación. Antes había un setTimeout(1500)
      // que retrasaba la entrada al sistema 1.5s innecesariamente.
      navigate(targetPath);
    } catch (err: any) {
      const errorMessage = err.message || 'Error de conexión con el servidor corporativo.';

      // Determinar mensaje de error
      let errorText = 'Credenciales incorrectas';
      if (errorMessage.includes('no encontrado') ||
          errorMessage.includes('no está almacenado') ||
          errorMessage.includes('no registrada') ||
          errorMessage.includes('404')) {
        errorText = 'Usuario no encontrado';
      } else if (errorMessage.includes('Credenciales inválidas') ||
          errorMessage.includes('401') ||
          errorMessage.includes('403') ||
          errorMessage.includes('contraseña') ||
          errorMessage.includes('password')) {
        errorText = 'Credenciales incorrectas';
      } else if (errorMessage.includes('desactivada') ||
          errorMessage.includes('inactiva') ||
          errorMessage.includes('deshabilitada')) {
        errorText = 'Cuenta desactivada';
      } else if (errorMessage.includes('Timeout') || errorMessage.includes('tiempo')) {
        errorText = 'Tiempo de espera agotado';
      } else if (errorMessage.includes('conexión') || errorMessage.includes('Error de conexión') || errorMessage.includes('CORS')) {
        errorText = 'Error de conexión';
      } else {
        errorText = 'Error de autenticación';
      }

      setError(errorText);

      // Mostrar animación de error
      setShowErrorAnimation(true);

      // Ocultar animación después de 2s (antes 3.5s, tiempo suficiente para leer)
      setTimeout(() => {
        setShowErrorAnimation(false);
      }, 2000);

      // Animación shake en el formulario
      if (formRef.current) {
        formRef.current.style.animation = 'shake 0.4s ease-in-out';
        setTimeout(() => {
          if (formRef.current) {
            formRef.current.style.animation = '';
          }
        }, 400);
      }
    } finally {
      setLoading(false);
      setIsSubmitting(false);
    }
  };

  // Agregar animación shake al CSS si no existe
  useEffect(() => {
    // Usar un ID único para evitar duplicación de estilos
    const styleId = 'login-animations-styles';

    // Solo agregar si no existe
    if (!document.getElementById(styleId)) {
      const style = document.createElement('style');
      style.id = styleId;
      style.textContent = `
        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          10%, 30%, 50%, 70%, 90% { transform: translateX(-5px); }
          20%, 40%, 60%, 80% { transform: translateX(5px); }
        }
        @keyframes logoFloat {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-10px); }
        }
        @keyframes logoPulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.8; }
        }
      `;
      document.head.appendChild(style);
    }

    // Cleanup: remover estilo solo si fue creado por este componente
    return () => {
      const existingStyle = document.getElementById(styleId);
      if (existingStyle) {
        document.head.removeChild(existingStyle);
      }
    };
  }, []);


  return (
    <div className="min-h-screen flex items-center justify-center px-4 relative overflow-hidden bg-black">
      {/* Fondo dinámico animado */}
      <AnimatedBackground />

      {/* Contenedor del formulario con overlay para legibilidad */}
      <div className="max-w-sm w-full relative z-10">
        <div
          className="rounded-3xl p-6 animate-in zoom-in-95 fade-in"
          style={{
            background: 'rgba(15, 15, 15, 0.85)',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
            border: '1px solid rgba(100, 0, 0, 0.2)',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.8), 0 0 0 1px rgba(200, 21, 27, 0.05)',
          }}
        >
          {/* Logo y Nombre de la Empresa */}
          <div className="text-center mb-8 animate-in fade-in slide-in-from-top">
            <div className="inline-flex items-center justify-center mb-4">
              <img
                src="https://static.wixstatic.com/media/98a19d_504d5e7478054d2484448813ac235267~mv2.png/v1/fill/w_192,h_176,al_c,q_85,usm_0.66_1.00_0.01,enc_avif,quality_auto/red256.png"
                alt="INTELFON Logo"
                className="w-24 h-24 object-contain animate-in scale-in fade-in"
                style={{
                  filter: 'drop-shadow(0 12px 30px rgba(200, 21, 27, 0.25))',
                  animation: 'logoFloat 3s ease-in-out infinite, logoPulse 2s ease-in-out infinite',
                  animationDelay: '0.2s, 0s'
                }}
              />
            </div>
            <p className="text-slate-300 text-sm font-medium leading-relaxed animate-in slide-in-from-bottom fade-in" style={{animationDelay: '100ms', letterSpacing: '0'}}>
              Sistema de Gestión SAC
            </p>
            {/* Indicador de conexión segura */}
            <div className="flex items-center justify-center gap-2 mt-3 text-xs text-slate-400">
              <ShieldCheck className="w-3 h-3 text-green-500" />
              <span>Conexión segura</span>
            </div>
          </div>

          <form ref={formRef} onSubmit={handleLogin} className="space-y-5">

            <div>
              <label className="block text-xs font-medium text-slate-300 tracking-normal mb-2">Correo Institucional</label>
              <div className="relative">
                <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={handleEmailChange}
                  placeholder="ejemplo@intelfon.com"
                  autoComplete="username"
                  className={`w-full pl-12 pr-4 py-4 rounded-2xl border text-white placeholder:text-slate-500 focus:outline-none transition-all font-medium ${
                    emailError ? 'border-red-500' : emailTouched && validateEmail(email) ? 'border-green-500' : 'border-slate-600'
                  }`}
                  style={{
                    background: 'rgba(30, 30, 30, 0.9)',
                  }}
                  onFocus={(e) => {
                    if (!emailError) {
                      e.target.style.borderColor = 'rgba(200, 21, 27, 0.6)';
                      e.target.style.boxShadow = '0 0 0 3px rgba(200, 21, 27, 0.15), 0 0 12px rgba(200, 21, 27, 0.1)';
                    }
                  }}
                  onBlur={(e) => {
                    handleEmailBlur(e);
                    if (!emailError) {
                      e.target.style.borderColor = emailTouched && validateEmail(email) ? 'rgb(34, 197, 94)' : 'rgb(71, 85, 105)';
                      e.target.style.boxShadow = '';
                    }
                  }}
                  aria-invalid={emailError ? 'true' : 'false'}
                  aria-describedby={emailError ? 'email-error' : undefined}
                />
                {emailTouched && validateEmail(email) && !emailError && (
                  <CheckCircle2 className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-green-500" />
                )}
              </div>
              {emailError && (
                <p id="email-error" className="mt-2 text-xs text-red-500 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3" />
                  {emailError}
                </p>
              )}
            </div>

            <div>
              <div className="flex justify-between items-center mb-2">
                <label className="block text-xs font-medium text-slate-300 tracking-normal">Contraseña</label>
                <Link to="/forgot-password" className="text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors">
                  ¿Olvidaste el acceso?
                </Link>
              </div>
              <div className="relative">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={handlePasswordChange}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  className={`w-full pl-12 pr-12 py-4 rounded-2xl border text-white placeholder:text-slate-500 focus:outline-none transition-all font-medium ${
                    passwordError ? 'border-red-500' : passwordTouched && validatePassword(password) ? 'border-green-500' : 'border-slate-600'
                  }`}
                  style={{
                    background: 'rgba(30, 30, 30, 0.9)',
                  }}
                  onFocus={(e) => {
                    if (!passwordError) {
                      e.target.style.borderColor = 'rgba(200, 21, 27, 0.6)';
                      e.target.style.boxShadow = '0 0 0 3px rgba(200, 21, 27, 0.15), 0 0 12px rgba(200, 21, 27, 0.1)';
                    }
                  }}
                  onBlur={(e) => {
                    handlePasswordBlur(e);
                    if (!passwordError) {
                      e.target.style.borderColor = passwordTouched && validatePassword(password) ? 'rgb(34, 197, 94)' : 'rgb(71, 85, 105)';
                      e.target.style.boxShadow = '';
                    }
                  }}
                  aria-invalid={passwordError ? 'true' : 'false'}
                  aria-describedby={passwordError ? 'password-error' : undefined}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 transition-colors focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-2 focus:ring-offset-slate-800 rounded p-1"
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  tabIndex={0}
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
                {passwordTouched && validatePassword(password) && !passwordError && (
                  <CheckCircle2 className="absolute right-12 top-1/2 -translate-y-1/2 w-5 h-5 text-green-500" />
                )}
              </div>
              {passwordError && (
                <p id="password-error" className="mt-2 text-xs text-red-500 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3" />
                  {passwordError}
                </p>
              )}
            </div>

            {/* Remember-me: autocompleta email la proxima vez */}
            <label className="flex items-center gap-2 text-xs text-slate-400 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="w-4 h-4 rounded border-slate-600 bg-slate-800 text-red-600 focus:ring-red-500 focus:ring-offset-slate-800"
              />
              <span>Recordar mi correo en este dispositivo</span>
            </label>

            <button
              type="submit"
              disabled={loading || !isFormValid() || isSubmitting}
              className="w-full text-white font-semibold py-5 rounded-2xl transition-all flex items-center justify-center disabled:cursor-not-allowed"
              style={{
                background: loading || !isFormValid() || isSubmitting
                  ? 'linear-gradient(to right, rgba(100, 100, 100, 0.4), rgba(120, 120, 120, 0.4))'
                  : 'linear-gradient(to right, var(--color-brand-red), var(--color-accent-red))',
                boxShadow: loading || !isFormValid() || isSubmitting
                  ? 'none'
                  : '0 4px 14px rgba(200, 21, 27, 0.3), 0 0 20px rgba(200, 21, 27, 0.15)',
                opacity: loading || !isFormValid() || isSubmitting ? 0.5 : 1,
              }}
              onMouseEnter={(e) => {
                if (!e.currentTarget.disabled && !loading) {
                  e.currentTarget.style.transform = 'translateY(-2px)';
                  e.currentTarget.style.boxShadow = '0 6px 20px rgba(200, 21, 27, 0.4), 0 0 25px rgba(200, 21, 27, 0.2)';
                }
              }}
              onMouseLeave={(e) => {
                if (!e.currentTarget.disabled) {
                  e.currentTarget.style.transform = 'translateY(0)';
                  e.currentTarget.style.boxShadow = loading || !isFormValid() || isSubmitting
                    ? 'none'
                    : '0 4px 14px rgba(200, 21, 27, 0.3), 0 0 20px rgba(200, 21, 27, 0.15)';
                }
              }}
            >
              {loading ? (
                <>
                  <LoadingLogo size="medium" className="mr-2" />
                  <span>Validando...</span>
                </>
              ) : (
                <>
                  Entrar al Sistema
                  <LogIn className="w-4 h-4 ml-3" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>

      {/* Animación de éxito a pantalla completa. Ahora NO bloqueante. */}
      {showSuccessAnimation && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center"
          style={{
            backgroundColor: 'rgba(0, 0, 0, 0.9)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            animation: 'fadeIn 0.3s ease-out'
          }}
        >
          <div
            className="flex flex-col items-center justify-center"
            style={{
              animation: 'scaleInBounce 0.6s cubic-bezier(0.68, -0.55, 0.265, 1.55)'
            }}
          >
            {/* Logo animado */}
            <div
              className="relative mb-6"
              style={{
                animation: 'logoPop 0.6s cubic-bezier(0.68, -0.55, 0.265, 1.55) 0.3s both'
              }}
            >
              <img
                src="https://static.wixstatic.com/media/98a19d_504d5e7478054d2484448813ac235267~mv2.png/v1/fill/w_192,h_176,al_c,q_85,usm_0.66_1.00_0.01,enc_avif,quality_auto/red256.png"
                alt="INTELFON Logo"
                className="w-48 h-48 object-contain"
                style={{
                  filter: 'drop-shadow(0 8px 24px rgba(200, 21, 27, 0.5))',
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Animación de error a pantalla completa */}
      {showErrorAnimation && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center"
          style={{
            backgroundColor: 'rgba(0, 0, 0, 0.9)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            animation: 'fadeIn 0.3s ease-out'
          }}
        >
          <div
            className="flex flex-col items-center justify-center"
            style={{
              animation: 'scaleInBounce 0.6s cubic-bezier(0.68, -0.55, 0.265, 1.55)'
            }}
          >
            {/* Icono de error animado */}
            <div
              className="relative"
              style={{
                animation: 'errorPop 0.6s cubic-bezier(0.68, -0.55, 0.265, 1.55) 0.3s both'
              }}
            >
              <div
                className="w-40 h-40 rounded-full flex items-center justify-center"
                style={{
                  background: 'linear-gradient(135deg, #dc2626, #ef4444)',
                  boxShadow: '0 20px 60px rgba(220, 38, 38, 0.5)'
                }}
              >
                <AlertCircle
                  className="w-20 h-20 text-white"
                  style={{
                    strokeWidth: 2.5
                  }}
                />
              </div>
            </div>

            {/* Mensaje */}
            <h2
              className="text-xl font-bold mt-6"
              style={{
                color: '#ffffff',
                animation: 'fadeInUp 0.5s ease-out 0.4s both'
              }}
            >
              {error || 'Credenciales inválidas'}
            </h2>
          </div>
        </div>
      )}
    </div>
  );
};

export default Login;
