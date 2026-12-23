/**
 * A hivatalos Excel-fájlokból bekerülő sablonok megtisztítása: szerzői / gépnév metaadatok, a helyi és felhős elérési
 * utak, valamint a képletek gyorsítótárazott értékei nem kerülnek a tárolóba.
 */
import { Munkafuzet } from "./xlsx.js";

const CORE =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"></cp:coreProperties>';

export function metaadatTisztit(mf: Munkafuzet) {
  if (mf.resz("docProps/core.xml")) mf.reszIr("docProps/core.xml", CORE);
  mf.reszTorol("docProps/custom.xml");
  const app = mf.resz("docProps/app.xml");
  if (app) mf.reszIr("docProps/app.xml", app.replace(/<(Company|Manager|HyperlinkBase)>[\s\S]*?<\/\1>|<(Company|Manager|HyperlinkBase)\s*\/>/g, ""));
  const tipusok = mf.resz("[Content_Types].xml")!;
  mf.reszIr("[Content_Types].xml", tipusok.replace(/<Override\b[^>]*PartName="\/docProps\/custom\.xml"[^>]*\/>/, ""));
  const rootRels = mf.resz("_rels/.rels")!;
  mf.reszIr("_rels/.rels", rootRels.replace(/<Relationship\b[^>]*Target="docProps\/custom\.xml"[^>]*\/>/, ""));

  const wb = mf.resz("xl/workbook.xml")!;
  mf.reszIr(
    "xl/workbook.xml",
    wb
      .replace(/<mc:AlternateContent\b[^>]*>(?:(?!<\/mc:AlternateContent>)[\s\S])*?x15ac:absPath[\s\S]*?<\/mc:AlternateContent>/g, "")
      .replace(/<x15ac:absPath\b[^>]*\/>/g, "")
      .replace(/<fileSharing\b[^>]*\/>/g, ""),
  );

  // külső hivatkozás: csak a relatív fájlnév maradjon (az abszolút OneDrive / meghajtó elérési út nem)
  for (const nev of mf.reszNevek()) {
    if (/^xl\/externalLinks\/externalLink\d+\.xml$/.test(nev)) {
      mf.reszIr(nev, mf.resz(nev)!.replace(/<xxl21:alternateUrls>[\s\S]*?<\/xxl21:alternateUrls>/g, ""));
    }
    if (/^xl\/externalLinks\/_rels\/.*\.rels$/.test(nev)) {
      mf.reszIr(nev, mf.resz(nev)!.replace(/<Relationship\b[^>]*Target="(?:https?:|file:|[A-Za-z]:|\/)[^"]*"[^>]*\/>/g, ""));
    }
  }
}

/**
 * A KITÖLTÖTT munkanaplóból üres sablon: a naplólapok és az Adatlap minden kézzel beírt értéke törlődik (a képletek
 * maradnak), a felszabadult közös szövegek kikerülnek a fájlból. A nyomtatóbeállítások bináris részei is kimaradnak.
 */
export function munkanaploUrit(mf: Munkafuzet) {
  const nyitott = mf.nyitottStilusok();
  for (const nev of ["Szolgalati_alkalmak", "Katekezis", "Csaladlatogatas", "Adatlap"]) {
    const lap = mf.lap(nev);
    for (const c of lap.allandok()) if (nyitott.has(c.stilus)) lap.urit(c.ref);
  }
  mf.kozosSzovegekRitkitasa();
  nyomtatoBeallitasTorles(mf);
}

export function nyomtatoBeallitasTorles(mf: Munkafuzet) {
  for (const nev of mf.reszNevek()) {
    if (/^xl\/printerSettings\//.test(nev)) mf.reszTorol(nev);
    else if (/^xl\/worksheets\/_rels\//.test(nev)) {
      const rels = mf.resz(nev)!;
      const idk = [...rels.matchAll(/<Relationship\b[^>]*Id="([^"]+)"[^>]*printerSettings[^>]*\/>/g)].map((m) => m[1]);
      if (!idk.length) continue;
      mf.reszIr(nev, rels.replace(/<Relationship\b[^>]*printerSettings[^>]*\/>/g, ""));
      const lap = nev.replace("_rels/", "").replace(/\.rels$/, "");
      let xml = mf.resz(lap)!;
      for (const id of idk) xml = xml.replace(new RegExp(`(<pageSetup\\b[^>]*?)\\sr:id="${id}"`), "$1");
      mf.reszIr(lap, xml);
    }
  }
}
