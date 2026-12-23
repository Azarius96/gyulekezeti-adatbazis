import { useId, useRef, useState, type InputHTMLAttributes, type KeyboardEvent } from "react";
import { illeszkedok, norm } from "./gyors";
import "./gyors.css";

export interface Javaslat {
  ertek: string;
  reszlet?: string;
}

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "list" | "role"> & {
  value: string;
  onChange: (v: string) => void;
  javaslatok: readonly Javaslat[];
  /**
   * A mező értéke véglegessé vált (listából választották, vagy elhagyták / Entert nyomtak). Igaz visszatérés: más mező
   * is kitöltődött, ilyenkor az Enter még NEM ment (előbb látni kell, mi került be).
   */
  onKesz?: (ertek: string) => boolean | void;
  "data-elso"?: boolean;
};

/**
 * Szabad szövegmező javaslatokkal. A beírt szöveget soha nem írja át magától: javaslat csak nyíllal kijelölve
 * (Enter vagy Tab) vagy kattintással kerül be.
 */
export function Kombo({ value, onChange, javaslatok, onKesz, onBlur, onFocus, onKeyDown, ...rest }: Props) {
  const listaId = useId();
  const [nyitva, setNyitva] = useState(false);
  const [jelolt, setJelolt] = useState(-1);
  // a kezelők a legfrissebb értéket lássák (Tab-bal választás után az elhagyás még a régi render-ben futhat)
  const ertekRef = useRef(value);
  ertekRef.current = value;
  const keszRef = useRef(norm(value));

  const talalatok = nyitva ? illeszkedok(javaslatok, value, (j) => j.ertek) : [];
  // ha az egyetlen találat maga a beírt szöveg, nincs mit felajánlani
  const lista = talalatok.length === 1 && talalatok[0].ertek === value ? [] : talalatok;
  const aktiv = jelolt >= 0 && jelolt < lista.length ? jelolt : -1;

  const zar = () => {
    setNyitva(false);
    setJelolt(-1);
  };
  const kesz = (ertek: string): boolean => {
    if (norm(ertek) === keszRef.current) return false;
    keszRef.current = norm(ertek);
    return !!onKesz?.(ertek);
  };
  const valaszt = (ertek: string) => {
    ertekRef.current = ertek;
    onChange(ertek);
    zar();
    // a listából választás mindig kitölt, akkor is, ha a mező fókuszba lépéskor már ez a név állt benne
    keszRef.current = norm(ertek);
    onKesz?.(ertek);
  };

  function billentyu(e: KeyboardEvent<HTMLInputElement>) {
    onKeyDown?.(e);
    if (e.defaultPrevented || e.nativeEvent.isComposing || rest.readOnly || rest.disabled) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!nyitva) {
        setNyitva(true);
        setJelolt(0);
      } else if (lista.length) {
        const lepes = e.key === "ArrowDown" ? 1 : -1;
        setJelolt(aktiv < 0 ? (lepes > 0 ? 0 : lista.length - 1) : (aktiv + lepes + lista.length) % lista.length);
      }
    } else if (e.key === "Escape" && lista.length) {
      e.preventDefault();
      e.stopPropagation();
      zar();
    } else if (e.key === "Tab" && aktiv >= 0) {
      valaszt(lista[aktiv].ertek);
    } else if (e.key === "Enter" && !e.repeat) {
      if (aktiv >= 0) {
        e.preventDefault();
        valaszt(lista[aktiv].ertek);
      } else {
        zar();
        if (kesz(ertekRef.current)) e.preventDefault();
      }
    }
  }

  return (
    <div className="gy-kombo">
      <input
        {...rest}
        value={value}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={lista.length > 0}
        aria-controls={listaId}
        aria-activedescendant={aktiv >= 0 ? `${listaId}-${aktiv}` : undefined}
        autoComplete="off"
        onChange={(e) => {
          ertekRef.current = e.target.value;
          onChange(e.target.value);
          setNyitva(e.target.value.trim() !== "");
          setJelolt(-1);
        }}
        onFocus={(e) => {
          keszRef.current = norm(e.target.value);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          zar();
          kesz(ertekRef.current);
          onBlur?.(e);
        }}
        onKeyDown={billentyu}
      />
      {lista.length > 0 && (
        <ul className="gy-lista" role="listbox" id={listaId}>
          {lista.map((j, i) => (
            <li
              key={j.ertek}
              id={`${listaId}-${i}`}
              role="option"
              aria-selected={i === aktiv}
              // a lenyomás ne vegye el a fókuszt a mezőtől
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => valaszt(j.ertek)}
            >
              <span>{j.ertek}</span>
              {j.reszlet && <small>{j.reszlet}</small>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Javaslatlista két forrásból: előbb a korábbi bejegyzések (részlettel), utána a többi név, ismétlés nélkül. */
export function javaslatLista(elozmeny: readonly Javaslat[], tovabbi: readonly string[] = []): Javaslat[] {
  const latott = new Set<string>();
  const ki: Javaslat[] = [];
  for (const j of [...elozmeny, ...tovabbi.map((ertek) => ({ ertek }))]) {
    const k = norm(j.ertek);
    if (!k || latott.has(k)) continue;
    latott.add(k);
    ki.push(j);
  }
  return ki;
}
