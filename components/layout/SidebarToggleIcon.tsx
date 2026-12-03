import React from 'react';

/** Ícono del botón que oculta/muestra el sidebar: un panel con chevron que apunta
 *  a la derecha cuando está oculto (mostrar) y a la izquierda cuando está visible (ocultar). */
export const SidebarToggleIcon: React.FC<{ collapsed?: boolean; className?: string }> = ({ collapsed, className }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <line x1="9" y1="4" x2="9" y2="20" />
    {collapsed
      ? <polyline points="13,9 16,12 13,15" />
      : <polyline points="16,9 13,12 16,15" />}
  </svg>
);
