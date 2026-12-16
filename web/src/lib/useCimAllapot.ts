import { useSearchParams } from "react-router-dom";

/**
 * A nézet beállítása (fül, év, szűrő) a címben tárolva, hogy a Vissza gombbal ugyanoda térjünk vissza.
 * Nem hoz létre új előzménybejegyzést.
 */
export function useCimAllapot(kulcs: string, alap: string): [string, (v: string) => void] {
  const [params, setParams] = useSearchParams();
  const beallit = (v: string) => {
    // a pillanatnyi címből indulunk, így egymás után több beállítás sem írja felül a másikat
    const uj = new URLSearchParams(window.location.search);
    if (v === alap) uj.delete(kulcs);
    else uj.set(kulcs, v);
    setParams(uj, { replace: true });
  };
  return [params.get(kulcs) ?? alap, beallit];
}
