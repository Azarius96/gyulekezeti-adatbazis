import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { datumRovidites, napLeptetes } from "./datumRovidites";
import "./gyors.css";
import { maiNap } from "../../lib/datum";

interface Props {
  value: string;
  /** ISO dátum, vagy "" ha a beírás hiányos / érvénytelen. */
  onChange: (iso: string) => void;
  min?: string;
  max?: string;
  /** Üres mezőnél ez adja a hiányzó évet és hónapot (alapból a mai nap, az évhatárok közé szorítva). */
  alap?: string;
  required?: boolean;
  disabled?: boolean;
  title?: string;
  cimke?: string;
  id?: string;
  "data-elso"?: boolean;
}

const szoveg = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[1]}. ${m[2]}. ${m[3]}.` : "";
};

/**
 * Dátummező egyetlen Tab-megállóval: elég a napot ("5") vagy a hónapot és napot ("12.5") beírni, ↑ / ↓ egy nappal lép,
 * a naptár gombbal (vagy Alt+↓) a rendszer naptára nyílik.
 */
export function DatumMezo({ value, onChange, min = "1900-01-01", max = "2099-12-31", alap, required, disabled, title, cimke, ...rest }: Props) {
  const [t, setT] = useState(() => szoveg(value));
  const ref = useRef<HTMLInputElement>(null);
  const naptar = useRef<HTMLInputElement>(null);
  const referencia = useRef("");

  const alapDatum = () => {
    const ma = alap || value || maiNap();
    return ma < min ? min : ma > max ? max : ma;
  };
  const ertelmez = (s: string) => {
    const iso = datumRovidites(s, referencia.current || alapDatum());
    return iso && iso >= min && iso <= max ? iso : "";
  };

  // kívülről változott érték (mentés utáni alaphelyzet, szerkesztés): a szöveg követi; a félig beírt szöveg marad
  const sajat = useRef(value);
  useEffect(() => {
    if (value === sajat.current) return;
    sajat.current = value;
    referencia.current = value;
    setT(szoveg(value));
  }, [value]);

  useEffect(() => {
    ref.current?.setCustomValidity(t && !value ? `Érvénytelen dátum (pl. 12.5). Megadható: ${szoveg(min)} – ${szoveg(max)}` : "");
  }, [t, value, min, max]);

  const kuld = (iso: string) => {
    sajat.current = iso;
    if (iso !== value) onChange(iso);
  };

  function billentyu(e: KeyboardEvent<HTMLInputElement>) {
    if (disabled) return;
    if (e.altKey && e.key === "ArrowDown") {
      e.preventDefault();
      nyit();
    } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      const uj = value ? napLeptetes(value, e.key === "ArrowUp" ? 1 : -1) : alapDatum();
      if (uj >= min && uj <= max) {
        referencia.current = uj;
        setT(szoveg(uj));
        kuld(uj);
      }
    } else if (e.key === "Enter" && value) setT(szoveg(value));
  }

  function nyit() {
    try {
      naptar.current?.showPicker();
    } catch {
      naptar.current?.focus();
    }
  }

  return (
    <div className="gy-datum">
      <input
        {...rest}
        ref={ref}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        placeholder="nap, v. hó.nap"
        maxLength={14}
        required={required}
        disabled={disabled}
        title={title ?? "Elég a nap (5) vagy a hónap és nap (12.5); ↑ ↓ egy nappal lép"}
        aria-label={cimke}
        aria-invalid={(!!t && !value) || undefined}
        value={t}
        onFocus={(e) => {
          referencia.current = value;
          e.target.select();
        }}
        onChange={(e) => {
          setT(e.target.value);
          kuld(ertelmez(e.target.value));
        }}
        onBlur={() => {
          if (value) setT(szoveg(value));
        }}
        onKeyDown={billentyu}
      />
      <button type="button" className="gy-naptar" tabIndex={-1} onClick={nyit} disabled={disabled} aria-label="Naptár megnyitása" title="Naptár (Alt+↓)">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M3 10h18M8 3v4M16 3v4" />
        </svg>
      </button>
      <input
        ref={naptar}
        type="date"
        className="gy-naptar-rejtett"
        tabIndex={-1}
        aria-hidden="true"
        value={value}
        min={min}
        max={max}
        onChange={(e) => {
          const iso = e.target.value;
          referencia.current = iso;
          setT(szoveg(iso));
          kuld(iso);
        }}
      />
    </div>
  );
}
