import { useEffect, useRef, useState, type ComponentType, type KeyboardEvent, type SVGProps } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { IconChevronDown, IconPencil } from "./icons";

export interface MenuPont {
  to: string;
  label: string;
  end?: boolean;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
}

/** A sorrendben ez választja el a mindig látható pontokat a „Több” alattiaktól. */
const VALASZTO = "|";

const NAV_SZIN: Record<string, "kek" | "zold" | "sarga"> = {
  "/haztartasok": "kek",
  "/anyakonyvek": "kek",
  "/temeto": "kek",
  "/konyveles": "zold",
  "/raktar": "zold",
  "/leltar": "zold",
  "/munkanaplo": "sarga",
  "/iktato": "sarga",
  "/dokumentumok": "sarga",
};

/** A mentett sorrend a most elérhető menüpontokra szabva; ami abban még nem szerepel, az alapértelmezett helyére kerül. */
function rendez(utak: string[], alapFo: string[], mentett: string[] | null): string[] {
  const alap = [...alapFo.filter((u) => utak.includes(u)), VALASZTO, ...utak.filter((u) => !alapFo.includes(u))];
  if (!mentett || !mentett.includes(VALASZTO)) return alap;
  const sor = mentett.filter((u, i) => (u === VALASZTO || utak.includes(u)) && mentett.indexOf(u) === i);
  for (const u of utak.filter((x) => !sor.includes(x))) {
    if (alapFo.includes(u)) sor.splice(sor.indexOf(VALASZTO), 0, u);
    else sor.push(u);
  }
  return sor;
}

const olvas = (kulcs: string): string[] | null => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(kulcs) ?? "null");
    return Array.isArray(v) && v.every((x) => typeof x === "string") ? v : null;
  } catch {
    return null;
  }
};

/**
 * Az oldalsáv menüpontjai. A felhasználó saját maga rendezi: húzással (vagy a nyílbillentyűkkel) áthelyezi őket, és eldönti,
 * mi látszódjon mindig, és mi kerüljön a „Több” alá. A beállítás fiókonként, ezen az eszközön marad meg.
 */
