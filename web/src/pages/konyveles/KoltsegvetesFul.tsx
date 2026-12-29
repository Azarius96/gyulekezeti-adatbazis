import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { api } from "../../lib/api";
import { parsePenz, penz, sorokSzamitasa, useFejlec, type Tabla } from "./common";
import { koltsegvetesNyomtat } from "./nyomtatvanyok";
import { JovahagyasUrlap, type Jovahagyas } from "./JovahagyasUrlap";
import { Pill, TablaKartya, TabSav, Uzenet, type FulDef } from "../../components/ui/Modul";
import { PageLoader } from "../../components/Loading";
import { BillentyuSugo } from "../../components/gyors/BillentyuSugo";
import { IconPrinter } from "../../components/icons";
import { fnv } from "./nyomtatasiRend";
import { megjelol, useNyomtatasAllapot } from "./useNyomtatas";

interface KvAdat {
  ev: number;
  verziok: Record<number, Record<string, number>>;
  jovahagyasok: Record<string, Jovahagyas>;
}

interface Javaslat {
  sorok: Record<string, number>;
  teny: Record<string, number>;
  tol: string;
  ig: string;
}

const VERZIOK: FulDef<string>[] = [
  { id: "0", cim: "Költségvetés" },
  { id: "1", cim: "1. módosítás" },
  { id: "2", cim: "2. módosítás" },
  { id: "3", cim: "3. módosítás" },
];

const szoveg = (v: number | undefined) => (v ? String(v).replace(".", ",") : "");
const mezok = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, szoveg(v)]));
/** Üres mező = 0; érvénytelen beírásnál NaN (a mentés ilyenkor megáll, nem lesz belőle csendben 0). */
const szam = (s: string) => (s.trim() === "" ? 0 : parsePenz(s));

/**
 * Az évi költségvetés (kezdő) és a három módosítás; a módosítás a kezdő költségvetéshez hozzáadódó különbözet.
 * A még üres változat a könyvelésből előre kitöltve nyílik meg; a javaslat csak a Mentés gombra kerül be.
 * A mentett változat zárolt (csak megerősített feloldással módosítható), és csak a mentett állapot nyomtatható,
 * így a kinyomtatott példány egyezik az alkalmazással.
 */
