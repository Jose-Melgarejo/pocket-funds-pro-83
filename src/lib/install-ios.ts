export type NavegadorIos = "safari" | "otro" | "dentro_de_app";

/**
 * Qué navegador de iPhone/iPad se está usando, o null si no es iOS.
 * iPadOS se presenta como "Macintosh": se distingue por la pantalla táctil.
 */
export function navegadorIos(userAgent: string, maxTouchPoints: number): NavegadorIos | null {
  const esIos =
    /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  if (!esIos) return null;
  // Navegadores internos de otras apps: no ofrecen "Agregar a inicio".
  if (/Instagram|FBAN|FBAV|FB_IAB|Line\/|TikTok|musical_ly|LinkedInApp|Snapchat/i.test(userAgent)) {
    return "dentro_de_app";
  }
  if (/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|DuckDuckGo|GSA\//.test(userAgent)) return "otro";
  // El Safari real siempre informa "Version/x Safari/x"; una vista web interna, no.
  return /Version\/.*Safari\//.test(userAgent) ? "safari" : "dentro_de_app";
}
