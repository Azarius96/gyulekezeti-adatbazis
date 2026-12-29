import { useMemo, useRef, useState, type DragEvent } from "react";
import { API_BASE, ApiError, api } from "../../lib/api";
import { PageLoader } from "../../components/Loading";
import { Pill, TablaKartya, Uzenet } from "../../components/ui/Modul";
import { datumHu, penz, tetelCsoportok, useFejlec, type Tabla } from "./common";

/**
 * Banki kivonat feltöltése: a PDF sorai előnézetben jelennek meg, a lelkész csak a tételt és a szöveget adja meg; az összeg és
 * a dátum a kivonatból jön (a szerver könyveléskor újra beolvassa a fájlt).
 */

type Allapot = "uj" | "konyvelve" | "benne" | "gyanus" | "torolve";

interface Sor {
  kulcs: string;
  datum: string;
  irany: "BEVETEL" | "KIADAS";
  osszeg: number;
  lej: number | null;
  lejBanktol: boolean;
  fajta: string;
  cim: string;
  partner: string;
  kozlemeny: string;
  leiras: string;
  partnerKulcs: string;
  allapot: Allapot;
  meglevo: { datum: string; osszeg: number; tetelKod: string | null; megjegyzes: string | null } | null;
  befizetesAznap: number | null;
  javaslat: { tipus: "tetel" | "atvezetes"; tetelKod: string | null; partnerSzamlaId: string | null; megjegyzes: string; nev: string; visszaterites: boolean; forras: "korabbi" | "szabaly" | null };
  kijelolve: boolean;
}

interface Egyenleg { nap: string; konyv: number; bank: number }

interface Elonezet {
  iban: string;
  valuta: string;
  szamlaId: string | null;
  ibanIsmert: boolean;
  szamlak: { id: string; kod: string; nev: string; tipus: "KASSZA" | "BANK"; valuta: string; iban: string | null }[];
  rendben: boolean;
  figyelmeztetesek: string[];
  egyenleg: Egyenleg | null;
  kivonatok: { fajl: string; szam: string | null; tol: string; ig: string; nyito: number | null; zaro: number | null; db: number; rendben: boolean; hibak: { nev: string; reszlet?: string }[]; fuggoben: string | null }[];
  sorok: Sor[];
}

interface Eredmeny {
  konyvelt: number;
  kihagyva: { datum: string; osszeg: number; ok: string }[];
  evek: number[];
  egyenleg: Egyenleg | null;
}

/** A felhasználó módosításai soronként (ami nincs benne, az a javaslat). `cel`: "k:kód" tétel, "a:számla" átvezetés, "v:kód" visszatérítés. */
interface Szerkesztes { kijelolve?: boolean; cel?: string; megjegyzes?: string; nev?: string }

async function kuld<T>(ut: string, mezok: Record<string, string>, fajlok: File[]): Promise<T> {
  const form = new FormData();
  for (const [k, v] of Object.entries(mezok)) form.append(k, v);
  for (const f of fajlok) form.append("fajl", f);
  const res = await fetch(`${API_BASE}${ut}`, { method: "POST", credentials: "include", body: form });
  if (!res.ok) {
    const torzs = await res.json().catch(() => null);
    throw new ApiError(typeof torzs?.error === "string" ? torzs.error : "Nem sikerült feldolgozni a kivonatot", res.status);
  }
  return res.json() as Promise<T>;
}

const javasoltCel = (s: Sor) => {
  const j = s.javaslat;
  if (j.tipus === "atvezetes") return j.partnerSzamlaId ? `a:${j.partnerSzamlaId}` : "";
  return j.tetelKod ? `${j.visszaterites ? "v" : "k"}:${j.tetelKod}` : "";
};

const FAJTA: Record<string, string> = {
  DIJ: "Banki díj", KAMAT: "Kamat", KESZPENZ_BE: "Készpénzbefizetés a bankba", KESZPENZ_KI: "Készpénzfelvétel",
  KARTYA: "Kártyás fizetés", VISSZATERITES: "Visszatérítés", VALTAS: "Valutaváltás",
};
const fajtaNev = (s: Sor) => (s.fajta === "ATUTALAS" ? (s.irany === "BEVETEL" ? "Bejövő átutalás" : "Átutalás") : (FAJTA[s.fajta] ?? s.cim));