export function OldalsavMenu({ pontok, alapFo, fiok, valasztva }: { pontok: MenuPont[]; alapFo: string[]; fiok: string; valasztva: () => void }) {
  const kulcs = `menu:sorrend:${fiok}`;
  const [mentett, setMentett] = useState(() => olvas(kulcs));
  const [szerkesztes, setSzerkesztes] = useState(false);
  const [tobbNyitva, setTobbNyitva] = useState(() => localStorage.getItem("menu:tobb") === "1");
  const [huzott, setHuzott] = useState<string | null>(null);
  const { pathname } = useLocation();
  const leallit = useRef<(() => void) | null>(null);
  useEffect(() => () => leallit.current?.(), []);

  const sor = rendez(pontok.map((p) => p.to), alapFo, mentett);
  const hatar = sor.indexOf(VALASZTO);
  const fo = sor.slice(0, hatar);
  const tobbiek = sor.slice(hatar + 1);
  const pont = (ut: string) => pontok.find((p) => p.to === ut)!;
  const benneVan = tobbiek.some((u) => pathname === u || pathname.startsWith(`${u}/`));
  const nyitva = tobbNyitva || benneVan;

  function ment(uj: string[]) {
    localStorage.setItem(kulcs, JSON.stringify(uj));
    setMentett(uj);
  }
  const aktualis = () => rendez(pontok.map((p) => p.to), alapFo, olvas(kulcs));

  /** `ut` a `cel` sor elé vagy mögé kerül. */
  function mozgat(ut: string, cel: string, moge: boolean) {
    if (ut === cel) return;
    const regi = aktualis();
    const uj = regi.filter((u) => u !== ut);
    uj.splice(uj.indexOf(cel) + (moge ? 1 : 0), 0, ut);
    if (uj.join() !== regi.join()) ment(uj);
  }

  function huzas(ut: string) {
    leallit.current?.();
    setHuzott(ut);
    const mozog = (e: PointerEvent) => {
      const alatta = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-menu-sor]");
      if (alatta) {
        const t = alatta.getBoundingClientRect();
        mozgat(ut, alatta.dataset.menuSor!, e.clientY > t.top + t.height / 2);
      }
      // hosszú menüben a szélekhez érve magától görget
      const sav = document.querySelector<HTMLElement>(".app-sidebar");
      if (sav) {
        const t = sav.getBoundingClientRect();
        if (e.clientY < t.top + 60) sav.scrollTop -= 12;
        else if (e.clientY > t.bottom - 90) sav.scrollTop += 12;
      }
    };
    const vege = () => {
      window.removeEventListener("pointermove", mozog);
      window.removeEventListener("pointerup", vege);
      window.removeEventListener("pointercancel", vege);
      leallit.current = null;
      setHuzott(null);
    };
    leallit.current = vege;
    window.addEventListener("pointermove", mozog);
    window.addEventListener("pointerup", vege);
    window.addEventListener("pointercancel", vege);
  }

  function billentyu(ut: string, e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    const le = e.key === "ArrowDown";
    const cel = sor[sor.indexOf(ut) + (le ? 1 : -1)];
    const gomb = e.currentTarget;
    if (cel !== undefined) mozgat(ut, cel, le);
    requestAnimationFrame(() => gomb.focus());
  }

  const ikon = (ut: string) => {
    const Icon = pont(ut).icon;
    return (
      <span className={`nav-ikon nav-ikon--${NAV_SZIN[ut] ?? "szurke"}`}>
        <Icon style={{ width: 19, height: 19 }} />
      </span>
    );
  };

  const hivatkozas = (ut: string) => (
    <NavLink key={ut} to={ut} end={pont(ut).end} onClick={valasztva} className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
      {ikon(ut)}
      <span>{pont(ut).label}</span>
    </NavLink>
  );

  if (szerkesztes) {
    return (
      <div className="menu-szerkeszto">
        <p className="menu-sugo">Húzd a ⋮⋮ fogantyúnál. A − a „Több” alá teszi, a + visszahozza.</p>
        {sor.map((ut) =>
          ut === VALASZTO ? (
            <div key={ut} className="menu-hatar" data-menu-sor={ut}>
              Több
            </div>
          ) : (
            <div key={ut} className={`menu-sor${huzott === ut ? " menu-sor--huzott" : ""}`} data-menu-sor={ut}>
              <button
                type="button"
                className="menu-fogo"
                aria-label={`${pont(ut).label} áthelyezése`}
                title="Húzd, vagy használd a fel/le nyilakat"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.currentTarget.focus();
                  huzas(ut);
                }}
                onKeyDown={(e) => billentyu(ut, e)}
              >
                ⋮⋮
              </button>
              {ikon(ut)}
              <span className="menu-nev">{pont(ut).label}</span>
              {fo.includes(ut) ? (
                <button type="button" className="menu-valt" aria-label={`${pont(ut).label}: a „Több” alá`} onClick={() => mozgat(ut, VALASZTO, true)}>
                  −
                </button>
              ) : (
                <button type="button" className="menu-valt" aria-label={`${pont(ut).label}: a fő menübe`} onClick={() => mozgat(ut, VALASZTO, false)}>
                  +
                </button>
              )}
            </div>
          ),
        )}
        <div className="menu-szerkeszto-gombok">
          <button type="button" className="menu-kesz" onClick={() => setSzerkesztes(false)}>
            Kész
          </button>
          <button
            type="button"
            className="menu-alap"
            onClick={() => {
              localStorage.removeItem(kulcs);
              setMentett(null);
            }}
          >
            Alapértelmezett
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      {fo.map(hivatkozas)}
      <div className="menu-tobb-sor">
        {tobbiek.length > 0 && (
          <button
            type="button"
            className="nav-tobb"
            aria-expanded={nyitva}
            onClick={() => {
              setTobbNyitva(!nyitva);
              localStorage.setItem("menu:tobb", nyitva ? "0" : "1");
            }}
          >
            <span>Több</span>
            <IconChevronDown style={{ width: 16, height: 16 }} />
          </button>
        )}
        <button type="button" className="menu-rendez" onClick={() => setSzerkesztes(true)}>
          <IconPencil style={{ width: 14, height: 14 }} />
          Rendezés
        </button>
      </div>
      {nyitva && tobbiek.map(hivatkozas)}
    </>
  );
}
