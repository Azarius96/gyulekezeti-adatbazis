import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { Kartya, NyomtatGomb } from "../../lib/gyulEv";
import { Osszecsukhato, Uzenet } from "../../components/ui/Modul";
import { IconInfo } from "../../components/icons";
import { HONAPOK, tetelCsoportok, useFejlec, type EvAdat, type Tabla } from "./common";
import { csoportNaploNyomtat, extrasDeCont, foKonyv, kasszakonyvNap, kiadasosNapok, kiseroivNap, szamlaNaplo, type CsoportSor } from "./nyomtatvanyok";
import { maiNap } from "../../lib/datum";

/** Nyomtatási központ: a hivatalos könyvelési lapok a felvitt tételekből. */
export function NyomtatasFul({ gyulekezetId, gyulekezetNev, ev, adat, tabla }: { gyulekezetId: string; gyulekezetNev: string; ev: number; adat: EvAdat; tabla: Tabla }) {
  const fejlec = useFejlec(gyulekezetId);
  const kassza = adat.szamlak.find((s) => s.tipus === "KASSZA");
  const ma = maiNap();
  const [nap, setNap] = useState(ma.startsWith(String(ev)) ? ma : `${ev}-01-01`);
  const [naploSzamla, setNaploSzamla] = useState(kassza?.id ?? adat.szamlak[0]?.id ?? "");
  const [naploHonap, setNaploHonap] = useState<string>("ev");
  const [fokHonap, setFokHonap] = useState(String(Math.min(12, Math.max(1, ma.startsWith(String(ev)) ? new Date().getMonth() + 1 : 1))));
  const [szuro, setSzuro] = useState("");
  const [csTetel, setCsTetel] = useState("");
  const [uzenet, setUzenet] = useState<string | null>(null);
  const [kiserSzamla, setKiserSzamla] = useState(kassza?.id ?? adat.szamlak[0]?.id ?? "");
  const kiserNapok = kiadasosNapok(adat.tetelek, kiserSzamla);
  const [kiserNap, setKiserNap] = useState("");
  // a kísérőívhez csak olyan nap választható, amelyen a számlán van kiadás
  useEffect(() => {
    setKiserNap((n) => (kiserNapok.includes(n) ? n : (kiserNapok[kiserNapok.length - 1] ?? "")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kiserSzamla, adat.tetelek]);
  const bankok = adat.szamlak.filter((sz) => sz.tipus === "BANK");
  const [extraSzamla, setExtraSzamla] = useState(bankok[0]?.id ?? "");
  const [extraTol, setExtraTol] = useState(`${ev}-01-01`);
  const [extraIg, setExtraIg] = useState(`${ev}-12-31`);
  const [extraIrany, setExtraIrany] = useState<"BEVETEL" | "KIADAS" | "MIND">("KIADAS");

  const [utmutato, setUtmutato] = useState(false);
  const naploSz = adat.szamlak.find((s) => s.id === naploSzamla);

  return (
    <div className="stack">
      <div className="kv-nyomtat-racs">
      <Kartya cim="Kasszakönyv (napi)" leiras="A kiválasztott nap kasszatételei az előző napi egyenleggel; naponta, a pénztári mozgások után kell kinyomtatni.">
        <div className="field" style={{ width: 160 }}>
          <label>Nap</label>
          <input type="date" value={nap} min={`${ev}-01-01`} max={`${ev}-12-31`} onChange={(e) => setNap(e.target.value)} />
        </div>
        <NyomtatGomb disabled={!kassza} onClick={() => kassza && kasszakonyvNap(gyulekezetNev, kassza, adat.tetelek, adat.szamlak, tabla, nap)} />
      </Kartya>

      <Kartya cim="Kassza- és banki napló" leiras="Egy számla tételei egy hónapra vagy az egész évre (a banki könyvet évente egyszer, január–december nyomtatják ki).">
        <div className="field" style={{ minWidth: 200 }}>
          <label>Számla</label>
          <select value={naploSzamla} onChange={(e) => setNaploSzamla(e.target.value)}>
            {adat.szamlak.map((s) => (
              <option key={s.id} value={s.id}>{s.kod === "K" ? "Kassza" : `${s.kod} – ${s.nev}`}</option>
            ))}
          </select>
        </div>
        <div className="field" style={{ width: 170 }}>
          <label>Időszak</label>
          <select value={naploHonap} onChange={(e) => setNaploHonap(e.target.value)}>
            <option value="ev">Egész év</option>
            {HONAPOK.map((h, i) => (
              <option key={h} value={i + 1}>{h}</option>
            ))}
          </select>
        </div>
        <NyomtatGomb disabled={!naploSz} onClick={() => naploSz && szamlaNaplo(gyulekezetNev, naploSz, adat.tetelek, adat.szamlak, tabla, ev, naploHonap === "ev" ? null : Number(naploHonap))} />
      </Kartya>

      <Kartya cim="Főkönyv (Registrul-jurnal)" leiras="Havonta, a kassza és a bank együtt, külön készpénz- és banki oszloppal; kétoldalasan, a lelkipásztor és a számvevő aláírásával őrzendő meg.">
        <div className="field" style={{ width: 170 }}>
          <label>Hónap</label>
          <select value={fokHonap} onChange={(e) => setFokHonap(e.target.value)}>
            {HONAPOK.map((h, i) => (
              <option key={h} value={i + 1}>{h}</option>
            ))}
          </select>
        </div>
        <NyomtatGomb onClick={() => foKonyv(gyulekezetNev, adat.szamlak, adat.tetelek, tabla, ev, Number(fokHonap))} />
      </Kartya>

      <Kartya cim="Csoportnapló" leiras="Költségvetési tételenként az év összes tétele (az év lezárása után kell kinyomtatni). Tétel nélkül, csak szöveggel is szűrhető: a név, a megjegyzés és a román magyarázat között keres (? = egy tetszőleges betű, * = bármennyi betű).">
        <div className="field" style={{ minWidth: 260 }}>
          <label>Költségvetési tétel</label>
          <select value={csTetel} onChange={(e) => setCsTetel(e.target.value)}>
            <option value="">Bármelyik tétel (szűrés szöveggel)</option>
            {(["BEVETEL", "KIADAS"] as const).flatMap((irany) =>
              tetelCsoportok(tabla, irany).map((cs) => (
                <optgroup key={`${irany}${cs.cim}`} label={cs.cim}>
                  {cs.tetelek.map((t) => (
                    <option key={t.kod} value={t.kod}>{t.kod} – {t.hu}</option>
                  ))}
                </optgroup>
              )),
            )}
          </select>
        </div>
        <div className="field" style={{ minWidth: 220 }}>
          <label>Szöveg (üresen minden tétel)</label>
          <input value={szuro} onChange={(e) => setSzuro(e.target.value)} placeholder="pl. villany*  vagy  Kov?cs" />
        </div>
        <NyomtatGomb
          onClick={async () => {
            setUzenet(null);
            try {
              const r = await api.get<{ sorok: CsoportSor[] }>(`/api/konyveles/csoportnaplo?gyulekezetId=${gyulekezetId}&ev=${ev}&tetel=${encodeURIComponent(csTetel)}&szuro=${encodeURIComponent(szuro)}`);
              csoportNaploNyomtat({ gyulekezetNev, ev, tetel: csTetel, szuro, sorok: r.sorok, tabla });
            } catch (e) {
              setUzenet(e instanceof Error ? e.message : "Nem sikerült összeállítani a csoportnaplót");
            }
          }}
        />
      </Kartya>

      <Kartya cim="Kiadási kísérőív (napi)" leiras="Egy számla egy napjának kiadásai, a kifizetések mellé csatolandó (20 sor oldalanként, évi folyamatos kiadási sorszámmal). Csak olyan nap választható, amelyen a számlán van kiadás.">
        <div className="field" style={{ minWidth: 200 }}>
          <label>Számla</label>
          <select value={kiserSzamla} onChange={(e) => setKiserSzamla(e.target.value)}>
            {adat.szamlak.map((sz) => (
              <option key={sz.id} value={sz.id}>{sz.kod === "K" ? "Kassza" : `${sz.kod} – ${sz.nev}`}</option>
            ))}
          </select>
        </div>
        <div className="field" style={{ width: 180 }}>
          <label>Nap</label>
          <select value={kiserNap} onChange={(e) => setKiserNap(e.target.value)} disabled={kiserNapok.length === 0}>
            {kiserNapok.length === 0 && <option value="">Nincs kiadás</option>}
            {kiserNapok.map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </div>
        <NyomtatGomb
          disabled={!kiserNap}
          onClick={() => {
            const sz = adat.szamlak.find((x) => x.id === kiserSzamla);
            if (sz && kiserNap) kiseroivNap({ gyulekezetNev, fejlec, szamla: sz, nap: kiserNap, tetelek: adat.tetelek, szamlak: adat.szamlak, tabla });
          }}
        />
      </Kartya>

      <Kartya cim="Extras de cont (egyeztető kivonat)" leiras="A bankszámla tételeiből előtöltött egyeztető nyomtatvány (felek közti egyenleg-megerősítéshez). Az irány és az időszak választható.">
        <div className="field" style={{ minWidth: 200 }}>
          <label>Bankszámla</label>
          <select value={extraSzamla} onChange={(e) => setExtraSzamla(e.target.value)} disabled={bankok.length === 0}>
            {bankok.length === 0 && <option value="">Nincs bankszámla</option>}
            {bankok.map((sz) => (
              <option key={sz.id} value={sz.id}>{sz.kod} – {sz.nev}</option>
            ))}
          </select>
        </div>
        <div className="field" style={{ width: 150 }}>
          <label>Kezdete</label>
          <input type="date" value={extraTol} min={`${ev}-01-01`} max={`${ev}-12-31`} onChange={(e) => e.target.value && setExtraTol(e.target.value)} />
        </div>
        <div className="field" style={{ width: 150 }}>
          <label>Vége</label>
          <input type="date" value={extraIg} min={`${ev}-01-01`} max={`${ev}-12-31`} onChange={(e) => e.target.value && setExtraIg(e.target.value)} />
        </div>
        <div className="field" style={{ width: 150 }}>
          <label>Irány</label>
          <select value={extraIrany} onChange={(e) => setExtraIrany(e.target.value as "BEVETEL" | "KIADAS" | "MIND")}>
            <option value="KIADAS">Kiadások</option>
            <option value="BEVETEL">Bevételek</option>
            <option value="MIND">Mind</option>
          </select>
        </div>
        <NyomtatGomb
          disabled={!extraSzamla || extraTol > extraIg}
          onClick={() => {
            const sz = adat.szamlak.find((x) => x.id === extraSzamla);
            if (sz) extrasDeCont({ gyulekezetNev, fejlec, szamla: sz, szamlak: adat.szamlak, tabla, tetelek: adat.tetelek, tol: extraTol, ig: extraIg, irany: extraIrany });
          }}
        />
      </Kartya>

      </div>

      {uzenet && <Uzenet tone="hiba">{uzenet}</Uzenet>}

      <Osszecsukhato cim="Mit kell kinyomtatni? · Pénzügyi vizsgálat (útmutató)" ikon={IconInfo} nyitva={utmutato} valt={() => setUtmutato(!utmutato)}>
        <div className="stack">
          <div>
            <strong>Mit kell kinyomtatni?</strong>
            <ul style={{ margin: "4px 0 0 18px" }}>
              <li>A naponkénti kasszakönyvi lapot nem kell kinyomtatni, csak a havonkénti kasszakönyvet; hónap végén egy példányban ki kell nyomtatni, azzal zárjuk le a hónapot.</li>
              <li>A kiadási kísérőívet a készpénzes és a banki kifizetések mellé is ki kell nyomtatni.</li>
              <li>A banki iratgyűjtőbe a havi banki kivonatot (extras) kell kinyomtatni a záráshoz; a napi kivonatot nem.</li>
              <li>A banknaplót csak év végén, éves változatban (január–december) kell kinyomtatni.</li>
              <li>A csoportnaplót az év lezárása után kell kinyomtatni.</li>
              <li>A Főkönyvet (Registru Jurnal) kötelező kinyomtatni, lehetőleg kétoldalasan; a lapokat lefűzzük, öt évenként vagy 200 lap után kemény laptáblába köttetjük.</li>
              <li>Az iratok rendezésekor a 2024. január 1-től érvényes egyházközségi ügykörjegyzéket vegyük figyelembe (Iktató → Nyomtatás).</li>
            </ul>
          </div>
          <div>
            <strong>Pénzügyi vizsgálatkor bemutatandó iratok (pénzügyvitel)</strong>
            <ul style={{ margin: "4px 0 0 18px" }}>
              <li>Az előző pénzügyi ellenőrzés jegyzőkönyve és a meghagyások teljesítéséről szóló jelentés.</li>
              <li>Költségvetés és költségvetés-kiegészítés, számadás – a presbiteri határozattal, az esperesi hivatal iktatószámával, az esperes és a számvevő aláírásával.</li>
              <li>A gazdasági bizottság félévenkénti pénzügyi ellenőrzésének jegyzőkönyvei.</li>
              <li>Kasszakönyv havonként nyomtatva, a kiadási kísérőívek, esetenként a bevételi iratok lefűzve; segélyezésnél a presbiteri határozatok.</li>
              <li>Nyugta- és számlatömbök, azok anyagraktárkönyvei (az EREK-ben csak az iratterjesztőből vásárolt sorszámozott nyugta használható).</li>
              <li>Banki iratgyűjtők bankszámlánként, az éves banknapló a számlakivonatokkal; Naplóregiszter (Registru jurnal); csoportnaplók.</li>
              <li>Gépkocsi-költségnél (ha nem az egyházközség tulajdona) ingyenes használati szerződés vagy kiszállási lap; pályázatok elszámolása, hitelek követése, egyesületek beszámolója.</li>
              <li>Leltár: leltárkönyv, leltárívek, a leírásra javasolt tárgyak jegyzőkönyve, vagyon-leltárjelentés, leltárregiszter, alapeszközök nyilvántartási lapja, telekkönyvi kivonatok, bérleti szerződések (a bérjövedelem 10%-ának befizetése).</li>
            </ul>
          </div>
        </div>
      </Osszecsukhato>

      <p className="kv-urlap-megj">
        A napi kiadási kísérőív a Könyv fülön, a kiadási sor végén is nyomtatható; a költségvetés és a számadás a saját fülén.
      </p>
    </div>
  );
}
