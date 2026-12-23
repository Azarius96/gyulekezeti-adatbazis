import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { datumRo, hibaSzoveg, szamBol } from "../../lib/gyulEv";
import { Osszecsukhato, Pill, SzakaszFej, Uzenet } from "../../components/ui/Modul";
import { PageLoader } from "../../components/Loading";
import { FORRAS_NEV, szam, useLekeres, type JelentesAdat, type Meghatarozas, type MezoAllapot, type Szarmaztatott } from "./common";

const szoveges = (m: Meghatarozas, v: number | string | null | undefined): string => {
  if (v === null || v === undefined) return "";
  if (m.tipus === "datum") return datumRo(String(v));
  return typeof v === "number" ? szam(v) : v;
};
const mezobe = (v: number | string | null) => (v === null ? "" : typeof v === "number" ? String(v).replace(".", ",") : v);

/** A jelentés képletekkel számolt sorai fejezetenként (csak tájékoztatásul, nem szerkeszthetők). */
function szamolt(fej: number, d: Szarmaztatott): [string, number | null][] {
  if (fej === 1) return [["Lélekszám dec. 31-én (férfi)", d.lelekF], ["Lélekszám dec. 31-én (nő)", d.lelekN], ["Lélekszám dec. 31-én", d.lelek], ["Családok száma dec. 31-én", d.csaladOsszes]];
  if (fej === 2) return [["Szolgálatok száma összesen", d.szolgalatOsszes], ["Úrvacsorával élt átlag (együtt)", d.urvEgyutt]];
  if (fej === 3) return [["Bibliaórák összesen", d.bibliaoraOsszes]];
  if (fej === 7) return [["Egy lélekre eső járulék", d.fenntartasLelkenkent], ["Egy lélekre eső perselypénz", d.perselyLelkenkent], ["d. Egyenleg (a+b-c)", d.egyenleg], ["g. Zárás (d+e-f)", d.zaras]];
  if (fej === 8) return [["Ingatlanokra fordított összeg (A+B+C)", d.ingatlanOsszes]];
  return [];
}

function Mezo({ m, a, piszkos, valtoztat, visszavon, szerkeszthet }: {
  m: Meghatarozas;
  a: MezoAllapot;
  /** a még el nem mentett beírás; `undefined` = nincs */
  piszkos: string | undefined;
  valtoztat: (v: string) => void;
  visszavon: () => void;
  szerkeszthet: boolean;
}) {
  const id = `al-${m.kulcs}`;
  const ertek = piszkos ?? mezobe(a.kezi);
  const kezi = ertek !== "";
  const auto = a.auto ? szoveges(m, a.auto.ertek) : "";
  const szeles = m.tipus === "szoveg" && (m.max ?? 0) >= 200;
  const kozos = { id, disabled: !szerkeszthet, value: ertek };

  return (
    <div className={`field mn-adat${szeles ? " mn-adat--szeles" : ""}`} data-kulcs={m.kulcs}>
      <label htmlFor={id}>{m.pont ? `${m.pont} ` : ""}{m.cimke}</label>
      {m.tipus === "valaszto" ? (
        <select {...kozos} onChange={(e) => valtoztat(e.target.value)}>
          <option value="">{a.auto ? `Automatikus: ${auto}` : "– nincs megadva –"}</option>
          {m.lehetosegek!.map((l) => <option key={l} value={l}>{l}</option>)}
        </select>
      ) : m.tipus === "szoveg" && szeles ? (
        <textarea {...kozos} rows={m.max! > 200 ? 4 : 2} maxLength={m.max} placeholder={auto} onChange={(e) => valtoztat(e.target.value)} />
      ) : (
        <input
          {...kozos}
          type={m.tipus === "datum" ? "date" : "text"}
          inputMode={m.tipus === "egesz" ? "numeric" : m.tipus === "penz" || m.tipus === "tizedes" ? "decimal" : undefined}
          maxLength={m.max}
          placeholder={auto}
          onChange={(e) => valtoztat(m.tipus === "egesz" ? e.target.value.replace(/\D/g, "") : m.tipus === "penz" || m.tipus === "tizedes" ? e.target.value.replace(m.negativ ? /[^\d.,-]/g : /[^\d.,]/g, "") : e.target.value)}
        />
      )}
      <div className="mn-forras">
        {piszkos !== undefined ? (
          <Pill tone="figyelem">nincs mentve</Pill>
        ) : kezi ? (
          <Pill tone="info" title="Kézzel beírt érték; a program nem írja felül">kézi</Pill>
        ) : a.auto ? (
          <Pill tone="ok" title="Automatikus érték; beírással felülírható">{`automatikus – ${FORRAS_NEV[a.auto.forras]}`}</Pill>
        ) : (
          <Pill>üres</Pill>
        )}
        {kezi && a.auto && <span className="kv-halvany">automatikus: {auto}</span>}
        {kezi && szerkeszthet && <button type="button" className="mn-link" onClick={() => valtoztat("")}>{a.auto ? "vissza az automatikusra" : "törlés"}</button>}
        {piszkos !== undefined && <button type="button" className="mn-link" onClick={visszavon}>mégse</button>}
        {a.javaslatok?.map((j) => (
          <span key={j.cimke} className="kv-halvany">
            {j.cimke}: {szoveges(m, j.ertek)}
            {szerkeszthet && szoveges(m, j.ertek) !== (kezi ? ertek : auto) && <button type="button" className="mn-link" onClick={() => valtoztat(mezobe(j.ertek))}>átveszem</button>}
          </span>
        ))}
      </div>
      {m.sugo && <div className="mn-sugo">{m.sugo}</div>}
    </div>
  );
}

