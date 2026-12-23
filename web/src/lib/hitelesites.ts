/**
 * Pecsét és aláírás a nyomtatványokon. A sablonok csak megjelölik azokat a helyeket, ahol az eredeti Excel kéri:
 *   data-pecset            – ide kerülhet a gyülekezet pecsétje ("kicsi": lábléc „PH”)
 *   data-alair="lelkesz"   – a lelkipásztor aláírássora
 *   data-alair="keszito"   – a „Készítette” sor (csak ha a felhasználó bejelölte)
 *   data-nev               – a sorra nyomtatott név; ha nem a bejelentkezett felhasználóé, az aláírás nem kerül rá
 *   data-vonalban / data-cellaban – szövegsorban, illetve táblázatcellában lévő hely
 * A képek a szövegre rányomva jelennek meg, az elrendezést (és a lapozást) nem módosítják.
 */

export interface Hitelesites {
  pecset: string | null;
  alairas: string | null;
  keszito: boolean;
  /** a bejelentkezett felhasználó neve */
  nev: string;
}

let aktiv: Hitelesites | null = null;

export function beallitHitelesites(h: Hitelesites | null) {
  aktiv = h;
}

/** Nevek összevetése ékezetek és kis-/nagybetű nélkül ("Szabo Laszlo" = "Szabó László"). */
export const nevKulcs = (nev: string) => nev.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();

export const HITELESITES_CSS = `
  [data-alair], [data-pecset] { position: relative; }
  [data-vonalban] { display: inline-block; min-width: 40mm; }
  .h-kep { position: absolute; pointer-events: none; mix-blend-mode: multiply; margin: 0; padding: 0; border: 0; object-fit: contain; transform: translateX(-50%); left: 50%; }
  .h-alairas { bottom: 100%; margin-bottom: -3mm; height: 12mm; max-width: 44mm; }
  .h-pecset { bottom: -4mm; width: 30mm; height: 30mm; }
  [data-alair="lelkesz"] > .h-pecset { left: 84%; }
  /* a „P.H.” a lap bal szélén áll: a pecsét tőle jobbra kerül, hogy ne lógjon le a lapról */
  [data-pecset=""]:not([data-alair]) > .h-pecset { left: 9mm; transform: none; bottom: -2mm; }
  [data-vonalban] > .h-alairas { bottom: 0; margin: 0; height: 9mm; }
  /* élőlábban (a lap alján) a kép nem lóghat a sor alá, különben üres lap keletkezne */
  [data-pecset="kicsi"] > .h-pecset { bottom: 0; width: 18mm; height: 18mm; }
  [data-cellaban] { height: 0; }
  [data-cellaban] > .h-alairas { top: 0; bottom: auto; margin: 0; height: 8mm; }
  [data-cellaban] > .h-pecset { top: -7mm; bottom: auto; left: 88%; width: 22mm; height: 22mm; }
`;

function kep(src: string, osztaly: string) {
  const k = document.createElement("img");
  k.src = src;
  k.alt = "";
  k.className = `h-kep ${osztaly}`;
  return k;
}

/** A kért pecsétet és aláírást a megjelölt helyekre teszi (nyomtatás előtt, a dokumentum gyökerén). */
export function hitelesit(gyoker: ParentNode) {
  const h = aktiv;
  if (!h) return;
  if (h.alairas) {
    for (const el of gyoker.querySelectorAll<HTMLElement>("[data-alair]")) {
      if (el.dataset.alair === "keszito" && !h.keszito) continue;
      const nev = el.dataset.nev?.trim();
      if (nev && nevKulcs(nev) !== nevKulcs(h.nev)) continue;
      el.appendChild(kep(h.alairas, "h-alairas"));
    }
  }
  if (h.pecset) for (const el of gyoker.querySelectorAll("[data-pecset]")) el.appendChild(kep(h.pecset, "h-pecset"));
}
