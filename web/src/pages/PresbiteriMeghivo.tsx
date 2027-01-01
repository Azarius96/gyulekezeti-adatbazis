import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useSelectedGyulekezet } from "../context/GyulekezetContext";
import { useGyulekezetek } from "../components/GyulekezetSelect";
import { canEditGyulekezet, ownGyulekezetIds } from "../lib/types";
import { useGyulekezetLogo, FEJLEC_CSS, fejlecHtml } from "../lib/gyulekezetLogo";
import { IrasKepMezo, useIrasKep } from "../components/PecsetAlairas";
import { Alairasvonal, Pecset } from "../components/Alairasvonal";
import { DateInput } from "../components/DateInput";
import { VisszaGomb } from "../components/VisszaGomb";
import { datumSzoveg, maIso } from "../lib/tisztseg";
import { bevezetoSzoveg, hivatalNev, telepulesNev } from "../lib/meghivoSzoveg";

interface Tag { nev: string; mandatum: string; uj: boolean }
interface Csoport { nev: string; tagok: Tag[] }
interface Tartalom {
  egyuttIds: string[];
  hivatal: string;
  bevezeto: string;
  napirend: string[];
  felhivas: string;
  megjegyzes: string;
  keltHely: string;
  csoportok: Csoport[];
  lelkeszNev: string;
  gondnokNev: string;
  gondnokCim: "gondnok" | "főgondnok";
}
interface Meghivo { id: string; gyulekezetId: string; ev: number; szam: number; kelt: string; sztorno: boolean; gyulesNap: string; ido: string; tartalom: Tartalom }
interface Adatok {
  csoportok: { gyulekezetId: string; nev: string; tagok: Tag[] }[];
  lelkeszNev: string;
  gondnokNev: string;
  fogondnok: boolean;
  elozoNapirend: string[] | null;
}

const FELHIVAS = "Szeretettel kérjük és várjuk a pontos megjelenést!";
const UJ_MEGJEGYZES = "* Az újonnan megválasztottak az eskütételig nem szavaznak.";

