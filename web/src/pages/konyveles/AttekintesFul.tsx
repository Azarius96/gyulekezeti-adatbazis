import { useState } from "react";
import { HONAPOK, atvezetes, datumHu, elojeles, kerek, penz, tetelNev, type EvAdat, type Tabla } from "./common";
import { StatKartya, StatRacs } from "../../components/ui/Modul";
import { IconLedger, IconScale, IconTrendDown, IconTrendUp, IconWallet } from "../../components/icons";

interface Props {
  adat: EvAdat;
  tabla: Tabla;
  konyvre: () => void;
}

const HONAP_ROVID = HONAPOK.map((h) => h.slice(0, 3));

/** Az év egy pillantásra: egyenlegek, havi bevétel és kiadás, az egyenleg alakulása, fő kiadások, utolsó mozgások. */
export function AttekintesFul({ adat, tabla, konyvre }: Props) {
  const [mutat, setMutat] = useState<number | null>(null);
  const bankok = new Set(adat.szamlak.filter((s) => s.tipus === "BANK").map((s) => s.id));
  const nyito = (bank: boolean) => adat.szamlak.filter((s) => bankok.has(s.id) === bank).reduce((o, s) => o + s.kezdoEgyenleg, 0);
  const mozgas = (bank: boolean) => adat.tetelek.filter((t) => bankok.has(t.szamlaId) === bank).reduce((o, t) => o + elojeles(t), 0);
  const kassza = kerek(nyito(false) + mozgas(false));
  const bank = kerek(nyito(true) + mozgas(true));
  // a saját számlák közötti átvezetés nem bevétel és nem kiadás
  const valodi = adat.tetelek.filter((t) => !atvezetes(t));
  const osszeg = (lista: typeof valodi, irany: "BEVETEL" | "KIADAS") => kerek(lista.filter((t) => t.irany === irany).reduce((o, t) => o + t.osszeg, 0));
  const bevetel = osszeg(valodi, "BEVETEL");
  const kiadas = osszeg(valodi, "KIADAS");

  const honapok = HONAPOK.map((nev, i) => {
    const h = valodi.filter((t) => Number(t.datum.slice(5, 7)) === i + 1);
    return { nev, be: osszeg(h, "BEVETEL"), ki: osszeg(h, "KIADAS") };
  });
  const csucs = Math.max(1, ...honapok.flatMap((h) => [h.be, h.ki]));
  let futo = nyito(false) + nyito(true);
  const egyenlegek = [{ nev: "Nyitó", ertek: kerek(futo) }];
  HONAPOK.forEach((nev, i) => {
    futo += adat.tetelek.filter((t) => Number(t.datum.slice(5, 7)) === i + 1).reduce((o, t) => o + elojeles(t), 0);
    egyenlegek.push({ nev, ertek: kerek(futo) });
  });
  const also = Math.min(0, ...egyenlegek.map((e) => e.ertek));
  const felso = Math.max(1, ...egyenlegek.map((e) => e.ertek));
  const x = (i: number) => 10 + (i * 580) / (egyenlegek.length - 1);
  const y = (v: number) => 10 + ((felso - v) * 140) / (felso - also);

  const kodok = new Map<string, number>();
  for (const t of valodi) if (t.irany === "KIADAS" && t.tetelKod) kodok.set(t.tetelKod, (kodok.get(t.tetelKod) ?? 0) + t.osszeg);
  const top = [...kodok].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const utolso = [...valodi].sort((a, b) => b.datum.localeCompare(a.datum) || b.sor - a.sor).slice(0, 8);

  return (
    <div className="stack">
      <StatRacs>
        <StatKartya cim="Kassza egyenleg" ertek={penz(kassza)} egyseg="lej" ikon={IconWallet} szin="green" alcim="készpénz" veszely={kassza < 0} onClick={konyvre} />
        <StatKartya cim="Bank egyenleg" ertek={penz(bank)} egyseg="lej" ikon={IconLedger} szin="teal" alcim="bankszámlák" veszely={bank < 0} onClick={konyvre} />
        <StatKartya cim="Összes egyenleg" ertek={penz(kerek(kassza + bank))} egyseg="lej" ikon={IconScale} szin="blue" alcim="kassza + bank" />
        <StatKartya cim={`Bevétel (${adat.ev})`} ertek={penz(bevetel)} egyseg="lej" ikon={IconTrendUp} szin="green" alcim="átvezetés nélkül" />
        <StatKartya cim={`Kiadás (${adat.ev})`} ertek={penz(kiadas)} egyseg="lej" ikon={IconTrendDown} szin="orange" alcim="átvezetés nélkül" />
        <StatKartya cim="Eredmény" ertek={penz(kerek(bevetel - kiadas))} egyseg="lej" ikon={IconScale} szin={bevetel < kiadas ? "orange" : "green"} alcim="bevétel − kiadás" />
      </StatRacs>

      <section className="card kv-diagram">
        <div className="kv-diagram-fej">
          <h3>Havi bevétel és kiadás ({adat.ev})</h3>
          <span className="kv-jelmagy"><i className="kv-jm-be" /> Bevétel <i className="kv-jm-ki" /> Kiadás</span>
        </div>
        <p className="kv-diagram-ertek" aria-live="polite">
          {mutat === null
            ? `Legmagasabb havi érték: ${penz(csucs === 1 ? 0 : csucs)} lej – vidd az egeret egy hónap fölé a pontos összegekért.`
            : `${honapok[mutat].nev}: bevétel ${penz(honapok[mutat].be)} lej · kiadás ${penz(honapok[mutat].ki)} lej`}
        </p>
        <div className="kv-oszlopok" onMouseLeave={() => setMutat(null)}>
          {honapok.map((h, i) => (
            <button type="button" key={h.nev} className="kv-oszlop" onMouseEnter={() => setMutat(i)} onFocus={() => setMutat(i)} aria-label={`${h.nev}: bevétel ${penz(h.be)}, kiadás ${penz(h.ki)} lej`}>
              <span className="kv-rudak">
                <i className="kv-rud-be" style={{ height: `${(Math.max(0, h.be) / csucs) * 100}%` }} />
                <i className="kv-rud-ki" style={{ height: `${(Math.max(0, h.ki) / csucs) * 100}%` }} />
              </span>
              <span>{HONAP_ROVID[i]}</span>
            </button>
          ))}
        </div>
      </section>

      <div className="kv-ketto">
        <section className="card kv-diagram">
          <h3>Az egyenleg alakulása (kassza + bank)</h3>
          <svg viewBox="0 0 600 160" role="img" aria-label={`Egyenleg a hónapok végén, nyitó ${penz(egyenlegek[0].ertek)}, év vége ${penz(egyenlegek[12].ertek)} lej`}>
            <line x1="10" x2="590" y1={y(0)} y2={y(0)} stroke="var(--color-border-strong)" />
            <polyline fill="none" stroke="var(--color-primary)" strokeWidth="2" points={egyenlegek.map((e, i) => `${x(i)},${y(e.ertek)}`).join(" ")} />
            {egyenlegek.map((e, i) => (
              <circle key={e.nev} cx={x(i)} cy={y(e.ertek)} r="5" fill="var(--color-primary)" stroke="var(--glass-bg)" strokeWidth="2">
                <title>{`${e.nev}: ${penz(e.ertek)} lej`}</title>
              </circle>
            ))}
          </svg>
          <div className="kv-diagram-lab">
            <span>Nyitó: {penz(egyenlegek[0].ertek)}</span>
            <span>Záró: {penz(egyenlegek[12].ertek)} lej</span>
          </div>
        </section>
        <section className="card kv-diagram">
          <h3>Legnagyobb kiadási tételek</h3>
          {top.length === 0 && <p className="kv-halvany">Még nincs kiadás ebben az évben.</p>}
          {top.map(([kod, o]) => (
            <div key={kod} className="kv-top">
              <div className="kv-top-sor">
                <span>{kod} – {tetelNev(tabla, kod).hu}</span>
                <strong>{penz(kerek(o))}</strong>
              </div>
              <div className="kv-top-sin"><i style={{ width: `${Math.max(2, (o / top[0][1]) * 100)}%` }} /></div>
            </div>
          ))}
        </section>
      </div>

      <section className="card kv-diagram">
        <div className="kv-diagram-fej">
          <h3>Legutóbbi mozgások</h3>
          <button type="button" className="btn btn-secondary btn-sm" onClick={konyvre}>Pénztárkönyv megnyitása</button>
        </div>
        {utolso.length === 0 && <p className="kv-halvany">Még nincs tétel ebben az évben.</p>}
        {utolso.map((t) => (
          <div key={t.id} className="kv-mozgas">
            <span className="kv-datum">{datumHu(t.datum)}</span>
            <span className="kv-mozgas-nev">{t.nev || t.megjegyzes || tetelNev(tabla, t.tetelKod).hu}</span>
            <strong className={t.irany === "BEVETEL" ? "kv-bev" : "kv-kia"}>{t.irany === "BEVETEL" ? "+" : "−"}{penz(t.osszeg)}</strong>
          </div>
        ))}
      </section>
    </div>
  );
}
