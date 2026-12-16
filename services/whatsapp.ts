import { api } from './api';
import type { MetaSignupConfig, MetaSignupResult } from '../utils/metaSignup';

export interface WhatsappConfig {
  enabled: boolean;
  phoneNumberId: string;
  verifyToken: string;
  wabaId: string;
  displayNumber: string;
  graphVersion: string;
  hasAccessToken: boolean;
  accessTokenMasked: string;
  webhookUrl?: string;
  /** Datos para abrir la ventana de Meta; null = conexión con botón aún no disponible. */
  signup?: MetaSignupConfig | null;
  connectedVia?: 'embedded' | null;
  coexistence?: boolean;
  verifiedName?: string;
  tokenExpiresAt?: string | null;
  connectedAt?: string | null;
  disconnectedAt?: string | null;
  disconnectReason?: string | null;
  historyStatus?: 'requested' | 'importing' | 'done' | 'declined' | 'failed' | 'error' | null;
  historyProgress?: number | null;
}

export interface WhatsappActionResult { ok: boolean; message: string }

export interface WhatsappConfigInput {
  enabled?: boolean;
  phoneNumberId?: string;
  /** Solo se manda si el gerente escribió uno nuevo; vacío = conservar el actual. */
  accessToken?: string;
  verifyToken?: string;
  wabaId?: string;
  displayNumber?: string;
  graphVersion?: string;
}

export const whatsappService = {
  /** Configuración de la tienda (token enmascarado). Requiere permiso de gerente. */
  getConfig: () => api.get<WhatsappConfig>('/whatsapp/config'),
  /** Crea/actualiza la configuración. Requiere permiso de gerente. */
  updateConfig: (data: WhatsappConfigInput) => api.put<WhatsappConfig>('/whatsapp/config', data),
  /** Conexión con botón: manda el código de la ventana de Meta. */
  connect: (data: MetaSignupResult) => api.post<{ ok: boolean; history: WhatsappActionResult | null }>('/whatsapp/connect', data),
  disconnect: () => api.post<{ ok: boolean }>('/whatsapp/disconnect', {}),
  syncHistory: () => api.post<WhatsappActionResult>('/whatsapp/sync-history', {}),
  /** Comprueba con Meta que la conexión guardada funciona de verdad. */
  test: () => api.post<WhatsappActionResult>('/whatsapp/test', {}),
  /** ¿La tienda tiene WhatsApp activo? (para mostrar el toggle en el chat). */
  getEnabled: () => api.get<{ enabled: boolean }>('/whatsapp/enabled'),
};
