import { Fragment, useEffect, useRef, useState, type ComponentType, type KeyboardEvent, type ReactNode, type SVGProps } from "react";
import { IconAlertTriangle, IconCheck, IconChevronDown, IconChevronRight, IconInfo } from "../icons";

/**
 * A Könyvelés / Iktató / Raktár / Munkanapló oldalak közös, kizárólag megjelenítési elemei (a stílusok az index.css
 * "MODULOK" szakaszában vannak). Minden komponens modulszinten van definiálva: render közben létrehozott komponens
 * minden állapotváltozásnál újra létrejönne, és a beviteli mező elveszítené a fókuszt.
 */

type Ikon = ComponentType<SVGProps<SVGSVGElement>>;
export type Szin = "green" | "orange" | "blue" | "teal" | "red" | "purple" | "indigo" | "pink" | "muted";

/* ------------------------------------------------------------------------------------------------ fülsáv */

export interface FulDef<F extends string = string> {
  id: F;
  cim: string;
  /** Az azonos csoportba tartozó fülek között nincs elválasztó; csoportváltásnál függőleges vonal jelenik meg. */
  csoport?: string;
  /** Szám vagy szöveg a fül címke mellett (pl. hibák száma). */
  jelveny?: number | string | null;
  jelvenyJel?: "veszely" | "ok" | "semleges";
  /** Az aktív fül színe (alapból kék; bevétel = zöld, kiadás = narancs). */
  szin?: "bevetel" | "kiadas";
}

