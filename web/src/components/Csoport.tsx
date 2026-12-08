import type { ReactNode } from "react";

/** Kinek az adatai: ez adja a keret színét, hogy az apára, az anyára és a többire vonatkozó rész elsőre elváljon. */
export type CsoportFajta = "apa" | "anya" | "hazastars" | "semleges";

/** Az űrlap (vagy adatlap) egy címmel ellátott, keretezett mezőcsoportja; a benne lévő mezők egymás mellé kerülnek. */
export function Csoport({ cim, fajta = "semleges", children }: { cim: string; fajta?: CsoportFajta; children: ReactNode }) {
  return (
    <div className={`csoport csoport-${fajta}`} role="group" aria-label={cim}>
      <div className="csoport-cim">{cim}</div>
      <div className="csoport-racs">{children}</div>
    </div>
  );
}