/** Legfeljebb 6 tizedesjegyű pozitív árfolyam ("0,0141"), ponttal; érvénytelenre üres. */
const arfolyamSzam = (s: string) => {
  const t = s.trim().replace(",", ".");
  return /^\d+(\.\d{1,6})?$/.test(t) && Number(t) > 0 ? t : "";
};

export function KivonatFul({ gyulekezetId, tabla, szerkeszthet, konyvelve }: { gyulekezetId: string; tabla: Tabla; szerkeszthet: boolean; konyvelve: () => void }) {
  const fejlec = useFejlec(gyulekezetId);
  const [fajlok, setFajlok] = useState<File[]>([]);
  const [adat, setAdat] = useState<Elonezet | null>(null);
  const [szamlaId, setSzamlaId] = useState("");
  const [arfolyam, setArfolyam] = useState("");
  const [szerk, setSzerk] = useState<Record<string, Szerkesztes>>({});
  const [nyitott, setNyitott] = useState<Set<string>>(new Set());
  const [regiek, setRegiek] = useState(false);
  const [tolt, setTolt] = useState(false);
  const [hiba, setHiba] = useState<string | null>(null);
  const [eredmeny, setEredmeny] = useState<Eredmeny | null>(null);
  const [huzas, setHuzas] = useState(false);
  const kerelem = useRef(0);
  const fajlMezo = useRef<HTMLInputElement>(null);

  const elonezet = async (lista: File[], szamla: string, rata: string) => {
    const sajat = ++kerelem.current;
    setTolt(true);
    setHiba(null);
    try {
      const mezok: Record<string, string> = { gyulekezetId };
      if (szamla) mezok.szamlaId = szamla;
      if (arfolyamSzam(rata)) mezok.arfolyam = arfolyamSzam(rata);
      const e = await kuld<Elonezet>("/api/kivonat/elonezet", mezok, lista);
      if (sajat === kerelem.current) setAdat(e);
    } catch (e) {
      if (sajat !== kerelem.current) return;
      setAdat(null);
      setHiba(e instanceof Error ? e.message : "Nem sikerült feldolgozni a kivonatot");
    } finally {
      if (sajat === kerelem.current) setTolt(false);
    }
  };

  const feltolt = (lista: FileList | null) => {
    if (!lista?.length) return;
    const uj = [...lista];
    setFajlok(uj);
    setAdat(null);
    setSzamlaId("");
    setSzerk({});
    setEredmeny(null);
    setRegiek(false);
    void elonezet(uj, "", arfolyam);
  };

  const ejt = (e: DragEvent) => {
    e.preventDefault();
    setHuzas(false);
    feltolt(e.dataTransfer.files);
  };

  const tiltott = useMemo(() => new Set(fejlec?.tiltott ?? []), [fejlec]);
  const csoportok = useMemo(
    () => ({ BEVETEL: tetelCsoportok(tabla, "BEVETEL", tiltott), KIADAS: tetelCsoportok(tabla, "KIADAS", tiltott) }),
    [tabla, tiltott],
  );

  const ertek = (s: Sor) => {
    const m = szerk[s.kulcs] ?? {};
    return {
      kijelolve: s.allapot !== "konyvelve" && (m.kijelolve ?? s.kijelolve),
      cel: m.cel ?? javasoltCel(s),
      megjegyzes: m.megjegyzes ?? s.javaslat.megjegyzes,
      nev: m.nev ?? s.javaslat.nev,
    };
  };
  const modosit = (kulcs: string, x: Szerkesztes) => setSzerk((sz) => ({ ...sz, [kulcs]: { ...sz[kulcs], ...x } }));

  /** A kiválasztott tételt a partner többi, még tétel nélküli sora is megkapja. */
  const celValaszt = (s: Sor, cel: string) => {
    setSzerk((sz) => {
      const uj = { ...sz, [s.kulcs]: { ...sz[s.kulcs], cel } };
      if (cel && s.partnerKulcs) {
        for (const x of adat?.sorok ?? []) {
          if (x.kulcs === s.kulcs || x.partnerKulcs !== s.partnerKulcs || x.irany !== s.irany || x.allapot === "konyvelve") continue;
          if ((uj[x.kulcs]?.cel ?? javasoltCel(x)) === "") uj[x.kulcs] = { ...uj[x.kulcs], cel };
        }
      }
      return uj;
    });
  };

  const sorok = adat?.sorok ?? [];
  const kijeloltek = sorok.filter((s) => ertek(s).kijelolve);
  const tetelNelkul = kijeloltek.filter((s) => !ertek(s).cel);
  const arfolyamHianyzik = sorok.some((s) => s.lej === null);
  const regiDb = sorok.filter((s) => s.allapot === "konyvelve").length;
  const latszo = regiek ? sorok : sorok.filter((s) => s.allapot !== "konyvelve");
  const osszesen = (irany: Sor["irany"]) => kijeloltek.filter((s) => s.irany === irany).reduce((a, s) => a + Math.round((s.lej ?? 0) * 100), 0) / 100;

  const konyvel = async () => {
    if (!adat?.szamlaId || !kijeloltek.length) return;
    setTolt(true);
    setHiba(null);
    setEredmeny(null);
    try {
      const valasztas = kijeloltek.map((s) => {
        const v = ertek(s);
        const [tipus, mi] = [v.cel.slice(0, 1), v.cel.slice(2)];
        return {
          kulcs: s.kulcs,
          tipus: tipus === "a" ? "atvezetes" : "tetel",
          tetelKod: tipus === "a" ? null : mi,
          partnerSzamlaId: tipus === "a" ? mi : null,
          visszaterites: tipus === "v",
          megjegyzes: v.megjegyzes,
          nev: v.nev,
          // a „hasonló tétel már van” jelzés ellenére kijelölt sor tudatos döntés
          megis: s.allapot !== "uj",
        };
      });
      const r = await kuld<Eredmeny>("/api/kivonat/konyvel", { gyulekezetId, adat: JSON.stringify({ szamlaId: adat.szamlaId, arfolyam: Number(arfolyamSzam(arfolyam)) || null, sorok: valasztas }) }, fajlok);
      setEredmeny(r);
      setSzerk({});
      konyvelve();
      await elonezet(fajlok, adat.szamlaId, arfolyam);
    } catch (e) {
      setHiba(e instanceof Error ? e.message : "Nem sikerült könyvelni");
      setTolt(false);
    }
  };

  const ujSzamla = async () => {
    if (!adat) return;
    setTolt(true);
    try {
      const sz = await api.post<{ id: string }>("/api/konyveles/szamlak", { gyulekezetId, nev: `Banca Transilvania ${adat.valuta}`, bankNev: "Banca Transilvania", iban: adat.iban, valuta: adat.valuta });
      setSzamlaId(sz.id);
      konyvelve();
      await elonezet(fajlok, sz.id, arfolyam);
    } catch (e) {
      setHiba(e instanceof Error ? e.message : "Nem sikerült felvenni a számlát");
      setTolt(false);
    }
  };

  if (!szerkeszthet) return <Uzenet tone="info">Banki kivonatot csak szerkesztési joggal lehet feltölteni.</Uzenet>;

  const szamla = adat?.szamlak.find((s) => s.id === adat.szamlaId);
  const masSzamlak = adat?.szamlak.filter((s) => s.id !== adat.szamlaId) ?? [];
  const valaszthato = adat?.szamlak.filter((s) => s.tipus === "BANK" && s.valuta === adat.valuta && !s.iban) ?? [];
  const rosszak = adat?.kivonatok.filter((k) => !k.rendben) ?? [];
  const egyenlegEltery = (e: Egyenleg) => Math.round((e.konyv - e.bank) * 100) / 100;
  const mehet = !!adat?.szamlaId && adat.rendben && kijeloltek.length > 0 && tetelNelkul.length === 0 && !kijeloltek.some((s) => s.lej === null) && !tolt;

  const kivonatSorok = adat?.kivonatok.map((k, i) => (
    <div key={i} title={k.fajl}>
      {datumHu(k.tol)}{k.ig !== k.tol && ` – ${datumHu(k.ig)}`} · nyitó {k.nyito === null ? "?" : penz(k.nyito)} → záró {k.zaro === null ? "?" : penz(k.zaro)} {adat.valuta} · {k.db} tétel{" "}
      <Pill tone={k.rendben ? "ok" : "veszely"}>{k.rendben ? "egyezik" : "nem egyezik"}</Pill>
    </div>
  ));

  return (
    <div className="stack">
      <div
        className="card stack"
        onDragOver={(e) => { e.preventDefault(); setHuzas(true); }}
        onDragLeave={() => setHuzas(false)}
        onDrop={ejt}
        style={huzas ? { borderColor: "var(--color-primary)", borderStyle: "dashed" } : undefined}
      >
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <button type="button" className="btn" onClick={() => fajlMezo.current?.click()} disabled={tolt}>Kivonat feltöltése (PDF)</button>
          <input ref={fajlMezo} type="file" accept=".pdf,application/pdf" multiple hidden onChange={(e) => { feltolt(e.target.files); e.target.value = ""; }} />
          <span className="kv-halvany">
            {fajlok.length ? fajlok.map((f) => f.name).join(", ").slice(0, 120) : "Banca Transilvania kivonat; ide is húzhatod. Egyszerre egy számla, akár több hónap."}
          </span>
        </div>
        {kivonatSorok && (kivonatSorok.length <= 3 ? <div>{kivonatSorok}</div> : (
          <details>
            <summary>
              {kivonatSorok.length} kivonat · {sorok.length} tétel · {rosszak.length ? <Pill tone="veszely">{rosszak.length} nem egyezik</Pill> : <Pill tone="ok">mind egyezik</Pill>}
            </summary>
            {kivonatSorok}
          </details>
        ))}
        {szamla && (
          <div>
            Számla: <strong>{szamla.kod} – {szamla.nev}</strong>
            {!adat?.ibanIsmert && <span className="kv-halvany"> · a számlaszámot ({adat?.iban}) könyveléskor ehhez a számlához mentjük</span>}
          </div>
        )}
      </div>

      {tolt && <PageLoader compact />}
      {hiba && <Uzenet tone="hiba">{hiba}</Uzenet>}

      {eredmeny && (
        <Uzenet tone={eredmeny.kihagyva.length ? "figyelem" : "ok"}>
          <strong>{eredmeny.konyvelt} sor lekönyvelve.</strong>
          {eredmeny.kihagyva.length > 0 && <> Kimaradt: {eredmeny.kihagyva.map((k) => `${datumHu(k.datum)} ${penz(k.osszeg)} (${k.ok})`).join("; ")}.</>}
          {eredmeny.egyenleg && (egyenlegEltery(eredmeny.egyenleg) === 0
            ? <> A könyv egyenlege {datumHu(eredmeny.egyenleg.nap)} napján egyezik a bankéval: {penz(eredmeny.egyenleg.bank)} lej.</>
            : <> Figyelem: {datumHu(eredmeny.egyenleg.nap)} napján a könyv szerint {penz(eredmeny.egyenleg.konyv)} lej, a bank szerint {penz(eredmeny.egyenleg.bank)} lej (eltérés {penz(egyenlegEltery(eredmeny.egyenleg))}).</>)}
        </Uzenet>
      )}

      {rosszak.length > 0 && (
        <Uzenet tone="hiba">
          <strong>Nem könyvelhető, mert a kivonat nem jön ki pontosan.</strong>
          {rosszak.map((k, i) => (
            <div key={i}>{k.fajl}: {k.hibak.map((h) => `${h.nev}${h.reszlet ? ` (${h.reszlet})` : ""}`).join("; ")}</div>
          ))}
        </Uzenet>
      )}
      {adat?.figyelmeztetesek.map((f) => <Uzenet key={f} tone="figyelem">{f}</Uzenet>)}
      {adat?.kivonatok.filter((k) => k.fuggoben).map((k, i) => (
        <Uzenet key={i} tone="info">A banknál még el nem számolt tétel: {k.fuggoben} – majd a következő kivonaton könyveld.</Uzenet>
      ))}

      {adat && !adat.szamlaId && (
        <div className="card stack">
          <strong>Melyik számla kivonata ez? ({adat.iban}, {adat.valuta})</strong>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            {valaszthato.length > 0 && (
              <select aria-label="Bankszámla" value={szamlaId} onChange={(e) => { setSzamlaId(e.target.value); if (e.target.value) void elonezet(fajlok, e.target.value, arfolyam); }} style={{ width: "auto", minWidth: 240 }}>
                <option value="">Válassz számlát…</option>
                {valaszthato.map((s) => <option key={s.id} value={s.id}>{s.kod} – {s.nev}</option>)}
              </select>
            )}
            <button type="button" className="btn btn-secondary" onClick={ujSzamla} disabled={tolt}>Új bankszámla ezzel a számlaszámmal</button>
          </div>
        </div>
      )}

      {adat && adat.valuta !== "RON" && (arfolyamHianyzik || arfolyam !== "") && (
        <div className="card" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <label htmlFor="kv-kivonat-arfolyam">Árfolyam (1 {adat.valuta} = ? lej)</label>
          <input
            id="kv-kivonat-arfolyam" inputMode="decimal" placeholder="pl. 0,0141" value={arfolyam} style={{ width: 140 }}
            onChange={(e) => setArfolyam(e.target.value)}
            onBlur={() => void elonezet(fajlok, adat.szamlaId ?? "", arfolyam)}
            onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
          />
          <span className="kv-halvany">Csak azokhoz a sorokhoz kell, ahol a bank nem írta ki a lej-ellenértéket.</span>
          {arfolyam !== "" && !arfolyamSzam(arfolyam) && <Pill tone="veszely">hibás szám</Pill>}
        </div>
      )}

      {adat && sorok.length === 0 && <Uzenet tone="info">Ezen a kivonaton nincs tétel.</Uzenet>}

      {adat && sorok.length > 0 && (
        <>
          {regiDb > 0 && (
            <button type="button" className="btn btn-secondary btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => setRegiek(!regiek)}>
              {regiek ? "Már lekönyvelt sorok elrejtése" : `${regiDb} sor már le van könyvelve – mutasd`}
            </button>
          )}
          {latszo.length > 0 && (
            <TablaKartya szoveg="A kivonat tételei">
              <table className="kv-tabla">
                <thead>
                  <tr>
                    <th>
                      <input
                        type="checkbox" aria-label="Minden új sor kijelölése"
                        checked={latszo.some((s) => s.allapot === "uj") && latszo.filter((s) => s.allapot === "uj").every((s) => ertek(s).kijelolve)}
                        onChange={(e) => { for (const s of latszo) if (s.allapot === "uj") modosit(s.kulcs, { kijelolve: e.target.checked }); }}
                      />
                    </th>
                    <th>Dátum</th>
                    <th>A kivonat szerint</th>
                    <th className="r">Összeg</th>
                    <th>Könyvelés ide</th>
                    <th>Szöveg</th>
                  </tr>
                </thead>
                <tbody>
                  {latszo.map((s) => {
                    const v = ertek(s);
                    const regi = s.allapot === "konyvelve";
                    const teljes = nyitott.has(s.kulcs);
                    const bev = s.irany === "BEVETEL";
                    return (
                      <tr key={s.kulcs} style={regi || !v.kijelolve ? { opacity: 0.65 } : undefined}>
                        <td>
                          <input type="checkbox" aria-label={`Könyvelendő: ${s.datum} ${s.osszeg}`} checked={v.kijelolve} disabled={regi} onChange={(e) => modosit(s.kulcs, { kijelolve: e.target.checked })} />
                        </td>
                        <td style={{ whiteSpace: "nowrap" }}>{datumHu(s.datum)}</td>
                        <td className="kv-tartalom">
                          <button
                            type="button" title={s.leiras} aria-expanded={teljes}
                            onClick={() => setNyitott((n) => { const uj = new Set(n); if (!uj.delete(s.kulcs)) uj.add(s.kulcs); return uj; })}
                            style={{ background: "none", border: 0, padding: 0, font: "inherit", color: "inherit", textAlign: "left", cursor: "pointer" }}
                          >
                            <strong>{s.partner || fajtaNev(s)}</strong>
                          </button>
                          <div className="kv-halvany">{[s.partner ? fajtaNev(s) : "", s.kozlemeny].filter(Boolean).join(" · ")}</div>
                          {teljes && <div className="kv-halvany">{s.leiras}</div>}
                          {regi && s.meglevo && <Pill tone="ok">lekönyvelve</Pill>}
                          {(s.allapot === "benne" || s.allapot === "gyanus") && s.meglevo && (
                            <div>
                              <Pill tone="figyelem">{s.allapot === "benne" ? "már benne lehet" : "ellenőrizd"}</Pill>{" "}
                              <span className="kv-halvany">{datumHu(s.meglevo.datum)}, {penz(s.meglevo.osszeg)} lej{s.meglevo.tetelKod ? `, ${s.meglevo.tetelKod}` : ", átvezetés"}{s.meglevo.megjegyzes ? `, ${s.meglevo.megjegyzes}` : ""}</span>
                            </div>
                          )}
                          {s.allapot === "torolve" && <Pill tone="muted">korábban törölted a könyvből</Pill>}
                          {s.befizetesAznap !== null && <div className="kv-halvany">Aznap befizetésekből már van {penz(s.befizetesAznap)} lej ezen a számlán – nézd meg, nem ez-e.</div>}
                        </td>
                        <td className={`r ${bev ? "kv-bev" : "kv-kia"}`}>
                          {bev ? "+" : "−"}{penz(s.osszeg)}{adat.valuta !== "RON" && ` ${adat.valuta}`}
                          {adat.valuta !== "RON" && <div className="kv-halvany">{s.lej === null ? "árfolyam kell" : `${penz(s.lej)} lej`}</div>}
                        </td>
                        <td style={{ minWidth: 220 }}>
                          {!regi && (
                            <select aria-label="Költségvetési tétel vagy átvezetés" data-kulcs={s.kulcs} value={v.cel} onChange={(e) => celValaszt(s, e.target.value)} style={{ width: "100%", maxWidth: 320, ...(v.kijelolve && !v.cel ? { borderColor: "var(--color-danger)" } : {}) }}>
                              <option value="">Válassz tételt…</option>
                              {masSzamlak.length > 0 && (
                                <optgroup label={bev ? "Átvezetés innen" : "Átvezetés ide"}>
                                  {masSzamlak.map((m) => <option key={m.id} value={`a:${m.id}`}>Átvezetés: {m.kod === "K" ? "Kassza" : `${m.kod} – ${m.nev}`}</option>)}
                                </optgroup>
                              )}
                              {csoportok[s.irany].map((g) => (
                                <optgroup key={g.cim} label={g.cim}>
                                  {g.tetelek.map((t) => <option key={t.kod} value={`k:${t.kod}`}>{t.kod} {t.hu}</option>)}
                                </optgroup>
                              ))}
                              {bev && csoportok.KIADAS.map((g) => (
                                <optgroup key={`v${g.cim}`} label={`Visszatérítés: ${g.cim}`}>
                                  {g.tetelek.map((t) => <option key={t.kod} value={`v:${t.kod}`}>{t.kod} {t.hu} (visszaírás)</option>)}
                                </optgroup>
                              ))}
                            </select>
                          )}
                          {!regi && s.javaslat.forras === "korabbi" && v.cel === javasoltCel(s) && <div className="kv-halvany">mint legutóbb</div>}
                          {regi && s.meglevo && <span className="kv-halvany">{s.meglevo.tetelKod ?? "átvezetés"}</span>}
                        </td>
                        <td style={{ minWidth: 200 }}>
                          {regi ? (
                            <span className="kv-halvany">{s.meglevo?.megjegyzes}</span>
                          ) : (
                            <>
                              <input aria-label="Megjegyzés" value={v.megjegyzes} placeholder="Megjegyzés" maxLength={1900} onChange={(e) => modosit(s.kulcs, { megjegyzes: e.target.value })} style={{ width: "100%" }} />
                              {bev && !v.cel.startsWith("a:") && (
                                <input aria-label="Név (kitől)" value={v.nev} placeholder="Név (kitől jött)" onChange={(e) => modosit(s.kulcs, { nev: e.target.value })} style={{ width: "100%", marginTop: 4 }} />
                              )}
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TablaKartya>
          )}

          <div className="card" style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", position: "sticky", bottom: 8, zIndex: 3 }}>
            <button type="button" className="btn" onClick={konyvel} disabled={!mehet}>
              {kijeloltek.length ? `${kijeloltek.length} sor könyvelése` : "Nincs kijelölt sor"}
            </button>
            <span>
              Bevétel: <strong>{penz(osszesen("BEVETEL"))}</strong> · Kiadás: <strong>{penz(osszesen("KIADAS"))}</strong> lej
            </span>
            {tetelNelkul.length > 0 && (
              <button
                type="button" className="btn btn-secondary btn-sm"
                onClick={() => { const m = document.querySelector<HTMLSelectElement>(`select[data-kulcs="${tetelNelkul[0].kulcs}"]`); m?.scrollIntoView({ block: "center" }); m?.focus(); }}
              >
                {tetelNelkul.length} sornak még nincs tétele – mutasd
              </button>
            )}
            {!adat.szamlaId && <span className="kv-halvany">Előbb válaszd ki a számlát.</span>}
            <span className="kv-halvany">A tagok egyházfenntartói befizetését a személynél rögzítsd, itt vedd ki a pipát.</span>
          </div>
        </>
      )}
    </div>
  );
}
