/**
 * Minimális ZIP olvasó / író (tárolt és deflate tömörítés) - az .xlsx fájlok "sebészeti" módosításához és a letöltési
 * csomaghoz. Az ExcelJS oda-vissza írása elveszíti a sablonok védelmét, neveit és megjegyzéseit, ezért a sablonokat
 * fájlszinten (XML-részenként) módosítjuk, minden más rész bájtra változatlan marad.
 */
import { deflateRawSync, inflateRawSync } from "node:zlib";

export interface ZipBejegyzes {
  nev: string;
  adat: Buffer;
}

const CRC_TABLA = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(b: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLA[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function zipOlvas(buf: Buffer): ZipBejegyzes[] {
  let vege = -1;
  for (let i = buf.length - 22; i >= 0 && i >= buf.length - 22 - 65535; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      vege = i;
      break;
    }
  }
  if (vege < 0) throw new Error("Nem ZIP fájl");
  const db = buf.readUInt16LE(vege + 10);
  let p = buf.readUInt32LE(vege + 16);
  const ki: ZipBejegyzes[] = [];
  for (let i = 0; i < db; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("Hibás ZIP könyvtár");
    const modszer = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const tomoritett = buf.readUInt32LE(p + 20);
    const nevHossz = buf.readUInt16LE(p + 28);
    const extraHossz = buf.readUInt16LE(p + 30);
    const megjHossz = buf.readUInt16LE(p + 32);
    const helyi = buf.readUInt32LE(p + 42);
    const nev = buf.toString("utf8", p + 46, p + 46 + nevHossz);
    const eleje = helyi + 30 + buf.readUInt16LE(helyi + 26) + buf.readUInt16LE(helyi + 28);
    const nyers = buf.subarray(eleje, eleje + tomoritett);
    if (modszer !== 0 && modszer !== 8) throw new Error(`Nem támogatott ZIP tömörítés: ${modszer}`);
    const adat = modszer === 8 ? inflateRawSync(nyers) : Buffer.from(nyers);
    if (crc32(adat) !== crc) throw new Error(`Sérült ZIP bejegyzés: ${nev}`);
    ki.push({ nev, adat });
    p += 46 + nevHossz + extraHossz + megjHossz;
  }
  return ki;
}

export function zipIr(bejegyzesek: ZipBejegyzes[], mikor: Date = new Date()): Buffer {
  const dosIdo = ((mikor.getHours() << 11) | (mikor.getMinutes() << 5) | (mikor.getSeconds() >> 1)) & 0xffff;
  const dosNap = (((Math.max(mikor.getFullYear(), 1980) - 1980) << 9) | ((mikor.getMonth() + 1) << 5) | mikor.getDate()) & 0xffff;
  const darabok: Buffer[] = [];
  const konyvtar: Buffer[] = [];
  let hely = 0;
  for (const b of bejegyzesek) {
    const nev = Buffer.from(b.nev, "utf8");
    const tomor = deflateRawSync(b.adat, { level: 6 });
    const tarolt = tomor.length >= b.adat.length;
    const adat = tarolt ? b.adat : tomor;
    const crc = crc32(b.adat);
    const fej = Buffer.alloc(30);
    fej.writeUInt32LE(0x04034b50, 0);
    fej.writeUInt16LE(20, 4);
    fej.writeUInt16LE(0x0800, 6); // UTF-8 fájlnevek
    fej.writeUInt16LE(tarolt ? 0 : 8, 8);
    fej.writeUInt16LE(dosIdo, 10);
    fej.writeUInt16LE(dosNap, 12);
    fej.writeUInt32LE(crc, 14);
    fej.writeUInt32LE(adat.length, 18);
    fej.writeUInt32LE(b.adat.length, 22);
    fej.writeUInt16LE(nev.length, 26);
    darabok.push(fej, nev, adat);
    const k = Buffer.alloc(46);
    k.writeUInt32LE(0x02014b50, 0);
    k.writeUInt16LE(20, 4);
    k.writeUInt16LE(20, 6);
    k.writeUInt16LE(0x0800, 8);
    k.writeUInt16LE(tarolt ? 0 : 8, 10);
    k.writeUInt16LE(dosIdo, 12);
    k.writeUInt16LE(dosNap, 14);
    k.writeUInt32LE(crc, 16);
    k.writeUInt32LE(adat.length, 20);
    k.writeUInt32LE(b.adat.length, 24);
    k.writeUInt16LE(nev.length, 28);
    k.writeUInt32LE(hely, 42);
    konyvtar.push(k, nev);
    hely += 30 + nev.length + adat.length;
  }
  const kt = Buffer.concat(konyvtar);
  const z = Buffer.alloc(22);
  z.writeUInt32LE(0x06054b50, 0);
  z.writeUInt16LE(bejegyzesek.length, 8);
  z.writeUInt16LE(bejegyzesek.length, 10);
  z.writeUInt32LE(kt.length, 12);
  z.writeUInt32LE(hely, 16);
  return Buffer.concat([...darabok, kt, z]);
}
