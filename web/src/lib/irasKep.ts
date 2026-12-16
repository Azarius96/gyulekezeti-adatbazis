import { api } from "./api";

/** A szerver korlátai (ld. server/src/lib/logoCheck.ts). */
const MAX_PX = 512;
const MAX_KARAKTER = 98_000;

/** Ennél világosabb képpont a papír (teljesen átlátszó), ennél sötétebb a tinta (teljesen fedő); között átmenet. */
const PAPIR = 232;
const TINTA = 170;

function betolt(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const hiba = () => reject(new Error("A kép nem olvasható (PNG, JPEG vagy WebP legyen)"));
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

/**
 * Szkennelt vagy lefotózott pecsétből/aláírásból átlátszó hátterű, körbevágott képet készít, hogy az iraton
 * a szövegre és egymásra is rányomható legyen.
 */
export async function irasKepFeldolgoz(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error("PNG, JPEG vagy WebP képet töltsön fel (szkennelt PDF-ből előbb mentse ki képként)");
  if (file.size > 15 * 1024 * 1024) throw new Error("A kép túl nagy (legfeljebb 15 MB)");
  const img = await betolt(file);
  const arany = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
  const nagy = document.createElement("canvas");
  nagy.width = Math.max(1, Math.round(img.naturalWidth * arany));
  nagy.height = Math.max(1, Math.round(img.naturalHeight * arany));
  const ctx = nagy.getContext("2d")!;
  ctx.drawImage(img, 0, 0, nagy.width, nagy.height);
  const kep = ctx.getImageData(0, 0, nagy.width, nagy.height);
  const d = kep.data;
  let x0 = nagy.width, y0 = nagy.height, x1 = -1, y1 = -1;
  for (let i = 0; i < d.length; i += 4) {
    // a kék tintának a vörös összetevője alacsony, ezért a legsötétebb csatorna számít
    const sotet = Math.min(d[i], d[i + 1], d[i + 2]);
    const alfa = Math.round(Math.max(0, Math.min(1, (PAPIR - sotet) / (PAPIR - TINTA))) * d[i + 3]);
    d[i + 3] = alfa;
    if (alfa > 60) {
      const x = (i / 4) % nagy.width;
      const y = Math.floor(i / 4 / nagy.width);
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) throw new Error("A képen nem látszik sem pecsét, sem aláírás");
  ctx.putImageData(kep, 0, 0);
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  for (const max of [MAX_PX, 420, 340, 260, 200]) {
    const k = Math.min(1, max / Math.max(w, h));
    const kicsi = document.createElement("canvas");
    kicsi.width = Math.max(1, Math.round(w * k));
    kicsi.height = Math.max(1, Math.round(h * k));
    kicsi.getContext("2d")!.drawImage(nagy, x0, y0, w, h, 0, 0, kicsi.width, kicsi.height);
    let adat = kicsi.toDataURL("image/webp", 0.85);
    if (!adat.startsWith("data:image/webp")) adat = kicsi.toDataURL("image/png");
    if (adat.length <= MAX_KARAKTER) return adat;
  }
  throw new Error("A képet nem sikerült elég kicsire tömöríteni");
}

/** Csak szigorúan ellenőrzött raszteres data URL jelenik meg. */
const BIZTONSAGOS = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
export async function irasKepLetolt(url: string): Promise<string | null> {
  try {
    const { adat } = await api.get<{ adat: string | null }>(url);
    return adat && BIZTONSAGOS.test(adat) ? adat : null;
  } catch {
    return null;
  }
}
