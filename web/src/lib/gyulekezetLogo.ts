import { useEffect, useState } from "react";
import { api } from "./api";
import { cimSorok, type GyulekezetCimAdatok } from "./gyulekezetCim";

/** A feltöltött logó legnagyobb oldala képpontban (a kliens ennyire méretezi át; nyomtatásban ~2 cm-en 300+ dpi). */
export const LOGO_MAX_PX = 256;
/** A tárolt kép célmérete bájtban (a szerver felső korlátja ~110 KB). */
const LOGO_CEL_BAJT = 60_000;

/**
 * A fájlt data: címként tölti be (nem blob:-ként): a szerver tartalombiztonsági szabálya (CSP) a képeknél csak a saját
 * eredetet és a data: címeket engedi, a blob: címet tiltja.
 */
function kepBetolt(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const hiba = () => reject(new Error("A kép nem olvasható (PNG, JPEG, WebP vagy SVG legyen)"));
    const olvaso = new FileReader();
    olvaso.onerror = hiba;
    olvaso.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = hiba;
      img.src = String(olvaso.result);
    };
    olvaso.readAsDataURL(file);
  });
}

/** SVG-nél a rajzolás nagyobb felbontású (vektoros forrás), de a tárolt eredmény ettől még raszterkép. */
const SVG_MAX_PX = 384;

/**
 * Átméretezi a képet (max. LOGO_MAX_PX, fehér háttéren), WebP-be (ha a böngésző tudja, különben JPEG-be) tömöríti.
 * Az SVG a böngészőben kép-ként (nem dokumentumként) töltődik be, ahol nem futhat script és nem töltődik külső erőforrás, majd
 * raszterképpé alakul: a szerverre és az adatbázisba soha nem kerül SVG-kód, így nincs mit "kihasználni".
 */
export async function logoFeldolgoz(file: File): Promise<string> {
  const svg = file.type === "image/svg+xml";
  if (!svg && !/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error("Csak PNG, JPEG, WebP vagy SVG kép tölthető fel");
  if (file.size > (svg ? 2 : 15) * 1024 * 1024) throw new Error(`A kép túl nagy (legfeljebb ${svg ? 2 : 15} MB)`);
  const img = await kepBetolt(file);
  // Méret nélküli SVG-nél (csak viewBox) a böngésző 0-t adhat vissza.
  const szeles = img.naturalWidth || 512;
  const magas = img.naturalHeight || 512;
  let adat = "";
  for (const max of [svg ? SVG_MAX_PX : LOGO_MAX_PX, 256, 192, 128]) {
    const arany = svg ? max / Math.max(szeles, magas) : Math.min(1, max / Math.max(szeles, magas));
    const w = Math.max(1, Math.round(szeles * arany));
    const h = Math.max(1, Math.round(magas * arany));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    adat = canvas.toDataURL("image/webp", 0.88);
    if (!adat.startsWith("data:image/webp")) adat = canvas.toDataURL("image/jpeg", 0.88);
    if (adat.length <= LOGO_CEL_BAJT) break;
  }
  return adat;
}

/** Csak szigorúan ellenőrzött raszteres data URL használható képként (SVG és minden más elutasítva), így a HTML-be ágyazás sem támadható. */
const BIZTONSAGOS_LOGO = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
export const biztonsagosLogo = (v: string | null | undefined): string | null => (v && v.length < 150_000 && BIZTONSAGOS_LOGO.test(v) ? v : null);

/** A gyülekezet feltöltött logója (data URL), vagy null, ha nincs feltöltve. */
export function useGyulekezetLogo(gyulekezetId: string | undefined, frissites = 0) {
  const [adat, setAdat] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (!gyulekezetId) return;
    let aktiv = true;
    api.get<{ adat: string | null }>(`/api/gyulekezetek/${gyulekezetId}/logo`)
      .then((r) => aktiv && setAdat(biztonsagosLogo(r.adat)))
      .catch(() => aktiv && setAdat(null));
    return () => { aktiv = false; };
  }, [gyulekezetId, frissites]);
  return { betoltve: adat !== undefined, url: adat || null };
}

const HTML_ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const esc = (v: string) => v.replace(/[&<>"]/g, (c) => HTML_ESC[c]);

export interface FejlecAdatok extends GyulekezetCimAdatok {
  codFiscal?: string | null;
  egyhazmegye?: { nev: string; nevRo?: string | null } | null;
}

/** A fejléc CSS-e: nyomtatási dokumentumba (iframe) ágyazandó a `fejlecHtml` mellé. */
export const FEJLEC_CSS = `
  .lh { border-bottom: 1.5px solid #5a4a3a; padding-bottom: 5px; margin-bottom: 10px; font-size: 10.5px; line-height: 1.35; color: #222; }
  .lh .sor { display: grid; grid-template-columns: 1fr auto 1fr; gap: 14px; align-items: center; }
  .lh .sor.egy { grid-template-columns: auto 1fr; }
  .lh .sor.ketto { grid-template-columns: 1fr 1fr; } .lh .sor.nincs { grid-template-columns: 1fr; }
  .lh .hu { text-align: left; } .lh .ro { text-align: right; }
  .lh .nev { font-size: 12.5px; font-weight: bold; letter-spacing: .2px; color: #000; }
  .lh .em { font-style: italic; color: #444; }
  .lh img { height: 17mm; width: 17mm; object-fit: contain; display: block; }
  .lh .also { margin-top: 4px; padding-top: 3px; border-top: .5px solid #999; text-align: center; font-size: 9.5px; color: #333; }
`;

/** Kétnyelvű hivatalos levélfejléc: bal oldalt a magyar, jobb oldalt a román adatok, középen a logó; alatta az adószám. */
export function fejlecHtml(g: FejlecAdatok | null, logoUrl: string | null): string {
  if (!g) return "";
  const blokk = (nyelv: "hu" | "ro") => {
    const nev = nyelv === "hu" ? g.nev : g.nevRo?.trim() ?? "";
    const em = nyelv === "hu" ? g.egyhazmegye?.nev : g.egyhazmegye?.nevRo;
    const vanRo = !!(g.nevRo?.trim() || g.cimRo?.trim() || g.telepulesRo?.trim());
    const cimek = nyelv === "ro" && !vanRo ? [] : cimSorok(g, nyelv);
    const cim = cimek.length ? cimek : nyelv === "hu" && g.publicAddress ? [g.publicAddress] : [];
    return { nev, em: em ?? "", cim, van: nyelv === "hu" ? !!(nev || cim.length) : vanRo };
  };
  const hu = blokk("hu");
  const ro = blokk("ro");
  const html = (b: ReturnType<typeof blokk>, osztaly: string) =>
    `<div class="${osztaly}">${b.nev ? `<div class="nev">${esc(b.nev)}</div>` : ""}${b.em ? `<div class="em">${esc(b.em)}</div>` : ""}${b.cim.map((sor) => `<div>${esc(sor)}</div>`).join("")}</div>`;
  const biztonsagos = biztonsagosLogo(logoUrl);
  const logo = biztonsagos ? `<img src="${esc(biztonsagos)}" alt="">` : "";
  const sor = ro.van
    ? `<div class="sor${logo ? "" : " ketto"}">${html(hu, "hu")}${logo}${html(ro, "ro")}</div>`
    : `<div class="sor egy${logo ? "" : " nincs"}">${logo}${html(hu, "hu")}</div>`;
  const also = g.codFiscal ? `Adószám / Cod fiscal (C.U.I.): ${g.codFiscal}` : "";
  return `<div class="lh">${sor}${also ? `<div class="also">${esc(also)}</div>` : ""}</div>`;
}
