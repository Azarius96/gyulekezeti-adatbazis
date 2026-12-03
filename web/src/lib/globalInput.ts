/**
 * Az egész alkalmazásra érvényes beviteli szokások (egyszer, a belépési pontban kell telepíteni):
 *
 * 1. Az egérgörgő (és a touchpad-görgetés) NEM írja át a számmezők értékét. Böngészőben a fókuszban lévő
 *    `<input type="number">` görgetésre léptet (pl. az anyakönyvek évszáma), ami a lap görgetésekor véletlenül elállítja
 *    az adatot. Megoldás: görgetéskor a fókuszban lévő számmező elveszti a fókuszt, így az oldal görög tovább.
 *
 * 2. Az Enter a mezőkben mentést indít, ott is, ahol nincs <form>. Ha a mező <form>-ban van, a böngésző maga küld;
 *    egyébként a legközelebbi olyan szülőblokk "Mentés / Rögzítés / Hozzáadás" gombját nyomjuk meg, amelyikben
 *    PONTOSAN egy ilyen (engedélyezett) gomb van. Keresőmezőknél, szövegterületeknél, legördülőknél és ahol a mező
 *    maga kezeli az Entert (preventDefault), nem történik semmi. Kikapcsolás egy mezőn: data-no-enter-save.
 */
const MENTES_GOMB = /^(Mentés|Rögzítés|Hozzáadás|Hozzáadom|Lakcím mentése|Jelszó beállítása)(?!\s*(\.\.\.|…|PDF|fájl|készítése|feltöltése|visszaállítása|törlése|bezárása))/i;
const KIHAGYOTT_TIPUS = new Set(["checkbox", "radio", "file", "button", "submit", "reset", "search", "range", "color", "image"]);

function lathato(el: HTMLElement): boolean {
  return el.offsetParent !== null || getComputedStyle(el).position === "fixed";
}

function mentesGomb(mezo: HTMLInputElement): HTMLButtonElement | null {
  let szulo: HTMLElement | null = mezo.parentElement;
  for (let szint = 0; szulo && szint < 8 && szulo !== document.body; szint++, szulo = szulo.parentElement) {
    const tag = szulo.tagName;
    if (tag === "NAV" || tag === "MAIN" || tag === "HEADER") return null;
    const talalat = Array.from(szulo.querySelectorAll<HTMLButtonElement>("button")).filter(
      (b) => !b.closest("[data-no-enter-save]") && MENTES_GOMB.test((b.textContent ?? "").trim()) && lathato(b),
    );
    if (talalat.length === 0) continue;
    // Pontosan egy mentés-gomb: az egyértelmű. Több: nem találgatunk.
    if (talalat.length === 1 && !talalat[0].disabled) return talalat[0];
    return null;
  }
  return null;
}

export function telepitsGlobalisBevitel(): void {
  document.addEventListener(
    "wheel",
    () => {
      const aktiv = document.activeElement;
      if (aktiv instanceof HTMLInputElement && aktiv.type === "number") aktiv.blur();
    },
    { passive: true },
  );

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.defaultPrevented || e.isComposing || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    const mezo = e.target;
    if (!(mezo instanceof HTMLInputElement) || KIHAGYOTT_TIPUS.has(mezo.type) || mezo.form || mezo.readOnly || mezo.disabled) return;
    if (mezo.hasAttribute("data-no-enter-save") || mezo.closest("[data-no-enter-save]")) return;
    if (mezo.getAttribute("role") === "combobox" || mezo.hasAttribute("aria-autocomplete") || mezo.getAttribute("list")) return;
    if (/keres|szűr|szur/i.test(mezo.placeholder)) return;
    const gomb = mentesGomb(mezo);
    if (!gomb) return;
    e.preventDefault();
    gomb.click();
  });
}
