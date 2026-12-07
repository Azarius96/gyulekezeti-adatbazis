import { teendoDatum, type TeendoStatus } from "../lib/teendok";

/** Egy teendő alatt: a korábbi elmaradt alkalmak jelzése, illetve lejárat után a soron következő. */
export function TeendoKovetkezo({ teendo }: { teendo: Pick<TeendoStatus, "kovetkezo" | "elmaradt"> }) {
  const { elmaradt, kovetkezo } = teendo;
  return (
    <>
      {elmaradt.length > 0 && (
        <div style={{ color: "var(--color-danger)", fontSize: 13, fontWeight: 600 }}>
          Nincs teljesítve: {elmaradt.length > 3 ? `${elmaradt.length} korábbi alkalom` : elmaradt.map((e) => e.nev).join(", ")}
        </div>
      )}
      {kovetkezo && (
        <div style={{ fontSize: 13, marginTop: 4 }}>
          <strong>Következő teendő:</strong> {kovetkezo.cim} – {teendoDatum(kovetkezo.datum)}
        </div>
      )}
    </>
  );
}
