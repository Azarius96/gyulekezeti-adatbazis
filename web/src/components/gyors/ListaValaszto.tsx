import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { illeszkedok, norm } from "./gyors";
import "./gyors.css";

export interface Valasztek {
  ertek: string;
  felirat: string;
  csoport?: string;
  /** További keresőszöveg (pl. a román megnevezés). */
  keres?: string;
}

interface Props {
  value: string;
  onChange: (v: string) => void;
  valasztek: readonly Valasztek[];
  /** A legutóbb használt értékek: a lista elején, külön csoportban. */
  elol?: readonly string[];
  placeholder?: string;
  /** Üresen hagyva az űrlap ezzel az üzenettel áll meg. */
  kotelezo?: string;
  disabled?: boolean;
  invalid?: boolean;
  cimke?: string;
  "data-elso"?: boolean;
}

const pontNelkul = (s: string) => s.replace(/\./g, "");

/** A beírtra illeszkedő elemek: számra a kód eleje ("10101" vagy "101.01"), szövegre a megnevezés. */
export function valasztekSzures(valasztek: readonly Valasztek[], q: string): Valasztek[] {
  const t = q.trim();
  if (/^\d[\d.]*$/.test(t)) {
    const szam = pontNelkul(t);
    return valasztek.filter((v) => v.ertek.startsWith(t) || pontNelkul(v.ertek).startsWith(szam));
  }
  return illeszkedok(valasztek, t, (v) => `${v.felirat} ${v.keres ?? ""}`, 50);
}

/**
 * Legördülő, amelyben gépelni is lehet: kódszámra vagy névre szűr, Enter / Tab a kijelöltet választja. Csak a listában
 * lévő érték kerülhet bele.
 */
export function ListaValaszto({ value, onChange, valasztek, elol = [], placeholder, kotelezo, disabled, invalid, cimke, ...rest }: Props) {
  const listaId = useId();
  const [q, setQ] = useState<string | null>(null);
  const [nyitva, setNyitva] = useState(false);
  const [jelolt, setJelolt] = useState(-1);
  const qRef = useRef<string | null>(null);
  const beallit = (v: string | null) => {
    qRef.current = v;
    setQ(v);
  };
  const ref = useRef<HTMLInputElement>(null);
  const listaRef = useRef<HTMLUListElement>(null);

  const kivalasztott = valasztek.find((v) => v.ertek === value);
  const felirat = kivalasztott?.felirat ?? value;

  const lista: Valasztek[] = !nyitva
    ? []
    : q?.trim()
      ? valasztekSzures(valasztek, q)
      : [
          ...elol.flatMap((e) => valasztek.filter((v) => v.ertek === e).map((v) => ({ ...v, csoport: "Legutóbb használt" }))),
          ...valasztek,
        ];
  const aktiv = jelolt >= 0 && jelolt < lista.length ? jelolt : -1;

  useEffect(() => {
    ref.current?.setCustomValidity(kotelezo && !value ? kotelezo : "");
  }, [kotelezo, value]);
  useEffect(() => {
    if (aktiv >= 0) listaRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [aktiv]);

  const zar = () => {
    setNyitva(false);
    setJelolt(-1);
    beallit(null);
  };
  const valaszt = (v: string) => {
    zar();
    if (v !== value) onChange(v);
  };
  const nyit = () => {
    setNyitva(true);
    const i = valasztek.findIndex((v) => v.ertek === value);
    const elolDb = elol.filter((e) => valasztek.some((v) => v.ertek === e)).length;
    setJelolt(i >= 0 ? i + elolDb : -1);
  };

  function billentyu(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const lepes = e.key === "ArrowDown" ? 1 : -1;
      if (!nyitva) {
        nyit();
        if (!value) setJelolt(0);
      } else if (lista.length) setJelolt(aktiv < 0 ? (lepes > 0 ? 0 : lista.length - 1) : (aktiv + lepes + lista.length) % lista.length);
    } else if (e.key === "Escape" && nyitva) {
      e.preventDefault();
      e.stopPropagation();
      zar();
    } else if (e.key === "Tab" && aktiv >= 0) {
      valaszt(lista[aktiv].ertek);
    } else if (e.key === "Enter" && nyitva && !e.ctrlKey && !e.metaKey) {
      if (aktiv >= 0) {
        e.preventDefault();
        valaszt(lista[aktiv].ertek);
      } else if (q?.trim()) {
        e.preventDefault(); // nincs találat: ne mentsen a korábbi értékkel
      } else zar();
    }
  }

  let csoport: string | undefined;
  return (
    <div className="gy-kombo">
      <input
        {...rest}
        ref={ref}
        value={q ?? felirat}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={lista.length > 0}
        aria-controls={listaId}
        aria-activedescendant={aktiv >= 0 ? `${listaId}-${aktiv}` : undefined}
        aria-label={cimke}
        aria-invalid={invalid || undefined}
        autoComplete="off"
        placeholder={placeholder ?? "szám vagy név…"}
        disabled={disabled}
        title={felirat || undefined}
        onChange={(e) => {
          beallit(e.target.value);
          setNyitva(true);
          setJelolt(e.target.value.trim() ? 0 : -1);
        }}
        onFocus={(e) => e.target.select()}
        onClick={() => !nyitva && nyit()}
        onBlur={() => {
          const beirt = qRef.current;
          if (beirt !== null) {
            if (!beirt.trim()) onChange("");
            else {
              const t = valasztekSzures(valasztek, beirt);
              const pontos = t.find((v) => norm(v.ertek) === norm(beirt));
              if (pontos || t.length === 1) onChange((pontos ?? t[0]).ertek);
            }
          }
          zar();
        }}
        onKeyDown={billentyu}
      />
      {nyitva && (
        <ul className="gy-lista" role="listbox" id={listaId} ref={listaRef}>
          {lista.length === 0 && <li className="gy-ures">Nincs ilyen tétel</li>}
          {lista.map((v, i) => {
            const fej = v.csoport !== csoport ? v.csoport : undefined;
            csoport = v.csoport;
            return [
              fej && (
                <li key={`cs-${fej}-${i}`} className="gy-csoport" role="presentation" onMouseDown={(e) => e.preventDefault()}>
                  {fej}
                </li>
              ),
              <li
                key={`${v.csoport}-${v.ertek}`}
                id={`${listaId}-${i}`}
                role="option"
                aria-selected={i === aktiv}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => valaszt(v.ertek)}
              >
                <span>{v.felirat}</span>
              </li>,
            ];
          })}
        </ul>
      )}
    </div>
  );
}
