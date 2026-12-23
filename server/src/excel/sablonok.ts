/** A kitöltendő, üres Excel-sablonok (server/assets/sablonok; a Docker-kép `COPY server server` lépése viszi be). */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// a src/excel és a lefordított dist/excel is a server/ mappából számítva ugyanide mutat
export const SABLON_MAPPA = fileURLToPath(new URL("../../assets/sablonok/", import.meta.url));

export type SablonNev = "adatok" | "kimutatasok" | "iktato" | "utalvany" | "elszamolas" | "anyagraktar" | "munkanaplo";

export const sablon = (nev: SablonNev): Buffer => readFileSync(`${SABLON_MAPPA}${nev}.xlsx`);
