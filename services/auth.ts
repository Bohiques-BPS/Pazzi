import { api } from './api';
import type { User, UserRole } from '../types';

export interface AuthResponse {
  user: User;
  token: string;
  refreshToken: string;
}

/** Respuesta del login cuando falta el segundo paso. */
export interface TwoFactorChallenge {
  twoFactorRequired: true;
  challengeToken: string;
}

export interface InvitationInfo {
  email: string;
  name: string;
  lastName: string;
  expiresAt: string;
  /** Rol de la cuenta invitada: las de cliente (portal) no piden PIN de caja. */
  role?: string;
}

export const authService = {
  login: (email: string, password: string) =>
    api.post<AuthResponse | TwoFactorChallenge>('/auth/login', { email, password }),

  /** Colaborador en varios negocios: cambia el negocio activo (token nuevo). */
  switchStore: (storeOwnerId: string) =>
    api.post<{ user: User; token: string }>('/auth/switch-store', { storeOwnerId }),

  verifyTwoFactor: (challengeToken: string, code: string) =>
    api.post<AuthResponse>('/auth/2fa/verify', { challengeToken, code }),

  twoFactorStatus: () => api.get<{ enabled: boolean; recoveryCodesLeft: number }>('/auth/2fa/status'),
  twoFactorSetup: (password: string) => api.post<{ secret: string; otpauthUri: string }>('/auth/2fa/setup', { password }),
  twoFactorEnable: (code: string) => api.post<{ recoveryCodes: string[] }>('/auth/2fa/enable', { code }),
  twoFactorDisable: (password: string, code: string) => api.post('/auth/2fa/disable', { password, code }),
  twoFactorRegenerate: (password: string, code: string) => api.post<{ recoveryCodes: string[] }>('/auth/2fa/recovery-codes', { password, code }),

  register: (data: { email: string; password: string; name: string; lastName: string; role?: UserRole; phone?: string; companyName?: string }) =>
    api.post<AuthResponse>('/auth/register', data),

  refresh: (refreshToken: string) =>
    api.post<AuthResponse>('/auth/refresh', { refreshToken }, { skipAuthRefresh: true }),

  logout: () => api.post<{ message: string }>('/auth/logout'),

  me: () => api.get<User>('/auth/verify'),

  /** Heartbeat: marca al usuario como activo (para la bitácora de accesos). */
  ping: () => api.post<{ ok: boolean }>('/auth/ping', {}),

  updatePassword: (currentPassword: string, newPassword: string) =>
    api.post<{ message: string }>('/auth/update-password', { currentPassword, newPassword }),

  /** Cambia el correo del usuario autenticado (requiere contraseña actual). Devuelve el usuario actualizado. */
  updateEmail: (currentPassword: string, newEmail: string) =>
    api.post<User>('/auth/update-email', { currentPassword, newEmail }),

  verifyPin: (pin: string) => api.post<{ valid: boolean }>('/auth/verify-pin', { pin }),

  /** Establece/cambia el PIN de 4 dígitos del usuario (exige su contraseña actual). */
  updatePin: (currentPassword: string, pin: string) =>
    api.post<{ message: string }>('/auth/update-pin', { currentPassword, pin }),

  /** Verifica la contraseña del usuario autenticado sin emitir nuevos tokens ni crear sesión. */
  verifyPassword: (password: string) =>
    api.post<{ valid: boolean }>('/auth/verify-password', { password }),

  verifySupervisorPin: (pin: string) =>
    api.post<{ valid: true; manager: { id: string; name: string; lastName: string; email: string } }>(
      '/auth/verify-supervisor-pin',
      { pin }
    ),

  getInvitation: (token: string) =>
    api.get<InvitationInfo>(`/auth/invitation/${encodeURIComponent(token)}`),

  activate: (token: string, password: string, pin?: string) =>
    api.post<AuthResponse>('/auth/activate', { token, password, ...(pin ? { pin } : {}) }),

  resendInvitation: (employeeId: string) =>
    api.post<{ message: string; expiresAt: string; emailSent?: boolean; activationLink?: string }>('/auth/resend-invitation', { employeeId }),

  forgotPassword: (email: string) =>
    api.post<{ message: string }>('/auth/forgot-password', { email }),

  resetPassword: (token: string, password: string) =>
    // Con verificación en dos pasos no entrega sesión: `requiresLogin` y sin tokens.
    api.post<Partial<AuthResponse> & { requiresLogin?: boolean }>('/auth/reset-password', { token, password }),

  updateAlertSettings: (settings: Record<string, unknown>) =>
    api.put<{ message: string }>('/auth/alert-settings', settings),

  /** Activa/desactiva el Modo Emergencia (huracán) de toda la tienda. Devuelve el usuario actualizado. */
  toggleEmergencyOrder: () => api.post<User>('/auth/emergency-order/toggle', {}),
};
