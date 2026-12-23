import { datumRo } from "../../lib/gyulEv";
import { TOMB_LAP, type NyugtatombAdat, type Tomb } from "../../lib/nyugtatomb";
import { KisStat, Pill, SzakaszFej, TablaKartya, UresSor } from "../../components/ui/Modul";
import { IconBox } from "../../components/icons";

const ALLAPOT: Record<Tomb["allapot"], { cim: string; tone: "ok" | "info" | "figyelem" | "muted" }> = {
  RAKTARON: { cim: "Raktáron", tone: "ok" },
  KIADVA: { cim: "Kiadva", tone: "info" },
  HASZNALATBAN: { cim: "Használatban", tone: "figyelem" },
  BETELT: { cim: "Betelt", tone: "muted" },
  LEZARVA: { cim: "Lezárva", tone: "muted" },
};

/** A megvett nyugtatömbök: melyik sorszámtól meddig tart, kié, és hány lapja került már a könyvbe. */
export function TombFul({ adat }: { adat: NyugtatombAdat }) {
  // a legfrissebb felül
  const lista = [...adat.tombok].reverse();
  const sajat = adat.tombok.filter((t) => t.sajat && t.vetel);
  return (
    <div className="stack">
      <SzakaszFej
        cim="Nyugtatömbök"
        leiras={`Egy tömb ${TOMB_LAP} lap. A listát a raktár bevételezéseinek és kiadásainak sorszámtartománya adja; a felhasznált lapokat a könyvelt nyugtaszámok.`}
      >
        {adat.tombok.filter((t) => t.enyem && t.allapot === "HASZNALATBAN").map((t) => (
          <KisStat key={t.tol} cim="Használatban" ertek={`${t.tol}–${t.ig}`} nagy />
        ))}
        <KisStat cim="Megvett tömb" ertek={String(sajat.length)} nagy />
        <KisStat cim="Raktáron" ertek={adat.raktaron === null ? "–" : String(adat.raktaron).replace(".", ",")} nagy />
        {adat.kovetkezoSzam && <KisStat cim="Következő nyugta" ertek={adat.kovetkezoSzam} nagy />}
      </SzakaszFej>

      <TablaKartya szoveg="Nyugtatömbök">
        <table className="kv-tabla">
          <thead>
            <tr><th>Sorszám</th><th>Bevételezve</th><th>Kiadva</th><th className="r">Könyvelt lap</th><th>Utolsó szám</th><th>Állapot</th></tr>
          </thead>
          <tbody>
            {lista.length === 0 && (
              <UresSor colSpan={6} ikon={IconBox} cim="Még nincs nyugtatömb" leiras="Vegyél fel „Nyugtatömb” nevű anyagot, és a bevételezésnél add meg a sorszámtartományt (pl. 21001-21500)." />
            )}
            {lista.map((t) => (
              <tr key={`${t.raktar}-${t.tol}`}>
                <td style={{ fontWeight: 700, whiteSpace: "nowrap" }}>{t.tol}–{t.ig}</td>
                <td>{t.vetel ? <>{datumRo(t.vetel.datum)}{t.sajat ? "" : ` · ${t.raktar}`}</> : "–"}</td>
                <td>{t.kiadas ? <>{datumRo(t.kiadas.datum)}{t.kiadas.partner ? ` · ${t.kiadas.partner}` : ""}</> : "–"}</td>
                <td className="r">{t.hasznalt} / {t.ig - t.tol + 1}</td>
                <td>{t.utolsoSzam ?? "–"}</td>
                <td>
                  <Pill tone={ALLAPOT[t.allapot].tone}>{ALLAPOT[t.allapot].cim}</Pill>
                  {t.allapot === "LEZARVA" && t.utolsoSzam !== null && t.utolsoSzam < t.ig && <div className="kv-halvany">{t.ig - t.utolsoSzam} lap maradt</div>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TablaKartya>
    </div>
  );
}
