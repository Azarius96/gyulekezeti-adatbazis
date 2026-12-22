import { useState } from "react";
import { Kartya, NyomtatGomb } from "../../lib/gyulEv";
import { Uzenet } from "../../components/ui/Modul";
import type { IktatoEv, Iratgyujto, Ugykor } from "./common";
import { irattariLeltar, iktatoPecset, nyomtathatoIktato, ugykorjegyzek, uresPecsetIv } from "./nyomtatvanyok";

/** Nyomtatási központ: nyomtatható iktató, irattári leltár, iktatópecsét. */
export function NyomtatasFul({ gyulekezetNev, ev, adat, iratgyujtok, ugykorok = [] }: { gyulekezetNev: string; ev: number; adat: IktatoEv; iratgyujtok: Iratgyujto[]; ugykorok?: Ugykor[] }) {
  const [lezaro, setLezaro] = useState(true);
  const [leltarKulcs, setLeltarKulcs] = useState<string>("mind");
  const [pecsetId, setPecsetId] = useState("");
  const [uzenet, setUzenet] = useState<string | null>(null);

  const pecsetes = adat.tetelek.filter((t) => !t.sztorno);
  const pecsetTetel = pecsetes.find((t) => t.id === pecsetId);

  return (
    <div className="stack">
      <div className="kv-nyomtat-racs">
      <Kartya cim="Nyomtatható iktató (IKTATOTT IRATOK)" leiras={`A(z) ${ev}. év iktatott iratai: Ikt. sz., Dátum, Beadvány száma és kelte, Cím, Tárgykivonat, Mellékletek, Elintézés, Irattári jele; számozott lapokon. Évente egyszer, december 31-i lezárással kell kinyomtatni és lefűzni.`}>
        <label className="kv-jelolo" style={{ flex: "1 1 220px" }}>
          <input type="checkbox" checked={lezaro} onChange={(e) => setLezaro(e.target.checked)} />
          <span>Lezáró sor és aláírások (lelkipásztor, főgondnok)</span>
        </label>
        <NyomtatGomb onClick={() => nyomtathatoIktato(gyulekezetNev, ev, adat.tetelek, lezaro)} disabled={adat.tetelek.length === 0} />
      </Kartya>

      <Kartya cim="Irattári leltár" leiras="Egy iratgyűjtő évi tartalomjegyzéke: S. sz., Ikt. sz., Dátum, Küldő/Címzett, Tárgy, Mellékletek, Lap szám (folyamatos lapszámozással; „Levéltári leltár” fejléc, számozott lapok). Év végén a dosszié elejére kerül.">
        <div className="field" style={{ minWidth: 280 }}>
          <label>Iratgyűjtő</label>
          <select value={leltarKulcs} onChange={(e) => setLeltarKulcs(e.target.value)}>
            <option value="mind">Az összes (amelyikben van irat)</option>
            {iratgyujtok.map((g) => (
              <option key={g.kulcs} value={g.kulcs}>{g.szam} – {g.rovid}</option>
            ))}
          </select>
        </div>
        <NyomtatGomb
          onClick={() => {
            setUzenet(null);
            if (!irattariLeltar(gyulekezetNev, ev, adat.tetelek, iratgyujtok, leltarKulcs)) setUzenet("Ebben az évben nincs irat a kiválasztott iratgyűjtőben.");
          }}
        />
        
      </Kartya>

      <Kartya cim="Ügykörjegyzék (2024-től)" leiras="Az egyházközségi ügykörjegyzék nyomtatható változata: B. szálas iratok (megőrzési idővel) és A. kötetes anyag. Az iratok rendezésekor ez az irányadó.">
        <NyomtatGomb onClick={() => ugykorjegyzek(gyulekezetNev, ugykorok)} disabled={ugykorok.length === 0} />
      </Kartya>

      <Kartya cim="Iktatópecsét" leiras="Érkezett iratra a jobb felső sarokba kerül (Szám, Tárgy, Kelt, Ikt. sz., I.gy., Elintézve); kimenő iratnál a másolat fejléce készül. Soronként az Iktatókönyv listájából is nyomtatható.">
        <div className="field" style={{ minWidth: 320 }}>
          <label>Irat</label>
          <select value={pecsetId} onChange={(e) => setPecsetId(e.target.value)}>
            <option value="">— válassz —</option>
            {pecsetes.map((t) => (
              <option key={t.id} value={t.id}>{t.szam} - {ev} · {t.cim.slice(0, 40)}</option>
            ))}
          </select>
        </div>
        <NyomtatGomb onClick={() => pecsetTetel && iktatoPecset(gyulekezetNev, pecsetTetel)} disabled={!pecsetTetel} />
        <NyomtatGomb onClick={() => uresPecsetIv(gyulekezetNev)} felirat="Üres pecsét-ív (kézi kitöltéshez)" />
      </Kartya>
      </div>
      {uzenet && <Uzenet tone="hiba">{uzenet}</Uzenet>}
    </div>
  );
}