export function AdatlapFul({ gyulekezetId, ev, szerkeszthet }: { gyulekezetId: string; ev: number; szerkeszthet: boolean }) {
  const { adat, hiba, betolt } = useLekeres<JelentesAdat>(`/api/munkanaplo/jelentes?gyulekezetId=${gyulekezetId}&ev=${ev}`);
  const [piszkos, setPiszkos] = useState<Record<string, string>>({});
  const [nyitva, setNyitva] = useState<Record<number, boolean>>({ 0: true });
  const [uzenet, setUzenet] = useState<{ tone: "ok" | "hiba"; szoveg: string } | null>(null);
  const [mentes, setMentes] = useState(false);
  const db = Object.keys(piszkos).length;

  // a lap elhagyása előtt figyelmeztet, ha van el nem mentett beírás
  useEffect(() => {
    if (db === 0) return;
    const f = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", f);
    return () => window.removeEventListener("beforeunload", f);
  }, [db]);

  if (hiba) return <Uzenet tone="hiba">{hiba}</Uzenet>;
  if (!adat) return <PageLoader compact />;

  async function kuld(valtozasok: Record<string, number | string | null>, siker: string) {
    setMentes(true);
    setUzenet(null);
    try {
      await api.patch("/api/munkanaplo/adatlap", { gyulekezetId, ev, valtozasok });
      setPiszkos({});
      setUzenet({ tone: "ok", szoveg: siker });
      betolt();
    } catch (e) {
      setUzenet({ tone: "hiba", szoveg: hibaSzoveg(e) });
    } finally {
      setMentes(false);
    }
  }

  function ment() {
    const valtozasok: Record<string, number | string | null> = {};
    for (const [kulcs, v] of Object.entries(piszkos)) {
      const m = adat!.meghatarozasok.find((x) => x.kulcs === kulcs)!;
      if (v.trim() === "") valtozasok[kulcs] = null;
      else if (m.tipus === "egesz" || m.tipus === "penz" || m.tipus === "tizedes") {
        const n = szamBol(v);
        if (n === null) return setUzenet({ tone: "hiba", szoveg: `${m.cimke}: érvénytelen szám` });
        valtozasok[kulcs] = n;
      } else valtozasok[kulcs] = v;
    }
    void kuld(valtozasok, "Elmentve");
  }

  function rogzit() {
    const valtozasok = Object.fromEntries(Object.entries(adat!.mezok).filter(([, a]) => a.kezi === null && a.auto).map(([k, a]) => [k, a.auto!.ertek]));
    const n = Object.keys(valtozasok).length;
    if (n === 0) return setUzenet({ tone: "ok", szoveg: "Nincs rögzítendő automatikus érték." });
    if (!window.confirm(`${n} automatikus érték rögzítése kézi értékként a(z) ${ev}. évre? Ezután a napló és a nyilvántartás változásai nem módosítják őket (mezőnként visszaállíthatók).`)) return;
    void kuld(valtozasok, `${n} érték rögzítve`);
  }

  return (
    <div className="stack">
      <SzakaszFej cim={`Adatlap ${ev}`} leiras="A lelkészi jelentés kitöltendő adatai. A zöld jelű értékek automatikusak (munkanaplóból, nyilvántartásból, könyvelésből vagy az előző évből); amit beírsz, az kézi érték, és a program nem írja felül.">
        {szerkeszthet && <button type="button" className="btn btn-secondary" onClick={rogzit} disabled={mentes || db > 0}>Automatikus értékek rögzítése</button>}
      </SzakaszFej>
      {adat.figyelmeztetesek.map((f) => <Uzenet key={f} tone="figyelem">{f}</Uzenet>)}

      {adat.fejezetek.map((cim, fej) => {
        const mezok = adat.meghatarozasok.filter((m) => m.fej === fej);
        const osszeg = szamolt(fej, adat.szarmaztatott);
        const kezi = mezok.filter((m) => adat.mezok[m.kulcs].kezi !== null).length;
        const kitoltott = mezok.filter((m) => adat.mezok[m.kulcs].ertek !== null).length;
        return (
          <Osszecsukhato
            key={cim}
            cim={<>{cim} <span className="kv-halvany">({kitoltott}/{mezok.length} kitöltve{kezi ? `, ${kezi} kézi` : ""})</span></>}
            nyitva={!!nyitva[fej]}
            valt={() => setNyitva((n) => ({ ...n, [fej]: !n[fej] }))}
          >
            <div className="mn-adat-racs">
              {mezok.map((m) => (
                <Mezo
                  key={m.kulcs}
                  m={m}
                  a={adat.mezok[m.kulcs]}
                  szerkeszthet={szerkeszthet}
                  piszkos={piszkos[m.kulcs]}
                  valtoztat={(v) => {
                    setUzenet(null);
                    // ami a tárolttal azonos, az nem módosítás
                    setPiszkos(({ [m.kulcs]: _, ...tobbi }) => (v === mezobe(adat.mezok[m.kulcs].kezi) ? tobbi : { ...tobbi, [m.kulcs]: v }));
                  }}
                  visszavon={() => setPiszkos(({ [m.kulcs]: _, ...tobbi }) => tobbi)}
                />
              ))}
            </div>
            {osszeg.length > 0 && (
              <div className="mn-szamolt">
                {osszeg.map(([c, v]) => <span key={c}>{c}: <strong>{v === null ? "–" : szam(v)}</strong></span>)}
              </div>
            )}
          </Osszecsukhato>
        );
      })}

      {uzenet && <Uzenet tone={uzenet.tone}>{uzenet.szoveg}</Uzenet>}
      {szerkeszthet && db > 0 && (
        <div className="card mn-mentosav">
          <strong>{db} módosítás nincs mentve</strong>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn btn-secondary" onClick={() => setPiszkos({})} disabled={mentes}>Elvetés</button>
            <button type="button" className="btn" onClick={ment} disabled={mentes}>Mentés</button>
          </div>
        </div>
      )}
    </div>
  );
}
