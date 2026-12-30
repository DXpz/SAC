
export type Role = 'AGENTE' | 'SUPERVISOR' | 'GERENTE' | 'ADMIN' | 'ADMINISTRADOR' | 'ADMIN_GLOBAL';

export enum CaseStatus {
  NUEVO = 'Nuevo',
  PRIMER_CONTACTO = 'Primer Contacto',
  EN_PROCESO = 'En Proceso',
  PENDIENTE_CLIENTE = 'Pendiente Cliente',
  ESCALADO = 'Escalado',
  RESUELTO = 'Resuelto',
  CERRADO = 'Cerrado'
}

export enum Channel {
  EMAIL = 'Email',
  WHATSAPP = 'WhatsApp',
  TELEFONO = 'Teléfono',
  WEB = 'Web',
  REDES_SOCIALES = 'Redes Sociales',
  CLIENTE_PRESENCIAL = 'Cliente presencial'
}

export enum NotificationChannel {
  EMAIL = 'Email',
  WHATSAPP = 'WhatsApp',
  AMBOS = 'Ambos'
}

export interface User {
  id: string;
  name: string;
  email?: string;
  role: Role;
  avatar?: string;
  pais?: string;
}

export interface KPI {
  totalCases: number;
  slaCompliance: number | null;
  csatScore: number | null;
}

export interface Cliente {
  CardCode: string;
  CardName: string;
  estado: string;
  Email?: string;
  Telefono?: string;
  Pais?: string;
}

export interface Categoria {
  idCategoria: string;
  nombre: string;
  slaDias: number;
  diasAlertaSupervisor: number;
  diasAlertaGerente: number;
  activa: boolean;
  descripcion?: string;
}

export interface Agente {
  idAgente?: string;
  id_agente?: string;
  id?: string;
  nombre: string;
  email: string;
  estado: 'Activo' | 'Inactivo' | 'Vacaciones' | 'ACTIVO' | 'INACTIVO' | 'VACACIONES';
  ordenRoundRobin?: number;
  ultimoCasoAsignado?: string;
  casosActivos?: number;
  casos_asignados?: number;
  pais?: string;
}

// ==================================================
// MODELO DE HISTORIAL DEL CASO
// ==================================================
export type TipoEventoHistorial = "CREADO" | "CAMBIO_ESTADO";
export type AutorRol = "sistema" | "agente" | "supervisor";

export interface HistorialEntry {
  tipo_evento: TipoEventoHistorial;
  estado_anterior?: string;
  estado_nuevo?: string;
  justificacion: string;
  autor_nombre: string;
  autor_rol: AutorRol;
  fecha: string;
}

export interface CaseTransition {
  row_number?: number;
  estado_origen: string;
  estado_destino: string;
  permitido?: boolean;
  [key: string]: any; // Para campos adicionales que pueda retornar el webhook
}

export interface EstadoFinal {
  row_number?: number;
  id: string;
  nombre: string;
  descripcion?: string;
  orden?: number;
  estado_final: boolean;
  [key: string]: any; // Para campos adicionales que pueda retornar el webhook
}

export interface Case {
  id: string;
  ticketNumber: string;
  clientId: string;
  clientName: string;
  category: string;
  origin: string;
  subject: string;
  description: string;
  status: CaseStatus | string;
  priority: 'Baja' | 'Media' | 'Alta';
  agentId: string;
  agentName: string;
  createdAt: string;
  pais?: string;
  slaExpired: boolean;
  slaDeadline?: string; // Fecha final del SLA que viene del webhook
  fechaFinSla?: string; // Fecha límite SLA directamente del backend
  fechaCreacionFormateada?: string; // Fecha formateada en timezone local desde backend
  slaDias?: number; // Días SLA de la categoría (viene del backend)
  creador?: string; // Quien creó el caso (del primer evento del historial)
  diasRestantes?: number; // Días hábiles restantes para SLA
  businessHoursRemaining?: number;
  history?: HistorialEntry[] | any[]; // Compatibilidad con formato anterior
  historial?: HistorialEntry[]; // Formato nuevo oficial
  clientEmail?: string;
  clientPhone?: string;
  emailNotificacion?: string;
  // Extended metadata for supervisor/alert views
  diasAbierto: number;
  agenteAsignado: Agente;
  categoria: Categoria;
  cliente: Cliente;
  // Transiciones permitidas para este caso (viene de case.query)
  transiciones?: CaseTransition[];
  // Estados finales disponibles (viene de case.query)
  estadosFinales?: EstadoFinal[];
  // Modelos de equipos asociados al caso (categorías como Ingreso a Taller).
  modelosEquipos?: { modelo: string; cantidad: number }[];
  // Reapertura: true si el caso fue reabierto al menos una vez.
  reaperturado?: boolean;
  // Workflow al que pertenece el caso: "main" (default) o "mso"
  workflowType?: string;
  // FIX 2026-09-22: adjuntos vigentes del caso (viene del backend).
  // Permite mostrar el icono de clip en BandejaCasos y alimentar el modal.
  documentos?: Adjunto[];
}

// Adjunto de un caso. Mapea la tabla caso_documentos del backend.
export interface Adjunto {
  id: number;
  caso_id: string;
  estado: string;
  filename: string;
  storage_path?: string;
  storage_filename?: string;
  mime_type: string;
  size_bytes?: number;
  size_stored?: number;
  compressed?: boolean;
  version?: number;
  is_current?: boolean;
  uploaded_by?: string;
  uploaded_by_nombre?: string;
  created_at?: string;
}

// Mantener Caso para compatibilidad con componentes existentes
export type Caso = Case;
export const UserRole = {
  AGENTE_SAC: 'AGENTE' as Role,
  SUPERVISOR: 'SUPERVISOR' as Role,
  GERENTE: 'GERENTE' as Role,
  ADMIN: 'ADMIN' as Role,
  ADMINISTRADOR: 'ADMINISTRADOR' as Role
};