/** A következő vasárnap (ha ma vasárnap, az egy héttel későbbi). */
function kovetkezoVasarnap(): string {
  const d = new Date(`${maIso()}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + (7 - d.getUTCDay() || 7));
  return d.toISOString().slice(0, 10);
}

/**
 * Presbiteri meghívó. Új meghívónál a presbiterek, az aláírók és a szövegek a rendszer adataiból töltődnek elő; a létrehozás
 * iktat is (a meghívó száma az iktatószám). Az elmentett meghívó zárolt, hogy a kinyomtatott példány egyezzen az appban
 * lévővel; a „Módosítás” gombbal oldható fel, és csak mentés után nyomtatható újra.
 */
export function PresbiteriMeghivo() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const nyitottId = params.get("meghivo") ?? "";
  const [kivalasztott] = useSelectedGyulekezet();
  const mind = useGyulekezetek();
  const szerkesztheto = mind.filter((g) => canEditGyulekezet(user, g.id));
  const sajatok = ownGyulekezetIds(user);

  const [gyulekezetId, setGyulekezetId] = useState("");
  const [egyuttIds, setEgyuttIds] = useState<string[] | null>(null);
  const [lista, setLista] = useState<Meghivo[]>([]);
  const [mentett, setMentett] = useState<Meghivo | null>(null);
  const [feloldva, setFeloldva] = useState(false);
  const [adatok, setAdatok] = useState<Adatok | null>(null);
  const [kelt, setKelt] = useState(maIso);
  const [gyulesNap, setGyulesNap] = useState(kovetkezoVasarnap);
  const [ido, setIdo] = useState("12:00");
  /** a felhasználó által átírt mezők; ami nincs benne, az az adatokból áll elő */
  const [kezi, setKezi] = useState<Partial<Tartalom>>({});
  const [napirendSzoveg, setNapirendSzoveg] = useState<string | null>(null);
  const [kovetkezoSzam, setKovetkezoSzam] = useState<number | null>(null);
  const [hiba, setHiba] = useState<string | null>(null);
  const [foglalt, setFoglalt] = useState(false);

  // a gyülekezet, ahol iktatunk: a megnyitott meghívóé, különben a bal oldalon kiválasztott, ennek hiányában a sajátom
  const alapGyulekezet = szerkesztheto.find((g) => g.id === kivalasztott)?.id ?? szerkesztheto.find((g) => sajatok.includes(g.id))?.id ?? szerkesztheto[0]?.id ?? "";
  useEffect(() => {
    if (!nyitottId) setGyulekezetId(alapGyulekezet);
  }, [alapGyulekezet, nyitottId]);

  // az együttes gyűlés alapból a többi saját gyülekezettel
  const egyutt = mentett?.tartalom.egyuttIds && !feloldva ? mentett.tartalom.egyuttIds : egyuttIds ?? sajatok.filter((id) => id !== gyulekezetId);
  const egyuttKulcs = egyutt.join(",");

  const [fejlecAdat, setFejlecAdat] = useState<Parameters<typeof fejlecHtml>[0] | null>(null);
  const logo = useGyulekezetLogo(gyulekezetId || undefined);
  const lelkesze = !!gyulekezetId && !!user?.roles.some((r) => r.szerepKor === "LELKESZ" && r.gyulekezetId === gyulekezetId);
  const [pecset, setPecset] = useIrasKep(lelkesze ? `/api/gyulekezetek/${gyulekezetId}/pecset` : null);
  const [alairas, setAlairas] = useIrasKep(lelkesze ? "/api/me/alairas" : null);
  const [hitelesitve, setHitelesitve] = useState(true);

  useEffect(() => {
    if (!gyulekezetId) return;
    let aktiv = true;
    setFejlecAdat(null);
    api.get<Parameters<typeof fejlecHtml>[0]>(`/api/gyulekezetek/${gyulekezetId}`).then((g) => aktiv && setFejlecAdat(g)).catch(() => {});
    return () => { aktiv = false; };
  }, [gyulekezetId]);

  const listaBetolt = useCallback(() => {
    if (!gyulekezetId) return;
    api.get<Meghivo[]>(`/api/presbiteri-meghivo?gyulekezetId=${gyulekezetId}`).then(setLista).catch(() => setLista([]));
  }, [gyulekezetId]);
  useEffect(listaBetolt, [listaBetolt]);

  const megnyit = useCallback((m: Meghivo) => {
    setMentett(m);
    setGyulekezetId(m.gyulekezetId);
    setKelt(m.kelt);
    setGyulesNap(m.gyulesNap);
    setIdo(m.ido);
    setKezi(m.tartalom);
    setNapirendSzoveg(m.tartalom.napirend.join("\n"));
    setEgyuttIds(m.tartalom.egyuttIds);
    setFeloldva(false);
  }, []);

  useEffect(() => {
    setHiba(null);
    if (!nyitottId) {
      setMentett(null);
      setFeloldva(false);
      setKezi({});
      setNapirendSzoveg(null);
      setEgyuttIds(null);
      setKelt(maIso());
      setGyulesNap(kovetkezoVasarnap());
      setIdo("12:00");
      return;
    }
    let aktiv = true;
    api.get<Meghivo>(`/api/presbiteri-meghivo/${nyitottId}`).then((m) => aktiv && megnyit(m)).catch((e: Error) => aktiv && setHiba(e.message));
    return () => { aktiv = false; };
  }, [nyitottId, megnyit]);

  useEffect(() => {
    if (!gyulekezetId || !gyulesNap || nyitottId) return;
    let aktiv = true;
    api
      .get<Adatok>(`/api/presbiteri-meghivo/adatok?gyulekezetId=${gyulekezetId}&egyutt=${egyuttKulcs}&gyulesNap=${gyulesNap}`)
      .then((a) => aktiv && setAdatok(a))
      .catch((e: Error) => aktiv && setHiba(e.message));
    return () => { aktiv = false; };
  }, [gyulekezetId, egyuttKulcs, gyulesNap, nyitottId]);

  // a várható iktatószám (a végleges a létrehozáskor dől el)
  useEffect(() => {
    if (!gyulekezetId || nyitottId || !/^\d{4}-/.test(kelt)) return;
    let aktiv = true;
    api
      .get<{ kovetkezo: { szam: number } }>(`/api/iktato?gyulekezetId=${gyulekezetId}&ev=${kelt.slice(0, 4)}`)
      .then((r) => aktiv && setKovetkezoSzam(r.kovetkezo.szam))
      .catch(() => aktiv && setKovetkezoSzam(null));
    return () => { aktiv = false; };
  }, [gyulekezetId, kelt, nyitottId]);

  const nevek = [gyulekezetId, ...egyutt].map((id) => mind.find((g) => g.id === id)?.nev).filter((n): n is string => !!n);
  const csoportok: Csoport[] = kezi.csoportok ?? adatok?.csoportok.map((c) => ({ nev: telepulesNev(c.nev), tagok: c.tagok })) ?? [];
  const napirend = (napirendSzoveg ?? (adatok?.elozoNapirend ?? ["Időközben beérkezett"]).join("\n"));
  const vanUj = csoportok.some((c) => c.tagok.some((t) => t.uj));
  const tartalom: Tartalom = {
    egyuttIds: egyutt,
    hivatal: kezi.hivatal ?? (nevek[0] ? hivatalNev(nevek[0]) : ""),
    bevezeto: kezi.bevezeto ?? bevezetoSzoveg(nevek, gyulesNap, ido),
    napirend: napirend.split("\n").map((s) => s.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, "").trim()).filter(Boolean),
    felhivas: kezi.felhivas ?? FELHIVAS,
    megjegyzes: kezi.megjegyzes ?? (vanUj ? UJ_MEGJEGYZES : ""),
    keltHely: kezi.keltHely ?? (nevek[0] ? telepulesNev(nevek[0]) : ""),
    csoportok,
    lelkeszNev: kezi.lelkeszNev ?? adatok?.lelkeszNev ?? "",
    gondnokNev: kezi.gondnokNev ?? adatok?.gondnokNev ?? "",
    gondnokCim: kezi.gondnokCim ?? (adatok?.fogondnok ? "főgondnok" : "gondnok"),
  };
  const ir = <K extends keyof Tartalom>(kulcs: K, ertek: Tartalom[K]) => setKezi((k) => ({ ...k, [kulcs]: ertek }));

  const zarolt = !!mentett && !feloldva;
  // a kinyomtatott példány mindig az elmentett: módosítás közben nincs nyomtatás
  const nyomtathato = zarolt && !mentett.sztorno;
  const szam = mentett ? `${mentett.szam}/${mentett.ev}` : kovetkezoSzam ? `${kovetkezoSzam}/${kelt.slice(0, 4)}` : "";

  function tagModosit(cs: number, i: number, valtozas: Partial<Tag> | null) {
    ir("csoportok", csoportok.map((c, x) => (x !== cs ? c : { ...c, tagok: valtozas ? c.tagok.map((t, y) => (y === i ? { ...t, ...valtozas } : t)) : c.tagok.filter((_, y) => y !== i) })));
  }

  async function ment() {
    setHiba(null);
    setFoglalt(true);
    try {
      const torzs = { gyulekezetId, kelt, gyulesNap, ido, tartalom: { ...tartalom, csoportok: csoportok.map((c) => ({ ...c, tagok: c.tagok.filter((t) => t.nev.trim()) })) } };
      const m = mentett
        ? await api.put<Meghivo>(`/api/presbiteri-meghivo/${mentett.id}`, torzs)
        : await api.post<Meghivo>("/api/presbiteri-meghivo", torzs);
      megnyit(m);
      setParams({ meghivo: m.id }, { replace: true });
      listaBetolt();
    } catch (e) {
      setHiba(e instanceof Error ? e.message : "A mentés nem sikerült");
    } finally {
      setFoglalt(false);
    }
  }

  if (mind.length && !szerkesztheto.length) return <p>Meghívó készítéséhez szerkesztési jogosultság kell egy gyülekezethez.</p>;

  return (
    <div className="stack">
      <div className="no-print stack">
        <h1 style={{ fontSize: "var(--font-size-xl)", margin: 0 }}>Presbiteri meghívó</h1>

        {lista.length > 0 && (
          <div className="card stack" style={{ gap: 6 }}>
            <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
              <strong>Elkészült meghívók</strong>
              {nyitottId && (
                <button type="button" className="btn btn-sm" onClick={() => setParams({}, { replace: true })}>
                  + Új meghívó
                </button>
              )}
            </div>
            {lista.map((m) => (
              <button key={m.id} type="button" className={`meghivo-sor${m.id === nyitottId ? " meghivo-sor--nyitva" : ""}`} onClick={() => setParams({ meghivo: m.id }, { replace: true })}>
                <strong>{m.szam}/{m.ev}</strong>
                <span>gyűlés: {datumSzoveg(m.gyulesNap)} {m.ido}</span>
                {m.sztorno && <span className="badge-sm">sztornó</span>}
              </button>
            ))}
          </div>
        )}

        <div className="card stack">
          {mentett && (
            <p style={{ margin: 0 }}>
              <strong>Iktatva: {szam}</strong> (keltezés: {datumSzoveg(mentett.kelt)}) — <Link to="/iktato">iktatókönyv</Link>
              {mentett.sztorno && <span style={{ color: "var(--color-danger)" }}> · az iktatótétel sztornózva van</span>}
            </p>
          )}
          <fieldset className="meghivo-urlap" disabled={zarolt}>
            <div className="row">
              <div className="field" style={{ flex: 1, minWidth: "min(240px, 100%)" }}>
                <label htmlFor="mgy">Gyülekezet (itt iktatjuk)</label>
                <select id="mgy" value={gyulekezetId} disabled={!!mentett} onChange={(e) => { setGyulekezetId(e.target.value); setEgyuttIds(null); setKezi({}); }}>
                  {szerkesztheto.map((g) => (
                    <option key={g.id} value={g.id}>{g.nev}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Gyűlés napja</label>
                <DateInput value={gyulesNap} onChange={(e) => setGyulesNap(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="mido">Időpontja</label>
                <input id="mido" type="time" value={ido} onChange={(e) => setIdo(e.target.value)} />
              </div>
              <div className="field">
                <label>Keltezés</label>
                <DateInput value={kelt} disabled={!!mentett} onChange={(e) => setKelt(e.target.value)} />
              </div>
            </div>
            {mind.length > 1 && (
              <div className="row" style={{ gap: 16, alignItems: "center" }}>
                <span style={{ color: "var(--color-text-muted)" }}>Együttes gyűlés ezzel is:</span>
                {mind.filter((g) => g.id !== gyulekezetId).map((g) => (
                  <label key={g.id} className="row" style={{ gap: 6, alignItems: "center", cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      style={{ width: 18, height: 18 }}
                      checked={egyutt.includes(g.id)}
                      onChange={(e) => {
                        setEgyuttIds(e.target.checked ? [...egyutt, g.id] : egyutt.filter((x) => x !== g.id));
                        // a névsor és a bevezető a kiválasztott gyülekezetekből áll elő újra
                        setKezi(({ csoportok: _cs, bevezeto: _b, ...tobbi }) => tobbi);
                      }}
                    />
                    <span>{g.nev}</span>
                  </label>
                ))}
              </div>
            )}
            <div className="field">
              <label htmlFor="mnap">Napirend (soronként egy pont)</label>
              <textarea id="mnap" rows={Math.max(6, napirend.split("\n").length + 1)} value={napirend} onChange={(e) => setNapirendSzoveg(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="mbev">A meghívó szövege</label>
              <textarea id="mbev" rows={3} value={tartalom.bevezeto} onChange={(e) => ir("bevezeto", e.target.value)} />
            </div>

            <details>
              <summary>Presbiterek ({csoportok.reduce((n, c) => n + c.tagok.length, 0)} fő) — nevek, mandátum, csillag</summary>
              <div className="stack" style={{ gap: 6, marginTop: 8 }}>
                <p style={{ margin: 0, color: "var(--color-text-muted)" }}>
                  A névsor a rögzített tisztségekből áll. A csillag (*) azt jelöli, aki még nem tett esküt. Az itt átírt név csak ezen a meghívón változik.
                </p>
                {csoportok.map((c, cs) => (
                  <div key={cs} className="stack" style={{ gap: 4 }}>
                    <strong>{c.nev}</strong>
                    {c.tagok.map((t, i) => (
                      <div key={i} className="meghivo-tag">
                        <input aria-label="Név" value={t.nev} onChange={(e) => tagModosit(cs, i, { nev: e.target.value })} />
                        <input aria-label="Mandátum" value={t.mandatum} onChange={(e) => tagModosit(cs, i, { mandatum: e.target.value })} />
                        <label title="Még nem tett esküt">
                          <input type="checkbox" checked={t.uj} onChange={(e) => tagModosit(cs, i, { uj: e.target.checked })} /> *
                        </label>
                        <button type="button" className="btn btn-secondary btn-sm" aria-label={`${t.nev} levétele a listáról`} onClick={() => tagModosit(cs, i, null)}>
                          ×
                        </button>
                      </div>
                    ))}
                    <button type="button" className="btn btn-secondary btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => ir("csoportok", csoportok.map((x, y) => (y === cs ? { ...x, tagok: [...x.tagok, { nev: "", mandatum: "", uj: false }] } : x)))}>
                      + sor
                    </button>
                  </div>
                ))}
              </div>
            </details>

            <details>
              <summary>Hivatal, záró mondat, aláírók</summary>
              <div className="stack" style={{ marginTop: 8 }}>
                <div className="field"><label htmlFor="mhiv">Hivatal</label><input id="mhiv" value={tartalom.hivatal} onChange={(e) => ir("hivatal", e.target.value)} /></div>
                <div className="field"><label htmlFor="mfel">Záró mondat</label><input id="mfel" value={tartalom.felhivas} onChange={(e) => ir("felhivas", e.target.value)} /></div>
                <div className="field"><label htmlFor="mmegj">Megjegyzés a névsor alatt</label><input id="mmegj" value={tartalom.megjegyzes} onChange={(e) => ir("megjegyzes", e.target.value)} /></div>
                <div className="row">
                  <div className="field" style={{ flex: 1 }}><label htmlFor="mlel">Lelkipásztor</label><input id="mlel" value={tartalom.lelkeszNev} onChange={(e) => ir("lelkeszNev", e.target.value)} /></div>
                  <div className="field" style={{ flex: 1 }}><label htmlFor="mgon">{tartalom.gondnokCim === "főgondnok" ? "Főgondnok" : "Gondnok"}</label><input id="mgon" value={tartalom.gondnokNev} onChange={(e) => ir("gondnokNev", e.target.value)} /></div>
                  <div className="field" style={{ flex: 1 }}><label htmlFor="mhely">Kelt hely</label><input id="mhely" value={tartalom.keltHely} onChange={(e) => ir("keltHely", e.target.value)} /></div>
                </div>
              </div>
            </details>
          </fieldset>

          {lelkesze && (
            <div className="stack" style={{ gap: 8 }}>
              <label className="row" style={{ alignItems: "center", gap: 8, cursor: "pointer" }}>
                <input type="checkbox" style={{ width: 18, height: 18 }} checked={hitelesitve} onChange={(e) => setHitelesitve(e.target.checked)} />
                <span>Pecsét és aláírás rákerül az iratra</span>
              </label>
              <details>
                <summary>Pecsét és aláírás képe</summary>
                <div className="row" style={{ marginTop: 8 }}>
                  <IrasKepMezo cimke="Pecsét (a gyülekezeté)" url={`/api/gyulekezetek/${gyulekezetId}/pecset`} kep={pecset} onValtozas={setPecset} />
                  <IrasKepMezo cimke="Aláírásom (csak én érem el)" url="/api/me/alairas" kep={alairas} onValtozas={setAlairas} />
                </div>
              </details>
            </div>
          )}

          {hiba && <p role="alert" style={{ margin: 0, color: "var(--color-danger)" }}>{hiba}</p>}
          <div className="row">
            {!mentett && (
              <button type="button" className="btn" disabled={foglalt || !gyulekezetId || !adatok} onClick={ment}>
                Létrehozás és iktatás
              </button>
            )}
            {mentett && feloldva && (
              <>
                <button type="button" className="btn" disabled={foglalt} onClick={ment}>Módosítás mentése</button>
                <button type="button" className="btn btn-secondary" disabled={foglalt} onClick={() => megnyit(mentett)}>Mégse</button>
              </>
            )}
            {nyomtathato && (
              <>
                <button type="button" className="btn" onClick={() => window.print()}>Nyomtatás / PDF mentés</button>
                <button type="button" className="btn btn-secondary" onClick={() => setFeloldva(true)}>Módosítás</button>
              </>
            )}
          </div>
          {!nyomtathato && !mentett?.sztorno && (
            <p style={{ margin: 0, color: "var(--color-text-muted)" }}>
              {mentett ? "Nyomtatni a módosítás mentése után lehet." : "Nyomtatni a létrehozás után lehet; a lenti kép előnézet, a szám még csak várható."}
            </p>
          )}
        </div>
      </div>

      <div className={`print-document meghivo-lap${nyomtathato ? "" : " no-print"}`}>
        <style>{FEJLEC_CSS}</style>
        {fejlecAdat && <div dangerouslySetInnerHTML={{ __html: fejlecHtml(fejlecAdat, logo.url) }} />}
        <div className="meghivo-hivatal">{tartalom.hivatal}</div>
        <div>Szám: {szam || "…"}</div>
        <h2>Meghívó</h2>
        <p>{tartalom.bevezeto}</p>
        <div><strong>Tárgy:</strong></div>
        <ul>
          {tartalom.napirend.map((p, i) => (
            <li key={i}>{p}</li>
          ))}
        </ul>
        <p className="meghivo-felhivas">{tartalom.felhivas}</p>
        {csoportok.some((c) => c.tagok.length > 0) && (
          <>
            <div><strong>Presbiterek:</strong></div>
            <table>
              <thead>
                <tr>
                  {[0, 1].map((o) => (
                    <FejCellak key={o} />
                  ))}
                </tr>
              </thead>
              <tbody>
                {csoportok.filter((c) => c.tagok.length > 0).map((c, cs) => {
                  const fele = Math.ceil(c.tagok.length / 2);
                  return [
                    <tr key={`cs${cs}`}><td colSpan={6} className="meghivo-falu">{c.nev}</td></tr>,
                    ...Array.from({ length: fele }, (_, i) => (
                      <tr key={`${cs}-${i}`}>
                        {[c.tagok[i], c.tagok[fele + i]].map((t, o) => (
                          <TagCellak key={o} tag={t} />
                        ))}
                      </tr>
                    )),
                  ];
                })}
              </tbody>
            </table>
          </>
        )}
        {tartalom.megjegyzes && <p className="meghivo-megj">{tartalom.megjegyzes}</p>}
        <div className="meghivo-zaras">
          <div className="meghivo-alairasok">
            <Alairasvonal nev={tartalom.lelkeszNev} cim="lelkipásztor" kep={lelkesze && hitelesitve ? alairas : null} />
            <Pecset kep={lelkesze && hitelesitve ? pecset : null} felirat="P. H." />
            <Alairasvonal nev={tartalom.gondnokNev} cim={tartalom.gondnokCim} />
          </div>
          <div>Kelt: {tartalom.keltHely && `${tartalom.keltHely}, `}{kelt ? datumSzoveg(kelt) : ""}</div>
        </div>
      </div>

      <div className="no-print">
        <VisszaGomb alap="/dokumentumok" />
      </div>
    </div>
  );
}

const FejCellak = () => (
  <>
    <th>Neve</th>
    <th>Mandátum</th>
    <th>Aláírás</th>
  </>
);

function TagCellak({ tag }: { tag: Tag | undefined }) {
  return (
    <>
      <td>{tag ? `${tag.nev}${tag.uj ? " *" : ""}` : ""}</td>
      <td className="meghivo-mandatum">{tag?.mandatum}</td>
      <td className="meghivo-alairashely" />
    </>
  );
}
