/**
 * Feltöltött logó szigorú ellenőrzése. A kép soha nem kerül értelmezésre a szerveren (nincs kép-dekódoló
 * függőség), de a tárolt adatnak bizonyítottan PNG/JPEG/WebP rasztergrafikának kell lennie: SVG, HTML,
 * script és más tartalom (polyglot) nem kerülhet be. A kliens ugyanezt az SVG-mentes, kis méretű
 * formátumot állítja elő; itt a szerver a saját oldalán is érvényesíti.
 */
export const LOGO_MAX_KARAKTER = 100_000; // data URL hossza (~73 KB kép)
export const LOGO_MAX_PX = 512;

const DATA_URL = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

export type LogoEredmeny = { ok: true; mime: string; szelesseg: number; magassag: number; bajt: number } | { ok: false; hiba: string };

function png(b: Buffer): { w: number; h: number } | null {
  if (b.length < 33 || !b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return null;
  if (b.toString("ascii", 12, 16) !== "IHDR") return null;
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

function jpeg(b: Buffer): { w: number; h: number } | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    if (marker === 0xff) { i++; continue; }
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
    }
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { i += 2; continue; }
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}

function webp(b: Buffer): { w: number; h: number } | null {
  if (b.length < 30 || b.toString("ascii", 0, 4) !== "RIFF" || b.toString("ascii", 8, 12) !== "WEBP") return null;
  if (b.readUInt32LE(4) + 8 !== b.length) return null; // a RIFF-méretnek pontosan egyeznie kell: nincs mögé fűzött tartalom
  const tipus = b.toString("ascii", 12, 16);
  if (tipus === "VP8 ") return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
  if (tipus === "VP8L") {
    const bits = b.readUInt32LE(21);
    return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (tipus === "VP8X") return { w: (b.readUIntLE(24, 3) + 1), h: (b.readUIntLE(27, 3) + 1) };
  return null;
}

export function logoEllenoriz(adat: string): LogoEredmeny {
  if (adat.length > LOGO_MAX_KARAKTER) return { ok: false, hiba: "A logó túl nagy (legfeljebb ~70 KB)" };
  const m = DATA_URL.exec(adat);
  if (!m) return { ok: false, hiba: "A logó PNG, JPEG vagy WebP kép legyen" };
  const [, mime, b64] = m;
  const bytes = Buffer.from(b64, "base64");
  const meret = mime === "png" ? png(bytes) : mime === "jpeg" ? jpeg(bytes) : webp(bytes);
  if (!meret) return { ok: false, hiba: "A fájl tartalma nem egyezik a megadott képformátummal" };
  if (meret.w < 1 || meret.h < 1 || meret.w > LOGO_MAX_PX || meret.h > LOGO_MAX_PX) {
    return { ok: false, hiba: `A logó legfeljebb ${LOGO_MAX_PX}×${LOGO_MAX_PX} képpont lehet` };
  }
  return { ok: true, mime, szelesseg: meret.w, magassag: meret.h, bajt: bytes.length };
}
