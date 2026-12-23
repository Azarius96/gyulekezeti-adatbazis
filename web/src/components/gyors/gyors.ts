/**
 * A gyors adatfelvitel közös segédei: javaslatok, megjegyzett beállítások, fókusz és billentyűk. A komponensek a
 * Kombo / ListaValaszto / DatumMezo fájlokban vannak (a stílusuk: gyors.css).
 */
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { api } from "../../lib/api";
import { maiNap } from "../../lib/datum";

/** Ékezet- és kisbetű-független összehasonlító alak ("Kovács " -> "kovacs"). */
export const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * A beírtra illeszkedő elemek: minden beírt szónak szerepelnie kell; elöl, ami a beírttal KEZDŐDIK, utána, amelyikben
 * egy szó kezdődik vele, végül a többi. Az egyforma rangúak az eredeti sorrendben maradnak.
 */
export function illeszkedok<T>(lista: readonly T[], kereses: string, szoveg: (x: T) => string, max = 8): T[] {
  const q = norm(kereses);
  if (!q) return lista.slice(0, max);
  const szavak = q.split(" ");
  const rangok: T[][] = [[], [], []];
  for (const x of lista) {
    const s = norm(szoveg(x));
    if (!szavak.every((sz) => s.includes(sz))) continue;
    const rang = s.startsWith(q) ? 0 : szavak.every((sz) => s.startsWith(sz) || s.includes(` ${sz}`)) ? 1 : 2;
    rangok[rang].push(x);
  }
  return rangok.flat().slice(0, max);
}

/** A gyülekezet javaslatai egy területhez; `ujra()` mentés után frissíti. Amíg nincs adat (vagy hiba van), null. */
export function useJavaslatok<T>(gyulekezetId: string, terulet: string, engedett = true): [T | null, () => void] {
  const [tarolt, setTarolt] = useState<{ kulcs: string; adat: T } | null>(null);
  const [frissites, setFrissites] = useState(0);
  const kulcs = `${gyulekezetId}|${terulet}`;
  useEffect(() => {
    if (!gyulekezetId || !engedett) return;
    let aktiv = true;
    api
      .get<T>(`/api/javaslatok?gyulekezetId=${gyulekezetId}&terulet=${terulet}`)
      .then((adat) => aktiv && setTarolt({ kulcs, adat }))
      .catch(() => {});
    return () => {
      aktiv = false;
    };
  }, [gyulekezetId, terulet, engedett, frissites, kulcs]);
  const ujra = useCallback(() => setFrissites((n) => n + 1), []);
  return [tarolt && tarolt.kulcs === kulcs ? tarolt.adat : null, ujra];
}

/* ------------------------------------------------------------------------------------------ megjegyzett beállítások */

const kulcsa = (gyulekezetId: string, urlap: string) => `gyors:${urlap}:${gyulekezetId}`;

/** A gyülekezet és űrlap szerint megjegyzett beállítások (számla, irat típusa, mértékegység...). */
export function emlek<T extends object>(gyulekezetId: string, urlap: string): Partial<T> {
  try {
    return (JSON.parse(localStorage.getItem(kulcsa(gyulekezetId, urlap)) ?? "{}") ?? {}) as Partial<T>;
  } catch {
    return {};
  }
}

export function emlekbe<T extends object>(gyulekezetId: string, urlap: string, reszek: Partial<T>): void {
  try {
    localStorage.setItem(kulcsa(gyulekezetId, urlap), JSON.stringify({ ...emlek<T>(gyulekezetId, urlap), ...reszek }));
  } catch {
    // tárolás nélkül is működik, csak nem emlékszik
  }
}

/**
 * Az utoljára használt dátum CSAK AZNAP érvényes (másnap a mai nap az alap), különben egy régi dátum észrevétlenül
 * rákerülne a következő tételre.
 */
export function emlekDatum(gyulekezetId: string, urlap: string, ev: number): string | null {
  const e = emlek<{ datum: string; datumNapja: string }>(gyulekezetId, urlap);
  return e.datum && e.datumNapja === maiNap() && e.datum.startsWith(`${ev}-`) ? e.datum : null;
}
export const datumEmlekbe = (gyulekezetId: string, urlap: string, datum: string) =>
  emlekbe(gyulekezetId, urlap, { datum, datumNapja: maiNap() });

