import type { Ugykorok } from "./common";
import { PageLoader } from "../../components/Loading";
import { Pill, TablaKartya, Uzenet } from "../../components/ui/Modul";

/** Az egyházközségi ügykörjegyzék 2024-től (B. szálas iratok és A. kötetes anyag); az iktatóban a kiemelt (iratgyűjtő) ügykörök választhatók. */
export function UgykorFul({ adat }: { adat: Ugykorok | null }) {
  if (!adat) return <PageLoader compact />;
  const iktathato = new Set(adat.iratgyujtok.map((g) => g.szam));
  const resz = (szint: "B" | "A", cim: string) => (
    <TablaKartya szoveg={cim}>
      <table className="kv-tabla kv-tabla--tordelt">
        <thead>
          <tr>
            <th colSpan={4} style={{ color: "var(--color-text)" }}>{cim}</th>
          </tr>
          <tr>
            <th>Szám</th>
            <th>Ügykör megnevezése</th>
            <th>Őrzés</th>
            <th><span className="csak-szeles">Iktatandó</span></th>
          </tr>
        </thead>
        <tbody>
          {adat.ugykorok
            .filter((u) => u.szint === szint)
            .map((u) => (
              <tr key={u.szam}>
                <td style={{ paddingLeft: u.szam.includes("/") ? 28 : 10, fontWeight: u.szam.includes("/") ? 400 : 600 }}>{u.szam}</td>
                <td>{u.nev}</td>
                <td>{u.megorzes === "EA" ? "É.Á." : u.megorzes === "FA" ? "F.Á." : ""}</td>
                <td>{szint === "B" && iktathato.has(u.szam) ? <Pill tone="ok">✓<span className="csak-szeles"> iktatandó</span></Pill> : ""}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </TablaKartya>
  );
  return (
    <div className="stack">
      <Uzenet tone="info">
        Csak a „✓ iktatandó” ügykörök iratait iktatjuk; a többit szám nélkül fűzzük le.
        <br />
        F.Á.: amíg az irattartó megtelik; É.Á.: évente lezárjuk.
      </Uzenet>
      {resz("B", "B. szálas iratok (iratgyűjtők)")}
      {resz("A", "A. kötetes anyag")}
    </div>
  );
}
