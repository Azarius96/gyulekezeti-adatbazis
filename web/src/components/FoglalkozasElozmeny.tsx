import { useEffect, useState } from "react";
import { api } from "../lib/api";

interface Valtozas {
  foglalkozas: string | null;
  mikortol: string | null;
  ki: string | null;
}

const datum = (iso: string) => new Date(iso).toLocaleDateString("hu-HU");

/**
 * A korábbi foglalkozások (ha egy új foglalkozást rögzítenek, a régi megmarad): "Korábban: tanár (2024. 05. 02-ig)".
 * A változás-naplóból jön, az aktuális érték nem szerepel benne. Ha nincs korábbi érték, semmit nem jelenít meg.
 */
export function FoglalkozasElozmeny({ personId, frissites }: { personId: string; /** Változáskor újratölt (pl. mentés után). */ frissites?: unknown }) {
  const [valtozasok, setValtozasok] = useState<Valtozas[]>([]);
  useEffect(() => {
    let el = true;
    api
      .get<Valtozas[]>(`/api/persons/${personId}/foglalkozas-tortenet`)
      .then((v) => el && setValtozasok(v))
      .catch(() => el && setValtozasok([]));
    return () => {
      el = false;
    };
  }, [personId, frissites]);

  // minden korábbi (nem üres) érték addig volt érvényben, amíg a következő változás rögzítésre nem került
  const korabbiak = valtozasok
    .slice(0, -1)
    .map((v, i) => ({ foglalkozas: v.foglalkozas, meddig: valtozasok[i + 1].mikortol }))
    .filter((v): v is { foglalkozas: string; meddig: string | null } => !!v.foglalkozas);
  if (korabbiak.length === 0) return null;
  return (
    <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>
      Korábban: {korabbiak.reverse().map((k) => (k.meddig ? `${k.foglalkozas} (${datum(k.meddig)}-ig)` : k.foglalkozas)).join("; ")}
    </span>
  );
}