/* ------------------------------------------------------------------------------------------ fókusz és billentyűk */

/** Egérrel / billentyűzettel használt eszköz (érintőképernyőn az automatikus fókusz felugró billentyűzetet hozna). */
export const egeres = () => typeof window !== "undefined" && window.matchMedia("(pointer: fine)").matches;

/**
 * Az űrlap `data-elso` jelű mezőjére teszi a fókuszt: megnyitáskor (csak egeres eszközön, görgetés nélkül), és
 * valahányszor a visszaadott függvényt hívják (mentés után, szerkesztés kezdetén).
 */
export function useElsoMezo(ref: RefObject<HTMLElement | null>, indulaskor = true): () => void {
  const [jel, setJel] = useState(0);
  const indulaskorRef = useRef(indulaskor);
  useEffect(() => {
    if (jel === 0 && !(indulaskorRef.current && egeres())) return;
    // a következő képkockában: a mentés utáni (kiürített) űrlap már kirajzolódott
    const kepkocka = requestAnimationFrame(() => {
      const el = ref.current?.querySelector<HTMLElement>("[data-elso]");
      el?.focus({ preventScroll: jel === 0 });
      if (el instanceof HTMLInputElement) el.select();
    });
    return () => cancelAnimationFrame(kepkocka);
  }, [jel, ref]);
  return useCallback(() => setJel((n) => n + 1), []);
}

/** Dupla beküldés ellen: amíg az előző mentés fut, az újabb hívás nem csinál semmit. */
export function useMentesZar(): (mentes: () => Promise<unknown>) => Promise<void> {
  const fut = useRef(false);
  return useCallback(async (mentes) => {
    if (fut.current) return;
    fut.current = true;
    try {
      await mentes();
    } finally {
      fut.current = false;
    }
  }, []);
}

/**
 * Az űrlapok közös billentyűi (a <form onKeyDown>-ba): nyomva tartott Enter nem ment újra, Ctrl/⌘+Enter bárhonnan ment,
 * Enter legördülőn és jelölőnégyzeten is ment, Esc = mégse (ha a javaslatlista nincs nyitva).
 */
export function urlapBillentyuk(e: KeyboardEvent<HTMLFormElement>, megse?: () => void): void {
  const cel = e.target as HTMLElement;
  if (e.key === "Enter") {
    if (e.repeat) return e.preventDefault();
    if (e.defaultPrevented) return;
    const jelolo = cel instanceof HTMLInputElement && cel.type === "checkbox";
    if (e.ctrlKey || e.metaKey || cel instanceof HTMLSelectElement || jelolo) {
      e.preventDefault();
      e.currentTarget.requestSubmit();
    }
  } else if (e.key === "Escape" && megse && !e.defaultPrevented) {
    e.preventDefault();
    megse();
  }
}

/* ------------------------------------------------------------------------------------------ automatikus kitöltés */

/**
 * Az ismert partner / szöveg alapján kitöltött mezők nyilvántartása. A `kitoltes` csak olyan mezőt ad vissza, amely
 * üres, alapértéken áll, vagy amelyet korábban ő maga töltött ki: a kézzel beírtat soha nem írja felül. Ha az új
 * javaslatban egy korábban kitöltött mezőre nincs érték, az visszaáll az alapértékre.
 */
export function useAutoKitoltes<T extends object>() {
  const auto = useRef(new Map<keyof T, unknown>());
  return useRef({
    kitoltes(most: T, javasolt: Partial<T>, alap: T): Partial<T> {
      const valtozas: Partial<T> = {};
      const kulcsok = new Set<keyof T>([...auto.current.keys(), ...(Object.keys(javasolt) as (keyof T)[])]);
      for (const k of kulcsok) {
        const jelen = most[k];
        const szabad = jelen === "" || jelen === alap[k] || (auto.current.has(k) && auto.current.get(k) === jelen);
        if (!szabad) {
          auto.current.delete(k);
          continue;
        }
        const uj = javasolt[k] || alap[k];
        if (javasolt[k]) auto.current.set(k, uj);
        else auto.current.delete(k);
        if (uj !== jelen) valtozas[k] = uj as T[keyof T];
      }
      return valtozas;
    },
    /** Mentés / alaphelyzet után: semmi sincs automatikusan kitöltve. */
    torol() {
      auto.current.clear();
    },
  }).current;
}
