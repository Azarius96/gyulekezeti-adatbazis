import type { IncomingHttpHeaders } from "node:http";

/**
 * MÁS WEBHELYRŐL INDÍTOTT KÉRÉSEK (CSRF) ELLENI VÉDELEM
 * ======================================================
 * A bejelentkezési süti `sameSite: lax`, de ez csak a más "webhelyről" (site) jövő kérést állítja meg. Az sslip.io nincs a
 * nyilvános utótaglistán, ezért bármelyik másik *.sslip.io oldal ugyanannak a webhelynek számít, és a böngésző elküldené a
 * sütit pl. egy fájlfeltöltő (multipart) űrlappal - amelyhez nem kell CORS-engedély.
 *
 * A Sec-Fetch-Site fejlécet a böngésző maga tölti ki, az oldal nem írhatja felül. Az alkalmazás saját felülete
 * ("same-origin", a Cloudflare-proxyn át is) és a nem böngésző kliensek (nincs fejléc) változatlanul működnek.
 */
export function idegenOldalrol(method: string, headers: IncomingHttpHeaders, engedettEredetek: string[]): boolean {
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return false;
  const honnan = headers["sec-fetch-site"];
  if (honnan !== "cross-site" && honnan !== "same-site") return false;
  return !(typeof headers.origin === "string" && engedettEredetek.includes(headers.origin));
}
