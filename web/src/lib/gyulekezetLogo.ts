import { useEffect, useState } from "react";
import { api } from "./api";
import { cimsor, type GyulekezetCimAdatok } from "./gyulekezetCim";

/** A feltöltött logó legnagyobb oldala képpontban (a kliens ennyire méretezi át; nyomtatásban ~2 cm-en 300+ dpi). */
export const LOGO_MAX_PX = 256;
/** A tárolt kép célmérete bájtban (a szerver felső korlátja ~110 KB). */
const LOGO_CEL_BAJT = 60_000;

function kepBetolt(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("A kép nem olvasható (PNG, JPEG vagy WebP legyen)")); };
    img.src = url;
  });
}

/** Átméretezi a képet (max. LOGO_MAX_PX, fehér háttéren), WebP-be (ha a böngésző tudja, különben JPEG-be) tömöríti. */
export async function logoFeldolgoz(file: File): Promise<string> {
  const img = await kepBetolt(file);
  let adat = "";
  for (const max of [LOGO_MAX_PX, 192, 128]) {
    const arany = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * arany));
    const h = Math.max(1, Math.round(img.naturalHeight * arany));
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

const BARNA = "#6b3a16";
const ARANY = "#d9972b";
const ZOLD = "#5b7f1f";

function buzaKalasz(x: number, tukor: boolean): string {
  const d = tukor ? -1 : 1;
  const szemek = [0, 1, 2, 3, 4].map((i) => {
    const y = 62 - i * 8;
    return `<ellipse cx="${x - 3.2 * d}" cy="${y}" rx="2.8" ry="5" transform="rotate(${-25 * d} ${x - 3.2 * d} ${y})" fill="${ARANY}"/><ellipse cx="${x + 3.2 * d}" cy="${y - 3}" rx="2.8" ry="5" transform="rotate(${25 * d} ${x + 3.2 * d} ${y - 3})" fill="${ARANY}"/>`;
  }).join("");
  return `<path d="M${x} 86 L${x} 24" stroke="${ZOLD}" stroke-width="1.6" fill="none"/>${szemek}<ellipse cx="${x}" cy="20" rx="2.8" ry="5" fill="${ARANY}"/>`;
}

const KERESZT = `<rect x="47" y="16" width="6" height="36" rx="1" fill="${BARNA}"/><rect x="38" y="26" width="24" height="6" rx="1" fill="${BARNA}"/>`;
const KONYV = `<path d="M22 68 Q36 62 50 69 L50 84 Q36 77 22 83 Z" fill="#fff8e6" stroke="${BARNA}" stroke-width="2.2" stroke-linejoin="round"/><path d="M78 68 Q64 62 50 69 L50 84 Q64 77 78 83 Z" fill="#fff8e6" stroke="${BARNA}" stroke-width="2.2" stroke-linejoin="round"/><path d="M28 72 Q36 69 44 73 M28 77 Q36 74 44 78 M72 72 Q64 69 56 73 M72 77 Q64 74 56 78" stroke="${ARANY}" stroke-width="1.2" fill="none"/>`;

