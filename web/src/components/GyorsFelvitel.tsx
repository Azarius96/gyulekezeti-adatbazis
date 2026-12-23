import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { IconBook, IconInbox, IconLedger, IconNotebook, IconPlus, IconWallet } from "./icons";

interface Muvelet {
  cim: string;
  ikon: typeof IconPlus;
  szin: "kek" | "zold" | "sarga";
  ut: string;
  /** az oldal megnyitása után ide kerül a kurzor, illetve ezt a gombot nyomjuk meg */
  cel: string;
  kattint?: boolean;
}

const MUVELETEK: Muvelet[] = [
  { cim: "Befizetés", ikon: IconWallet, szin: "zold", ut: "/haztartasok", cel: ".eszkozsav-kereso input" },
  { cim: "Bevétel vagy kiadás", ikon: IconLedger, szin: "zold", ut: "/konyveles?ful=konyv", cel: '[data-gyors="tetelek"]', kattint: true },
  { cim: "Szolgálati alkalom", ikon: IconNotebook, szin: "sarga", ut: "/munkanaplo?ful=istentisztelet", cel: "main form.kv-urlap [data-elso]" },
  { cim: "Iktatás", ikon: IconInbox, szin: "sarga", ut: "/iktato?ful=konyv", cel: "main form.kv-urlap [data-elso]" },
  { cim: "Új személy", ikon: IconBook, szin: "kek", ut: "/haztartasok", cel: '[data-gyors="uj-szemely"]', kattint: true },
];

/**
 * Vár, amíg a céloldal eleme megjelenik (a lap és az adatok betöltése után), majd ráteszi a kurzort vagy megnyomja.
 * `regi`: a most még látható oldal azonos kinézetű eleme, abba nem szabad beletenni a kurzort.
 */
function celbaVisz(cel: string, kattint: boolean | undefined, regi: Element | null) {
  const hatarido = Date.now() + 5000;
  const probal = () => {
    const el = document.querySelector<HTMLElement>(cel);
    if (!el || el === regi) {
      if (Date.now() < hatarido) window.setTimeout(probal, 60);
      return;
    }
    if (kattint) {
      // a már nyitott űrlapot nem csukjuk be újra
      if (el.getAttribute("aria-expanded") !== "true") el.click();
    } else {
      el.focus();
      if (el instanceof HTMLInputElement) el.select();
    }
  };
  window.setTimeout(probal, 60);
}

/** Szöveges mezőben az N betű; szám- és dátummezőben (ahová betű úgysem írható) viszont gyorsbillentyű. */
const beirasbanVan = (e: EventTarget | null) =>
  e instanceof HTMLElement &&
  (e.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(e.tagName)) &&
  !(e instanceof HTMLInputElement && (e.inputMode === "decimal" || e.inputMode === "numeric"));

/** Egy helyről indítható minden gyakori felvitel: gombbal vagy az N billentyűvel, utána a sorszámával. */
export function GyorsFelvitel({ utak, valasztva }: { utak: string[]; valasztva?: () => void }) {
  // csak az jelenik meg, amihez a menüben is hozzáférés van
  const muveletek = useMemo(() => MUVELETEK.filter((m) => utak.includes(m.ut.split("?")[0])), [utak]);
  const [nyitva, setNyitva] = useState(false);
  const navigate = useNavigate();
  const listaRef = useRef<HTMLDivElement>(null);
  const gombRef = useRef<HTMLButtonElement>(null);

  const indit = useCallback(
    (m: Muvelet) => {
      setNyitva(false);
      valasztva?.();
      const regi = window.location.pathname === m.ut.split("?")[0] ? null : document.querySelector(m.cel);
      navigate(m.ut);
      celbaVisz(m.cel, m.kattint, regi);
    },
    [navigate, valasztva],
  );

  useEffect(() => {
    function le(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!nyitva) {
        if ((e.key === "n" || e.key === "N") && !beirasbanVan(e.target) && !document.querySelector('[role="dialog"]')) {
          e.preventDefault();
          setNyitva(true);
        }
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setNyitva(false);
        gombRef.current?.focus();
        return;
      }
      const n = Number(e.key);
      if (n >= 1 && n <= muveletek.length) {
        e.preventDefault();
        indit(muveletek[n - 1]);
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const elemek = [...(listaRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
        const most = elemek.indexOf(document.activeElement as HTMLButtonElement);
        elemek[(most + (e.key === "ArrowDown" ? 1 : -1) + elemek.length) % elemek.length]?.focus();
      }
    }
    window.addEventListener("keydown", le);
    return () => window.removeEventListener("keydown", le);
  }, [nyitva, indit, muveletek]);

  useEffect(() => {
    if (nyitva) listaRef.current?.querySelector("button")?.focus();
  }, [nyitva]);

  return (
    <div className="gyf" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setNyitva(false)}>
      <button ref={gombRef} type="button" className="btn gyf-gomb" aria-haspopup="menu" aria-expanded={nyitva} onClick={() => setNyitva((v) => !v)}>
        <IconPlus style={{ width: 20, height: 20 }} />
        <span>Új felvitel</span>
        <kbd>N</kbd>
      </button>
      {nyitva && (
        <div ref={listaRef} className="gyf-lista" role="menu">
          {muveletek.map((m, i) => {
            const Ikon = m.ikon;
            return (
              // az egérrel kattintás ne vegye el előbb a fókuszt (Safariban a gomb nem kap fókuszt, a lista bezárulna)
              <button key={m.cim} type="button" role="menuitem" className="gyf-elem" onMouseDown={(e) => e.preventDefault()} onClick={() => indit(m)}>
                <span className={`nav-ikon nav-ikon--${m.szin}`}>
                  <Ikon style={{ width: 17, height: 17 }} />
                </span>
                <span>{m.cim}</span>
                <kbd>{i + 1}</kbd>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
