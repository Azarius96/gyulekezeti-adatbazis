import { useState } from "react";
import { api } from "../../lib/api";
import { datumRo, hibaSzoveg, lej, szamBol } from "../../lib/gyulEv";
import { SzakaszFej, TablaKartya, UresSor, UrlapFej, UrlapLab, Uzenet, Pill } from "../../components/ui/Modul";
import { IconPrinter, IconX } from "../../components/icons";
import { hatarozatok, type LeltarValasz } from "./common";
import { selejtezesiJegyzokonyv } from "./nyomtatvanyok";
import { hatarozatJel } from "./leltarRend";
import { megjelol } from "../konyveles/useNyomtatas";
import { maiNap } from "../../lib/datum";

interface Props {
  gyulekezetId: string;
  gyulekezetNev: string;
  adat: LeltarValasz;
  szerkeszthet: boolean;
  betolt: () => void;
  /** A tárgylistából átadott tárgy. */
  kezdoTargyId: string;
}


/** Selejtezés: tárgy csak presbiteri határozat (szám és dátum) alapján kerülhet ki a leltárból. */
export function SelejtezesFul({ gyulekezetId, gyulekezetNev, adat, szerkeszthet, betolt, kezdoTargyId }: Props) {
  const selejtezheto = adat.targyak.filter((t) => !t.vedett && t.maradek > 0);
  const [targyId, setTargyId] = useState(kezdoTargyId);
  const targy = selejtezheto.find((t) => t.id === targyId);
  const [mennyiseg, setMennyiseg] = useState("");
  const [szam, setSzam] = useState("");
  const [datum, setDatum] = useState(maiNap());
  const [ok, setOk] = useState("");
  const [hiba, setHiba] = useState<string | null>(null);
  const [siker, setSiker] = useState<string | null>(null);
  const [mentes, setMentes] = useState(false);
  const lista = hatarozatok(adat.targyak);
  const sztornozott = adat.targyak.flatMap((t) => t.selejtezesek.filter((s) => s.sztorno).map((s) => ({ t, s })));

  async function ment(e: React.FormEvent) {
    e.preventDefault();
    setHiba(null);
    setSiker(null);
    if (!targy) return setHiba("Válaszd ki a selejtezendő tárgyat");
    const m = mennyiseg.trim() === "" ? targy.maradek : szamBol(mennyiseg);
    if (m === null || !(m > 0)) return setHiba("A mennyiség legyen nullánál nagyobb szám");
    setMentes(true);
    try {
      await api.post(`/api/leltar/${targy.id}/selejtezes`, { mennyiseg: m, hatarozatSzam: szam, hatarozatDatuma: datum, ok });
      setSiker(`Selejtezve: ${targy.leltariSzam}. ${targy.megnevezes}. A jegyzőkönyv lent, a határozatnál nyomtatható.`);
      // ugyanaz a határozat több tárgyra is szólhat: a száma és a dátuma megmarad
      setTargyId("");
      setMennyiseg("");
      betolt();
    } catch (err) {
      setHiba(hibaSzoveg(err));
    } finally {
      setMentes(false);
    }
  }

  async function sztorno(id: string) {
    const indok = window.prompt("A selejtezés sztornózása (a tárgy visszakerül a leltárba, a bejegyzés megmarad).\n\nMiért sztornózod?");
    if (indok === null) return;
    setHiba(null);
    setSiker(null);
    try {
      await api.post(`/api/leltar/selejtezes/${id}/sztorno`, { ok: indok });
      betolt();
    } catch (err) {
      setHiba(hibaSzoveg(err));
      window.alert(hibaSzoveg(err)); // a lista alsó soránál az űrlapnál megjelenő hiba nem látszana
    }
  }

  return (
    <div className="stack">
      {szerkeszthet && (
        <form className="card stack kv-urlap" onSubmit={ment}>
          <UrlapFej cim="Selejtezés presbiteri határozat alapján" />
          <div className="kv-racs">
            <div className="field kv-s8">
              <label>Leltári tárgy *</label>
              <select value={targy ? targyId : ""} onChange={(e) => { setTargyId(e.target.value); setMennyiseg(""); }} required>
                <option value="">— válassz —</option>
                {selejtezheto.map((t) => (
                  <option key={t.id} value={t.id}>{t.leltariSzam}. {t.megnevezes} ({t.maradekSzoveg} {t.mertekEgyseg})</option>
                ))}
              </select>
            </div>
            <div className="field kv-s4">
              <label>Selejtezett mennyiség</label>
              <input value={mennyiseg} onChange={(e) => setMennyiseg(e.target.value)} inputMode="decimal" style={{ textAlign: "right" }} placeholder={targy ? `mind: ${targy.maradekSzoveg}` : ""} />
            </div>
            <div className="field kv-s3">
              <label>Határozat száma *</label>
              <input value={szam} onChange={(e) => setSzam(e.target.value)} placeholder="pl. 12/2027" required maxLength={50} />
            </div>
            <div className="field kv-s3">
              <label>Határozat dátuma *</label>
              <input type="date" value={datum} onChange={(e) => setDatum(e.target.value)} required />
            </div>
            <div className="field kv-s6">
              <label>A selejtezés oka</label>
              <input value={ok} onChange={(e) => setOk(e.target.value)} placeholder="pl. elhasználódott, javíthatatlan" maxLength={500} />
            </div>
          </div>
          <p className="kv-urlap-megj">A klenódiumok, textíliák és történeti értékű tárgyak nem selejtezhetők, ezért itt nem választhatók.</p>
          {hiba && <Uzenet tone="hiba">{hiba}</Uzenet>}
          {siker && <Uzenet tone="ok">{siker}</Uzenet>}
          <UrlapLab>
            <button className="btn" type="submit" disabled={mentes || !targy}>Selejtezés rögzítése</button>
          </UrlapLab>
        </form>
      )}

      {lista.length === 0 && (
        <TablaKartya szoveg="Selejtezések">
          <table className="kv-tabla">
            <tbody>
              <UresSor colSpan={1} ikon={IconX} cim="Még nem volt selejtezés" />
            </tbody>
          </table>
        </TablaKartya>
      )}

      {lista.map((h) => (
        <div key={h.kulcs} className="stack" style={{ gap: 8 }}>
          <SzakaszFej cim={`${h.szam} számú határozat – ${datumRo(h.datum)}`} leiras={`${h.sorok.length} tétel, összesen ${lej(h.ertek)} lej`}>
            <button type="button" className="btn btn-secondary" style={{ marginBottom: 0 }} onClick={() => { selejtezesiJegyzokonyv(gyulekezetNev, h); if (szerkeszthet) void megjelol(gyulekezetId, [hatarozatJel(h)]); }}>
              <IconPrinter style={{ width: 20, height: 20 }} />
              Jegyzőkönyv
            </button>
          </SzakaszFej>
          <TablaKartya szoveg={`A(z) ${h.szam} számú határozat tételei`} magas={false}>
            <table className="kv-tabla kv-tabla--lap">
              <thead>
                <tr>
                  <th>Lelt. sz.</th>
                  <th>Megnevezés</th>
                  <th className="r">Mennyiség</th>
                  <th className="r">Érték (lej)</th>
                  <th>Ok</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {h.sorok.map(({ targy: t, selejtezes: s }) => (
                  <tr key={s.id}>
                    <td className="kv-datum">{t.leltariSzam}.</td>
                    <td data-c="Megnevezés" className="kv-tartalom kv-lg">{t.megnevezes}</td>
                    <td data-c="Mennyiség" className="r">{s.mennyisegSzoveg} {t.mertekEgyseg}</td>
                    <td data-c="Érték (lej)" className="r">{lej(s.ertek)}</td>
                    <td data-c="Ok" className="kv-tartalom kv-lg">{s.ok}</td>
                    <td className="kv-lg">
                      {szerkeszthet && (
                        <div className="kv-muveletek">
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => sztorno(s.id)}>Sztornó</button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TablaKartya>
        </div>
      ))}
      {!szerkeszthet && hiba && <Uzenet tone="hiba">{hiba}</Uzenet>}

      {sztornozott.length > 0 && (
        <div className="card stack" style={{ gap: 6 }}>
          <strong>Sztornózott selejtezések</strong>
          {sztornozott.map(({ t, s }) => (
            <div key={s.id} className="kv-halvany">
              <Pill tone="veszely">Sztornó</Pill> {t.leltariSzam}. {t.megnevezes} – {s.mennyisegSzoveg} {t.mertekEgyseg}, {s.hatarozatSzam} ({datumRo(s.hatarozatDatuma)}): {s.sztornoOk}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
