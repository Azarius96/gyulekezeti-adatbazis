// A valódi kliens IP-címének meghatározása - erre épül a kérésszám-korlátozás (rate limit).
//
// Két útvonalon érkezhet kérés:
//   1. böngésző -> Traefik (Coolify) -> ez a konténer
//   2. böngésző -> Cloudflare Pages proxy (cf-proxy/_worker.js) -> Traefik -> ez a konténer
//
// Az X-Forwarded-For elejét a kliens írja, ezért abban nem bízunk: csak a közvetlen, belső hálózati
// kapcsolatnak (Traefik) hisszük el az általa hozzáfűzött utolsó címet. A 2. útvonalon ez a Cloudflare
// címe lenne, ezért ott a proxy külön fejlécben adja át a látogató címét, a közös titokkal (PROXY_SECRET)
// igazolva, hogy a fejléc tényleg tőle származik.
import { createHash, timingSafeEqual } from "node:crypto";
import { BlockList, isIP } from "node:net";
import type { IncomingHttpHeaders } from "node:http";

const belsoHalo = new BlockList();
belsoHalo.addSubnet("127.0.0.0", 8, "ipv4");
belsoHalo.addSubnet("10.0.0.0", 8, "ipv4");
belsoHalo.addSubnet("172.16.0.0", 12, "ipv4");
belsoHalo.addSubnet("192.168.0.0", 16, "ipv4");
belsoHalo.addAddress("::1", "ipv6");
belsoHalo.addSubnet("fc00::", 7, "ipv6");

/** Fastify `trustProxy`: kizárólag egyetlen ugrást fogad el, azt is csak belső hálózati címtől. */
export function megbizhatoProxy(cim: string, ugras: number): boolean {
  const csalad = isIP(cim);
  return ugras === 0 && csalad !== 0 && belsoHalo.check(cim, csalad === 6 ? "ipv6" : "ipv4");
}

const lenyomat = (s: string) => createHash("sha256").update(s).digest();

/**
 * Ha a kérés igazoltan a Cloudflare proxytól jött, a látogató címét teszi az X-Forwarded-For helyére,
 * így a `req.ip` (és vele a rate limit) látogatónként külön számol. Titok nélkül nem csinál semmit.
 */
export function proxyKliensIp(headers: IncomingHttpHeaders, titok: string | undefined): void {
  const kapottTitok = headers["x-proxy-titok"];
  const kliensIp = headers["x-proxy-kliens-ip"];
  if (!titok || typeof kapottTitok !== "string" || typeof kliensIp !== "string" || !isIP(kliensIp)) return;
  if (!timingSafeEqual(lenyomat(kapottTitok), lenyomat(titok))) return;
  headers["x-forwarded-for"] = kliensIp;
}
