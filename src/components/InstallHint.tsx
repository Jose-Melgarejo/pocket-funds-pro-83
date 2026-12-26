import { useEffect, useState, type ReactNode } from "react";
import { Ellipsis, Share, SquarePlus, X } from "lucide-react";
import { navegadorIos, type NavegadorIos } from "@/lib/install-ios";

const DISMISSED_KEY = "install-hint-dismissed";

function isInstalled() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function wasDismissed() {
  try {
    return localStorage.getItem(DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="flex gap-2.5">
      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
        {n}
      </span>
      <span>{children}</span>
    </li>
  );
}

const iconClass = "mx-0.5 inline h-4 w-4 align-text-bottom text-primary";

/**
 * Pasos para instalar la app en iPhone, donde el navegador no ofrece instalarla solo.
 * No aparece en otros dispositivos ni con la app ya instalada.
 * Con `permanent` no se puede cerrar (Perfil).
 */
export function InstallHint({ permanent = false }: { permanent?: boolean }) {
  // Se decide en el navegador: el servidor no conoce el dispositivo.
  const [browser, setBrowser] = useState<NavegadorIos | null>(null);

  useEffect(() => {
    if (isInstalled() || (!permanent && wasDismissed())) return;
    setBrowser(navegadorIos(navigator.userAgent, navigator.maxTouchPoints));
  }, [permanent]);

  if (!browser) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISSED_KEY, "1");
    } catch {
      // Sin almacenamiento disponible se cierra solo por esta vez.
    }
    setBrowser(null);
  };

  return (
    <section
      aria-label="Instalar la app en tu iPhone"
      className="relative rounded-2xl border border-border bg-card p-4 text-sm shadow-sm"
    >
      <h2 className="pr-8 font-semibold">Instalá la app en tu iPhone</h2>
      {!permanent && (
        <button
          type="button"
          onClick={dismiss}
          aria-label="Cerrar aviso"
          className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center text-muted-foreground hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      )}
      {browser === "dentro_de_app" ? (
        <p className="mt-2 text-muted-foreground">
          Desde acá no se puede instalar. Abrí <strong>finanzas.azlab.ar</strong> en Safari y ahí
          vas a ver los pasos.
        </p>
      ) : (
        <ol className="mt-3 space-y-2">
          <Step n={1}>
            Tocá <Share aria-hidden className={iconClass} /> <strong>Compartir</strong>.
            {browser === "safari" && (
              <>
                {" "}
                Si no lo ves, tocá primero{" "}
                <Ellipsis role="img" aria-label="los tres puntos" className={iconClass} />.
              </>
            )}
          </Step>
          <Step n={2}>
            Deslizá hacia abajo y elegí <SquarePlus aria-hidden className={iconClass} />{" "}
            <strong>Agregar a inicio</strong>.
          </Step>
          <Step n={3}>
            Tocá <strong>Agregar</strong>. La primera vez que la abras, ingresá con tu cuenta.
          </Step>
        </ol>
      )}
    </section>
  );
}