/** Oldalon belüli fülsáv: egy sorban, szükség esetén vízszintesen görgethető (telefonon is), az aktív fül láthatóra csúszik. */
export function TabSav<F extends string>({
  fulek, ful, setFul, kicsi, cimke,
}: {
  fulek: readonly FulDef<F>[];
  ful: F;
  setFul: (f: F) => void;
  kicsi?: boolean;
  cimke?: string;
}) {
  const sinRef = useRef<HTMLDivElement>(null);
  const [tovabb, setTovabb] = useState<{ bal: boolean; jobb: boolean }>({ bal: false, jobb: false });

  // az aktív fül a sáv közepére görgetődik (az oldalt nem mozdítja), és a szélek halványodnak, ha van még görgethető rész
  useEffect(() => {
    const sin = sinRef.current;
    if (!sin) return;
    const frissit = () => setTovabb({ bal: sin.scrollLeft > 4, jobb: sin.scrollLeft + sin.clientWidth < sin.scrollWidth - 4 });
    const aktiv = sin.querySelector<HTMLElement>('[aria-selected="true"]');
    if (aktiv && sin.scrollWidth > sin.clientWidth) {
      sin.scrollLeft = aktiv.offsetLeft - (sin.clientWidth - aktiv.offsetWidth) / 2;
    }
    frissit();
    sin.addEventListener("scroll", frissit, { passive: true });
    const figyelo = typeof ResizeObserver !== "undefined" ? new ResizeObserver(frissit) : null;
    figyelo?.observe(sin);
    return () => {
      sin.removeEventListener("scroll", frissit);
      figyelo?.disconnect();
    };
  }, [ful, fulek.length]);

  return (
    <div className={`kv-tabsav${kicsi ? " kv-tabsav--kicsi" : ""}${tovabb.bal ? " kv-tabsav--bal" : ""}${tovabb.jobb ? " kv-tabsav--jobb" : ""}`}>
      <div className="kv-tabsav-sin" role="tablist" aria-label={cimke} ref={sinRef}>
        {fulek.map((f, i) => (
          <Fragment key={f.id}>
            {i > 0 && f.csoport !== fulek[i - 1].csoport && <span className="kv-tab-elvalaszto" aria-hidden="true" />}
            <button
              type="button"
              role="tab"
              aria-selected={ful === f.id}
              className={`kv-tab${f.szin ? ` kv-tab--${f.szin}` : ""}`}
              onClick={() => setFul(f.id)}
            >
              {f.cim}
              {f.jelveny !== undefined && f.jelveny !== null && f.jelveny !== "" && (
                <span className={`kv-tab-jelveny${f.jelvenyJel ? ` kv-tab-jelveny--${f.jelvenyJel}` : ""}`}>{f.jelveny}</span>
              )}
            </button>
          </Fragment>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------------------------------ összegző kártyák */

/** Összegző kártya (ikoncsempe + felirat + nagy szám), mint a Pénzügyek oldal hero-kártyái; `onClick`-kel gombként viselkedik. */
export function StatKartya({
  cim, ertek, egyseg, ikon: IkonK, szin = "blue", veszely, alcim, onClick,
}: {
  cim: string;
  ertek: ReactNode;
  egyseg?: string;
  ikon: Ikon;
  szin?: Szin;
  /** pirossal jelzi az értéket (negatív egyenleg, hibák) */
  veszely?: boolean;
  alcim?: ReactNode;
  onClick?: () => void;
}) {
  const tartalom = (
    <>
      <span className={`icon-tile icon-tile--${szin}`}>
        <IkonK style={{ width: 22, height: 22 }} />
      </span>
      <span className="kv-stat-szoveg">
        <span className="kv-stat-cim">{cim}</span>
        <span className={`kv-stat-ertek${veszely ? " kv-stat-ertek--veszely" : ""}`}>
          {ertek}
          {egyseg && <span className="kv-stat-egyseg"> {egyseg}</span>}
        </span>
        {alcim && <span className="kv-stat-alcim">{alcim}</span>}
      </span>
    </>
  );
  const osztaly = `kv-stat kv-stat--${szin}${veszely ? " kv-stat--veszely" : ""}${onClick ? " kv-stat--gomb" : ""}`;
  return onClick ? (
    <button type="button" className={osztaly} onClick={onClick}>{tartalom}</button>
  ) : (
    <div className={osztaly}>{tartalom}</div>
  );
}

export function StatRacs({ children }: { children: ReactNode }) {
  return <div className="kv-stat-racs">{children}</div>;
}

/** Kis, szöveges mutató (felirat + érték) a kártyafejlécek jobb oldalára. */
export function KisStat({ cim, ertek, nagy, veszely }: { cim: string; ertek: ReactNode; nagy?: boolean; veszely?: boolean }) {
  return (
    <div className="kv-kisstat">
      <div className="kv-kisstat-cim">{cim}</div>
      <div className={`kv-kisstat-ertek${nagy ? " kv-kisstat-ertek--nagy" : ""}${veszely ? " kv-neg" : ""}`}>{ertek}</div>
    </div>
  );
}

/* ------------------------------------------------------------------------------------------------ jelzések */

/** Állapotjelvény (SZTORNÓ, utólagos pótlás, válasz, átvezetés…). */
export function Pill({ tone = "muted", children, title }: { tone?: "veszely" | "figyelem" | "ok" | "info" | "muted"; children: ReactNode; title?: string }) {
  return <span className={`kv-pill kv-pill--${tone}`} title={title}>{children}</span>;
}

/** Sávos üzenet (siker / hiba / figyelmeztetés / tájékoztatás) – a képernyőolvasók számára role=status|alert. */
export function Uzenet({ tone, children, gomb }: { tone: "ok" | "hiba" | "figyelem" | "info"; children: ReactNode; gomb?: ReactNode }) {
  const IkonU = tone === "ok" ? IconCheck : tone === "info" ? IconInfo : IconAlertTriangle;
  return (
    <div className={`kv-uzenet kv-uzenet--${tone}`} role={tone === "hiba" || tone === "figyelem" ? "alert" : "status"}>
      <IkonU aria-hidden="true" />
      <div className="kv-uzenet-szoveg">{children}</div>
      {gomb}
    </div>
  );
}

/** Üres állapot: ikon, cím, segítő szöveg és egy tetszőleges gomb (CTA). */
export function UresAllapot({ ikon: IkonU, cim, leiras, children, szin = "muted" }: { ikon: Ikon; cim: string; leiras?: ReactNode; children?: ReactNode; szin?: Szin }) {
  return (
    <div className="kv-ures">
      <span className={`icon-tile icon-tile--${szin}`}>
        <IkonU style={{ width: 26, height: 26 }} />
      </span>
      <strong>{cim}</strong>
      {leiras && <span className="kv-ures-leiras">{leiras}</span>}
      {children}
    </div>
  );
}

/** Üres állapot egy táblázat belsejében (egy teljes szélességű cella). */
export function UresSor({ colSpan, ikon, cim, leiras, children }: { colSpan: number; ikon: Ikon; cim: string; leiras?: ReactNode; children?: ReactNode }) {
  return (
    <tr className="kv-ures-sor">
      <td colSpan={colSpan}>
        <UresAllapot ikon={ikon} cim={cim} leiras={leiras}>{children}</UresAllapot>
      </td>
    </tr>
  );
}

/* ------------------------------------------------------------------------------------------------ kártyák, táblázat */

/**
 * Táblázatkártya: a táblázat a kártyán BELÜL görgethető (vízszintesen telefonon, függőlegesen hosszú főkönyvnél, a fejléc és az
 * összesítő sor rögzítve marad); az oldal sosem szélesedik ki.
 */
export function TablaKartya({ children, magas = true, szoveg }: { children: ReactNode; magas?: boolean; szoveg?: string }) {
  return (
    <div className="card kv-tabla-kartya">
      <div className={`kv-gorgeto${magas ? "" : " kv-gorgeto--teljes"}`} tabIndex={0} role="region" aria-label={szoveg ?? "Táblázat"}>
        {children}
      </div>
    </div>
  );
}

/** Kártyafejléc: cím + leírás bal oldalon, mutatók / gombok jobb oldalon. */
export function SzakaszFej({ cim, leiras, children }: { cim: ReactNode; leiras?: ReactNode; children?: ReactNode }) {
  return (
    <div className="card kv-fej">
      <div className="kv-fej-szoveg">
        <strong className="kv-fej-cim">{cim}</strong>
        {/* a hosszú magyarázat csak kérésre nyílik ki, hogy ne foglalja a helyet */}
        {typeof leiras === "string" && leiras.length > 90 ? (
          <details className="kv-fej-tudnivalo">
            <summary>Tudnivalók</summary>
            <div className="kv-fej-leiras">{leiras}</div>
          </details>
        ) : (
          leiras && <div className="kv-fej-leiras">{leiras}</div>
        )}
      </div>
      {children && <div className="kv-fej-jobb">{children}</div>}
    </div>
  );
}

/** Űrlap fejléce: cím és (szerkesztéskor) „Szerkesztés” jelvény; a körülvevő `<form className="card stack kv-urlap …">`-ban áll. */
export function UrlapFej({ cim, szerkeszt, jobb }: { cim: ReactNode; szerkeszt?: boolean; jobb?: ReactNode }) {
  return (
    <div className="kv-urlap-fej">
      <strong className="kv-urlap-cim">{cim}</strong>
      <div className="row" style={{ gap: 8 }}>
        {szerkeszt && <Pill tone="figyelem">Szerkesztés</Pill>}
        {jobb}
      </div>
    </div>
  );
}

/** Az űrlap egy mezőcsoportjának kis címsora (pl. „Irat adatai”). */
export function SzakaszCim({ children }: { children: ReactNode }) {
  return <div className="kv-szakasz-cim">{children}</div>;
}

/** Az űrlap alsó sora: az elsődleges gomb kiemelten, mellette a másodlagosak és az üzenetek. */
export function UrlapLab({ children }: { children: ReactNode }) {
  return <div className="kv-urlap-lab">{children}</div>;
}

/** Összecsukható kártya (szabályok, átértékelés, pénztárellenőrzés, útmutatók). */
export function Osszecsukhato({
  cim, ikon: IkonO, nyitva, valt, children,
}: { cim: ReactNode; ikon?: Ikon; nyitva: boolean; valt: () => void; children: ReactNode }) {
  const Nyil = nyitva ? IconChevronDown : IconChevronRight;
  return (
    <div className="card kv-osszecsuk">
      <button type="button" className="kv-osszecsuk-fej" aria-expanded={nyitva} onClick={valt}>
        {IkonO && <IkonO style={{ width: 20, height: 20, flexShrink: 0 }} />}
        <span className="kv-osszecsuk-cim">{cim}</span>
        <Nyil style={{ width: 18, height: 18, flexShrink: 0 }} />
      </button>
      {nyitva && <div className="kv-osszecsuk-torzs stack">{children}</div>}
    </div>
  );
}

/** Szegmentált (két-három állású) választó, pl. Bevétel / Kiadás; billentyűzettel és érintéssel is használható. */
export function Valto<T extends string>({
  ertek, setErtek, lehetosegek, letiltva, cimke,
}: {
  ertek: T;
  setErtek: (v: T) => void;
  lehetosegek: readonly { id: T; cim: string; szin?: "bevetel" | "kiadas" }[];
  letiltva?: boolean;
  cimke: string;
}) {
  // Billentyűzettel egyetlen Tab-megálló: a kijelölt gomb; a nyilak váltanak
  const nyilak = (e: KeyboardEvent<HTMLDivElement>) => {
    const irany = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!irany || letiltva) return;
    e.preventDefault();
    const i = lehetosegek.findIndex((l) => l.id === ertek);
    const uj = (i + irany + lehetosegek.length) % lehetosegek.length;
    setErtek(lehetosegek[uj].id);
    e.currentTarget.querySelectorAll<HTMLButtonElement>("button")[uj]?.focus();
  };
  return (
    <div className="kv-valto" role="radiogroup" aria-label={cimke} onKeyDown={nyilak}>
      {lehetosegek.map((l) => (
        <button
          key={l.id}
          type="button"
          role="radio"
          aria-checked={ertek === l.id}
          tabIndex={ertek === l.id ? 0 : -1}
          disabled={letiltva}
          className={`kv-valto-gomb${l.szin ? ` kv-valto-gomb--${l.szin}` : ""}`}
          onClick={() => setErtek(l.id)}
        >
          {l.cim}
        </button>
      ))}
    </div>
  );
}

/** Négyzet alakú ikongomb táblázatsorokhoz (szerkesztés, törlés, nyomtatás); a címke a tooltipben és a képernyőolvasónak szól. */
export function IkonGomb({
  ikon: IkonG, cim, onClick, veszely, disabled,
}: { ikon: Ikon; cim: string; onClick: () => void; veszely?: boolean; disabled?: boolean }) {
  return (
    <button type="button" className={`btn-icon kv-ikongomb${veszely ? " btn-icon-danger" : ""}`} title={cim} aria-label={cim} onClick={onClick} disabled={disabled}>
      <IkonG style={{ width: 18, height: 18 }} />
    </button>
  );
}