/** Az alapértelmezett jelkép (SVG): a gyülekezet nevéhez illő motívummal (búza, fenyő, vár), egyébként kereszt és nyitott könyv. */
export function alapLogoSvg(nev: string): string {
  const n = nev.toLowerCase();
  let jel: string;
  if (n.includes("búzás") || n.includes("buzas")) {
    jel = `${buzaKalasz(22, false)}${buzaKalasz(78, true)}${KERESZT}${KONYV}`;
  } else if (n.includes("karácsony") || n.includes("karacsony")) {
    jel = `<rect x="47" y="76" width="6" height="10" fill="${BARNA}"/>` +
      [[44, 70, 40], [34, 52, 30], [26, 36, 20]].map(([y, w], i) => `<polygon points="${50 - w / 2 - (i === 0 ? 8 : 0)},${i === 0 ? 78 : y + 14} ${50 + w / 2 + (i === 0 ? 8 : 0)},${i === 0 ? 78 : y + 14} 50,${y - 14}" fill="${ZOLD}"/>`).join("") +
      `<rect x="48.5" y="8" width="3" height="14" rx="0.8" fill="${ARANY}"/><rect x="44" y="12" width="12" height="3" rx="0.8" fill="${ARANY}"/>`;
  } else if (n.includes("vár") || n.includes("var")) {
    jel = `<path d="M30 84 L30 40 L36 40 L36 34 L42 34 L42 40 L46 40 L46 34 L54 34 L54 40 L58 40 L58 34 L64 34 L64 40 L70 40 L70 84 Z" fill="${BARNA}"/><path d="M44 84 L44 66 A6 6 0 0 1 56 66 L56 84 Z" fill="#fff"/><rect x="48.5" y="10" width="3" height="22" rx="0.8" fill="${ARANY}"/><rect x="43" y="16" width="14" height="3" rx="0.8" fill="${ARANY}"/>`;
  } else {
    jel = `${KERESZT}${KONYV}`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${jel}</svg>`;
}

export const svgDataUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** A gyülekezet logója: a feltöltött, ennek hiányában a névhez illő alapértelmezett jelkép (data URL). `sajat` jelzi, hogy feltöltött-e. */
export function useGyulekezetLogo(gyulekezetId: string | undefined, nev: string | undefined, frissites = 0) {
  const [adat, setAdat] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (!gyulekezetId) return;
    let aktiv = true;
    api.get<{ adat: string | null }>(`/api/gyulekezetek/${gyulekezetId}/logo`)
      .then((r) => aktiv && setAdat(r.adat))
      .catch(() => aktiv && setAdat(null));
    return () => { aktiv = false; };
  }, [gyulekezetId, frissites]);
  return { sajat: !!adat, betoltve: adat !== undefined, url: adat || svgDataUrl(alapLogoSvg(nev ?? "")) };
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
  .lh .hu { text-align: left; } .lh .ro { text-align: right; }
  .lh .nev { font-size: 12.5px; font-weight: bold; letter-spacing: .2px; color: #000; }
  .lh .em { font-style: italic; color: #444; }
  .lh img { height: 17mm; width: 17mm; object-fit: contain; display: block; }
  .lh .also { margin-top: 4px; padding-top: 3px; border-top: .5px solid #999; text-align: center; font-size: 9.5px; color: #333; }
`;

/** Kétnyelvű hivatalos levélfejléc: bal oldalt a magyar, jobb oldalt a román adatok, középen a logó; alatta az adószám. */
export function fejlecHtml(g: FejlecAdatok | null, logoUrl: string): string {
  if (!g) return "";
  const blokk = (nyelv: "hu" | "ro") => {
    const nev = nyelv === "hu" ? g.nev : g.nevRo?.trim() ?? "";
    const em = nyelv === "hu" ? g.egyhazmegye?.nev : g.egyhazmegye?.nevRo;
    const vanRo = !!(g.nevRo?.trim() || g.cimRo?.trim() || g.telepulesRo?.trim());
    const cim = nyelv === "ro" && !vanRo ? "" : cimsor(g, nyelv) ?? (nyelv === "hu" ? g.publicAddress ?? "" : "");
    return { nev, em: em ?? "", cim, van: nyelv === "hu" ? !!(nev || cim) : vanRo };
  };
  const hu = blokk("hu");
  const ro = blokk("ro");
  const html = (b: ReturnType<typeof blokk>, osztaly: string) =>
    `<div class="${osztaly}">${b.nev ? `<div class="nev">${esc(b.nev)}</div>` : ""}${b.em ? `<div class="em">${esc(b.em)}</div>` : ""}${b.cim ? `<div>${esc(b.cim)}</div>` : ""}</div>`;
  const logo = `<img src="${logoUrl}" alt="">`;
  const sor = ro.van
    ? `<div class="sor">${html(hu, "hu")}${logo}${html(ro, "ro")}</div>`
    : `<div class="sor egy">${logo}${html(hu, "hu")}</div>`;
  const also = g.codFiscal ? `Adószám / Cod fiscal (C.U.I.): ${g.codFiscal}` : "";
  return `<div class="lh">${sor}${also ? `<div class="also">${esc(also)}</div>` : ""}</div>`;
}
