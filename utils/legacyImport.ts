/**
 * Ayudas para importar archivos del sistema anterior (Excel/CSV).
 *
 * El `coerce` del ImportModal no entiende la "S" sola de "Sí": su lista es
 * ['1','true','si','sí','yes','x','verdadero'], así que una columna "Activo: S/N" entraría
 * entera como `false` y dejaría a todos los clientes inactivos. Por eso las columnas S/N
 * necesitan este `transform`.
 */

/** "S"/"N" del sistema anterior, "true"/"false", 1/0. undefined si la columna viene vacía. */
export const legacyBool = (raw: any): boolean | undefined => {
    const v = String(raw ?? '').trim().toLowerCase();
    if (!v) return undefined;
    if (['s', 'si', 'sí', 'y', 'yes', 'true', '1', 'x', 'verdadero', 'activo'].includes(v)) return true;
    if (['n', 'no', 'false', '0', 'falso', 'inactivo'].includes(v)) return false;
    return undefined;
};
