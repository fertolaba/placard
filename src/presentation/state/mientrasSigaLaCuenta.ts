import { container } from '../../core/di/container';

/** Avisa si deja de ser la cuenta con sesión, mientras dure algo largo. */
export function mientrasSigaLaCuenta(cuenta: string | null, alCambiar?: () => void) {
  let otraCuenta = false;
  const dejarDeEscuchar = container.getSession.subscribe((user) => {
    if ((user?.id ?? null) === cuenta) return;
    otraCuenta = true;
    alCambiar?.();
  });
  return { otraCuenta: () => otraCuenta, dejarDeEscuchar };
}
