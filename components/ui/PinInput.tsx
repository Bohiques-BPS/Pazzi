import React from 'react';

/**
 * Campo para PIN de empleado/supervisor.
 *
 * NO usa type="password": con un campo de contraseña el navegador cree que es un inicio de sesión,
 * rellena el campo de texto anterior (p. ej. "Motivo") con el correo guardado y ofrece guardar el PIN.
 * Es un campo de texto que se ve con puntos (-webkit-text-security) y con autocompletado apagado.
 */
export const PinInput = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
    ({ style, ...props }, ref) => (
        <input
            ref={ref}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            data-lpignore="true"
            data-1p-ignore="true"
            data-form-type="other"
            {...props}
            style={{ WebkitTextSecurity: 'disc', ...style } as React.CSSProperties}
        />
    ),
);
PinInput.displayName = 'PinInput';
