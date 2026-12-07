export type TeendoAllapot = "lejart" | "hamarosan" | "folyamatos" | "tavoli" | "teljesitve";

export interface TeendoStatus {
  /** Az alkalom azonosítója - a teljesítés ezzel és az évvel tárolódik. */
  id: string;
  teendoId: string;
  ev: number;
  cim: string;
  rovidLeiras: string;
  kanonHivatkozas: string;
  reszletes: string;
  gyakorisag: string;
  link?: string;
  hataridoDatum: string | null;
  allapot: TeendoAllapot;
  teljesitveDatuma: string | null;
  kovetkezo: { cim: string; datum: string } | null;
  elmaradt: { id: string; ev: number; nev: string }[];
}

export interface TeendoGyulekezetGroup {
  gyulekezetId: string;
  gyulekezetNev: string;
  teendok: TeendoStatus[];
}

export const teendoDatum = (iso: string) => new Date(iso).toLocaleDateString("hu-HU", { year: "numeric", month: "long", day: "numeric" });