export function KoltsegvetesFul({ gyulekezetId, gyulekezetNev, ev, tabla, szerkeszthet }: { gyulekezetId: string; gyulekezetNev: string; ev: number; tabla: Tabla; szerkeszthet: boolean }) {
  const [adat, setAdat] = useState<KvAdat | null>(null);
  const [verzio, setVerzio] = useState(0);
  const [ertek, setErtek] = useState<Record<string, string>>({});
  const [uzenet, setUzenet] = useState<{ szoveg: string; hiba: boolean } | null>(null);
  const [valtozott, setValtozott] = useState(false);
  /** A mezőkben lévő, még nem mentett javaslat (null: a mentett állapot látszik). */
  const [javasolt, setJavasolt] = useState(false);
  const [javaslat, setJavaslat] = useState<Javaslat | null>(null);
  /** A mentett változat feloldása: "kerdes" = megerősítésre vár, "igen" = szerkeszthető a következő mentésig. */
  const [feloldas, setFeloldas] = useState<"nem" | "kerdes" | "igen">("nem");
  const nyomtatas = useNyomtatasAllapot(gyulekezetId, ev);
  const fejlec = useFejlec(gyulekezetId);
  /** Az egyházmegye részére fenntartott tételek: ide az egyházközség nem tervezhet (a szerver is elutasítja). */
  const tiltott = useMemo(() => new Set(fejlec?.tiltott ?? []), [fejlec]);

  useEffect(() => {
    setAdat(null);
    api.get<KvAdat>(`/api/konyveles/koltsegvetes?gyulekezetId=${gyulekezetId}&ev=${ev}`).then(setAdat).catch(() => setUzenet({ szoveg: "Nem sikerült betölteni a költségvetést", hiba: true }));
  }, [gyulekezetId, ev]);

  // csak az összegek (verziok) változására töltjük újra a mezőket: a jóváhagyási adatok mentése ne törölje a mentetlen beírásokat
  const verziok = adat?.verziok;
  useEffect(() => {
    if (!verziok) return;
    const forras = verziok[verzio] ?? {};
    setErtek(mezok(forras));
    setValtozott(false);
    setJavasolt(false);
    setJavaslat(null);
    setFeloldas("nem");
    let elavult = false;
    const jov = adat?.jovahagyasok[`KV${verzio}`];
    // csak az üres, még jóvá nem hagyott változat töltődik ki; a módosítás akkor, ha az előző változat már mentve van
    const toltheto = Object.keys(forras).length === 0 && !jov?.gyulesDatuma && !jov?.hatarozatSzam && (verzio === 0 || Object.keys(verziok[verzio - 1] ?? {}).length > 0);
    api
      .get<Javaslat>(`/api/konyveles/koltsegvetes/javaslat?gyulekezetId=${gyulekezetId}&ev=${ev}&verzio=${verzio}`)
      .then((j) => {
        if (elavult) return;
        setJavaslat(j);
        if (toltheto && szerkeszthet && Object.keys(j.sorok).length > 0) {
          setErtek(mezok(j.sorok));
          setValtozott(true);
          setJavasolt(true);
        }
      })
      .catch(() => {});
    return () => {
      elavult = true;
    };
  }, [verziok, verzio]);

  /** Mentett (van eltárolt sora) változat: zárolt, amíg fel nem oldják. */
  const mentett = Object.keys(adat?.verziok[verzio] ?? {}).length > 0;
  const zarolt = mentett && feloldas !== "igen";
  const irhato = szerkeszthet && !zarolt;
  /** A későbbi, már mentett módosítások erre a változatra épülnek. */
  const raepul = [1, 2, 3].filter((v) => v > verzio && Object.keys(adat?.verziok[v] ?? {}).length > 0);
  // a nyomtatott összegek ujjlenyomata: ez a változat és amire épül
  const lenyomat = fnv(JSON.stringify(Array.from({ length: verzio + 1 }, (_, v) => Object.entries(adat?.verziok[v] ?? {}).sort(([a], [b]) => a.localeCompare(b)))));
  const nyomtatvaJel = nyomtatas?.jelek.find((j) => j.fajta === "koltsegvetes" && j.kulcs === `${ev}|${verzio}`);
  const nyomtathato = mentett && !valtozott;

  /** A feloldás visszavonása: a mezők a mentett állapotra állnak vissza. */
  function visszazar() {
    setErtek(mezok(adat?.verziok[verzio] ?? {}));
    setValtozott(false);
    setJavasolt(false);
    setFeloldas("nem");
    setUzenet(null);
  }

  /** A javaslat újra a mezőkbe (a beírtak helyére); mentés csak a Mentés gombra. */
  function javaslatVissza() {
    if (!javaslat) return;
    if (Object.keys(javaslat.sorok).length === 0) return setUzenet({ szoveg: verzio === 0 ? "Nincs könyvelt adat a javaslathoz" : "Egyik tétel sem lépi túl a tervet", hiba: false });
    setErtek(mezok(javaslat.sorok));
    setValtozott(true);
    setJavasolt(true);
    setUzenet(null);
  }

  /** Egy sor alapja a javaslathoz: a tény, módosításnál a terv és a végleges összeg is. */
  function alap(kod: string): string | null {
    const teny = javaslat?.teny[kod] ?? 0;
    if (verzio === 0) return teny ? `tény: ${penz(teny)}` : null;
    let terv = 0;
    for (let v = 0; v < verzio; v++) terv += adat?.verziok[v]?.[kod] ?? 0;
    const m = szam(ertek[kod] ?? "");
    if (!terv && !teny && !m) return null;
    return `terv: ${penz(terv)} · tény: ${penz(teny)}${m && Number.isFinite(m) ? ` · végleges: ${penz(terv + m)}` : ""}`;
  }

  const szamolt = useMemo(() => {
    const t: Record<string, number> = {};
    const jo = (v: string) => (Number.isFinite(szam(v)) ? szam(v) : 0); // a megjelenített összegekben az érvénytelen beírás még 0
    for (const [k, v] of Object.entries(ertek)) if (k !== "S2" && k !== "S3") t[k] = jo(v);
    return sorokSzamitasa(tabla, t, jo(ertek.S2 ?? ""), jo(ertek.S3 ?? ""));
  }, [ertek, tabla]);

  /** Módosításnál: az előző költségvetés és a (mentetlen beírással együtt számolt) végleges költségvetés sorai. */
  const modOszlopok = useMemo(() => {
    if (verzio === 0 || !adat) return null;
    const elozo: Record<string, number> = {};
    for (let v = 0; v < verzio; v++) for (const [k, x] of Object.entries(adat.verziok[v] ?? {})) elozo[k] = Math.round(((elozo[k] ?? 0) + x) * 100) / 100;
    const jo = (v: string) => (Number.isFinite(szam(v)) ? szam(v) : 0);
    const kulcsok = new Set([...Object.keys(elozo), ...Object.keys(ertek)]);
    const veg: Record<string, number> = {};
    for (const k of kulcsok) veg[k] = Math.round(((elozo[k] ?? 0) + jo(ertek[k] ?? "")) * 100) / 100;
    const sz = (m: Record<string, number>) => {
      const t: Record<string, number> = {};
      for (const [k, v] of Object.entries(m)) if (k !== "S2" && k !== "S3") t[k] = v;
      return sorokSzamitasa(tabla, t, m.S2 ?? 0, m.S3 ?? 0);
    };
    return { elozo: sz(elozo), vegleges: sz(veg) };
  }, [adat, verzio, ertek, tabla]);

  async function ment() {
    const sorok: Record<string, number> = {};
    for (const [k, v] of Object.entries(ertek)) {
      const n = szam(v);
      if (!Number.isFinite(n)) {
        const sor = tabla.sorok.find((x) => x.kod === k || (k === "S2" && x.sor === 2) || (k === "S3" && x.sor === 3));
        setUzenet({ szoveg: `Érvénytelen összeg: „${v}” (${sor ? `${sor.sor}. sor, ` : ""}legfeljebb két tizedesjegy, pl. 1234,50) – nincs mentve`, hiba: true });
        return;
      }
      sorok[k] = n;
    }
    try {
      await api.put("/api/konyveles/koltsegvetes", { gyulekezetId, ev, verzio, sorok, feloldva: feloldas === "igen" });
      // a szerver a 0 összegű sorokat nem tárolja
      const tarolt = Object.fromEntries(Object.entries(sorok).filter(([, x]) => x !== 0));
      setAdat((a) => (a ? { ...a, verziok: { ...a.verziok, [verzio]: tarolt } } : a));
      setValtozott(false);
      setJavasolt(false);
      setUzenet({ szoveg: "Mentve és zárolva. Most kinyomtatható.", hiba: false });
    } catch (e) {
      setUzenet({ szoveg: e instanceof Error ? e.message : "A mentés nem sikerült", hiba: true });
    }
  }

  /** Az előző év végleges összegei (költségvetés + módosítások) az ÜRES mezőkbe; mentés csak a Mentés gombra. */
  async function elozoEvbol() {
    try {
      const elozo = await api.get<KvAdat>(`/api/konyveles/koltsegvetes?gyulekezetId=${gyulekezetId}&ev=${ev - 1}`);
      const osszeg: Record<string, number> = {};
      for (const v of Object.values(elozo.verziok)) for (const [k, x] of Object.entries(v)) osszeg[k] = Math.round(((osszeg[k] ?? 0) + x) * 100) / 100;
      // a pénzmaradvány (S2, S3) évről évre más: nem vesszük át
      const uj = Object.entries(osszeg).filter(([k, x]) => x !== 0 && k !== "S2" && k !== "S3" && !tiltott.has(k) && !(ertek[k] ?? "").trim());
      if (uj.length === 0) return setUzenet({ szoveg: `Nincs mit átvenni a(z) ${ev - 1}. évből`, hiba: false });
      setErtek((e) => ({ ...e, ...Object.fromEntries(uj.map(([k, x]) => [k, szoveg(x)])) }));
      setValtozott(true);
      setUzenet({ szoveg: `${uj.length} sor átvéve a(z) ${ev - 1}. évből – ellenőrizd, majd Mentés`, hiba: false });
    } catch (e) {
      setUzenet({ szoveg: e instanceof Error ? e.message : "Az előző év nem tölthető be", hiba: true });
    }
  }

  /** Táblázatos gépelés: Enter / ↓ a következő, ↑ az előző összegmező; Ctrl/⌘+S vagy Ctrl/⌘+Enter ment. */
  function mezoBillentyu(e: KeyboardEvent<HTMLElement>) {
    if ((e.ctrlKey || e.metaKey) && (e.key === "Enter" || e.code === "KeyS")) {
      e.preventDefault();
      if (valtozott && irhato) void ment();
      return;
    }
    const irany = e.key === "Enter" || e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!irany || !(e.target instanceof HTMLInputElement)) return;
    e.preventDefault();
    const mezok = [...e.currentTarget.querySelectorAll<HTMLInputElement>("input[data-kv]")];
    mezok[mezok.indexOf(e.target) + irany]?.focus();
  }

  const sorok = tabla.sorok.filter((s) => s.sor <= 113);
  const jov = adat?.jovahagyasok[`KV${verzio}`] ?? null;
  // a módosítás az előző jóváhagyott költségvetésre hivatkozik: a legutóbbi, már kitöltött jóváhagyás
  const elozoJov = (() => {
    for (let v = verzio - 1; v >= 0; v--) {
      const j = adat?.jovahagyasok[`KV${v}`];
      if (j && (j.gyulesDatuma || j.hatarozatSzam)) return j;
    }
    return null;
  })();

  return (
    <div className="stack" onKeyDown={mezoBillentyu}>
      <TabSav fulek={VERZIOK} ful={String(verzio)} setFul={(v) => { setVerzio(Number(v)); setUzenet(null); }} kicsi cimke="Költségvetés változata" />
      <Uzenet tone="info">
        {javasolt
          ? verzio === 0
            ? `Előre kitöltve az utolsó 12 hónap (${javaslat?.tol.replaceAll("-", ".")}–${javaslat?.ig.replaceAll("-", ".")}) alapján, 100 lejre felfelé kerekítve. Írd át, ahol kell, majd Mentés.`
            : "Előre kitöltve: azok a tételek emelkednek, amelyek túllépik a tervet. Írd át, ahol kell, majd Mentés."
          : verzio === 0
            ? "A presbitérium által elfogadott éves költségvetés."
            : Object.keys(adat?.verziok[verzio - 1] ?? {}).length === 0
              ? "Előbb mentsd el az előző változatot."
              : javaslat && Object.keys(javaslat.sorok).length === 0 && Object.keys(adat?.verziok[verzio] ?? {}).length === 0
                ? "Egyik tétel sem lépi túl a tervet – nem kell módosítás."
                : "Csak a változást kell megadni (emelés: pozitív, csökkentés: negatív)."}
      </Uzenet>
      {(modOszlopok?.vegleges[113] ?? (verzio === 0 ? szamolt[113] : 0) ?? 0) < 0 && <Uzenet tone="hiba">A tervezett kiadás több, mint a bevétel és a pénzmaradvány együtt.</Uzenet>}
      {!adat && !uzenet && <PageLoader compact />}

      {adat && (
      <TablaKartya szoveg="Költségvetési sorok">
        <table className="kv-tabla kv-tabla--urlap">
          <thead>
            <tr>
              <th>Sor</th>
              <th>Fejezet</th>
              <th>Megnevezés</th>
              <th className="r">{verzio === 0 ? "Összeg (lej)" : "Módosítás (lej)"}</th>
            </tr>
          </thead>
          <tbody>
            {sorok.map((s) => {
              const fenntartott = s.tipus === "tetel" && tiltott.has(s.kod);
              const szerkesztheto = (s.tipus === "tetel" && !fenntartott) || s.sor === 2 || s.sor === 3;
              const kulcs = s.sor === 2 ? "S2" : s.sor === 3 ? "S3" : s.kod;
              return (
                <tr key={s.sor} className={s.tipus === "csoport" || s.tipus === "osszeg" ? "kv-csoport" : undefined}>
                  <td>{s.sor}</td>
                  <td>{s.kod === "x" ? "" : s.kod}</td>
                  <td className="kv-tartalom">
                    {s.sor === 2 ? "Készpénz (kassza)" : s.sor === 3 ? "Bank" : s.hu}
                    {s.egyhazmegyei && " *"}
                    <div className="kv-halvany">{s.ro}</div>
                    {s.tipus === "tetel" && alap(s.kod) && <div className="kv-halvany">{alap(s.kod)}</div>}
                    {fenntartott && <div className="kv-halvany">Egyházmegye részére fenntartott tétel, egyházközség ide nem tervezhet.</div>}
                  </td>
                  <td className="r" style={{ width: 150 }}>
                    {szerkesztheto && irhato ? (
                      <input
                        style={{ textAlign: "right", width: 130 }}
                        inputMode="decimal"
                        data-kv
                        autoComplete="off"
                        aria-label={`${s.sor}. sor – ${s.sor === 2 ? "Készpénz" : s.sor === 3 ? "Bank" : s.hu}`}
                        aria-invalid={!Number.isFinite(szam(ertek[kulcs] ?? "")) || undefined}
                        onFocus={(e) => e.target.select()}
                        value={ertek[kulcs] ?? ""}
                        placeholder="0"
                        onChange={(e) => {
                          setErtek({ ...ertek, [kulcs]: e.target.value });
                          setValtozott(true);
                        }}
                      />
                    ) : (
                      <span style={{ fontWeight: szerkesztheto ? 400 : 700 }}>{(szerkesztheto || fenntartott) && !szamolt[s.sor] ? "" : penz(szamolt[s.sor] ?? 0)}</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TablaKartya>
      )}

      <div className="card kv-mentes-sav">
        {irhato && (
          <button className="btn" onClick={ment} disabled={!valtozott}>
            Mentés
          </button>
        )}
        {szerkeszthet && mentett && feloldas === "nem" && (
          <button type="button" className="btn btn-secondary" onClick={() => { setFeloldas("kerdes"); setUzenet(null); }}>
            Feloldás módosításhoz
          </button>
        )}
        {mentett && feloldas === "igen" && (
          <button type="button" className="btn btn-secondary" onClick={visszazar}>
            Mégse (visszazárás)
          </button>
        )}
        <button className="btn btn-secondary" disabled={!nyomtathato} title={nyomtathato ? undefined : "Nyomtatni a mentett változatot lehet"} onClick={() => {
            koltsegvetesNyomtat({
              gyulekezetNev, fejlec, tabla, ev, verzio, jov, elozoJov, ertekek: szamolt,
              elozo: modOszlopok?.elozo, vegleges: modOszlopok?.vegleges,
            });
            if (szerkeszthet) void megjelol(gyulekezetId, [{ fajta: "koltsegvetes", kulcs: `${ev}|${verzio}`, allapot: lenyomat }]);
          }}>
          <IconPrinter style={{ width: 20, height: 20 }} />
          Nyomtatás
        </button>
        {irhato && verzio === 0 && (
          <button type="button" className="btn btn-secondary" onClick={() => void elozoEvbol()} title="Az előző év összegei a még üres sorokba">
            {ev - 1}. évi összegek átvétele
          </button>
        )}
        {irhato && javaslat && !javasolt && (
          <button type="button" className="btn btn-secondary" onClick={javaslatVissza}>
            Javaslat kitöltése
          </button>
        )}
        {valtozott && <Pill tone="figyelem">{javasolt ? "Javaslat – még nincs mentve" : "Mentetlen módosítás"}</Pill>}
        {nyomtathato && nyomtatas && (
          nyomtatvaJel?.allapot === lenyomat
            ? <Pill tone="ok">Kinyomtatva – egyezik</Pill>
            : <Pill tone="figyelem">{nyomtatvaJel ? "Módosult – nyomtasd ki újra" : "Még nincs kinyomtatva"}</Pill>
        )}
        {uzenet && <Uzenet tone={uzenet.hiba ? "hiba" : "ok"}>{uzenet.szoveg}</Uzenet>}
      </div>

      {feloldas === "kerdes" && (
        <div className="card kv-mentes-sav" role="alertdialog" aria-label="Feloldás megerősítése">
          <span style={{ flexBasis: "100%" }}>
            Biztosan feloldod a mentett változatot? Ha módosítod, a korábban kinyomtatott példány már nem egyezik, újra ki kell nyomtatni.
            {raepul.length > 0 && ` A(z) ${raepul.join(", ")}. módosítás erre épül, annak a végösszegei is változnak.`}
          </span>
          <button type="button" className="btn" onClick={() => setFeloldas("igen")}>Igen, feloldom</button>
          <button type="button" className="btn btn-secondary" onClick={() => setFeloldas("nem")}>Mégse</button>
        </div>
      )}

      {irhato && adat && <BillentyuSugo mentes="következő sor" tovabbi={[["↑", "előző sor"], ["Ctrl+S", "mentés"]]} javaslat={false} />}

      <JovahagyasUrlap
        gyulekezetId={gyulekezetId}
        ev={ev}
        tipus={`KV${verzio}`}
        cim={verzio === 0 ? "A költségvetés jóváhagyása" : `Az ${verzio}. módosítás jóváhagyása`}
        kezdeti={jov}
        szerkeszthet={szerkeszthet}
        mentve={(j) => setAdat((a) => (a ? { ...a, jovahagyasok: { ...a.jovahagyasok, [`KV${verzio}`]: j } } : a))}
      />
    </div>
  );
}
