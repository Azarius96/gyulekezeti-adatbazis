import { useState } from "react";
import { Osszecsukhato } from "../../components/ui/Modul";
import { IconInfo } from "../../components/icons";

/** Rövid súgókártyák a hivatalos munkafüzet két súgólapja alapján. */
const SUGO: Record<string, { cim: string; pontok: string[] }> = {
  szolgalat: {
    cim: "Súgó – szolgálati alkalmak",
    pontok: [
      "„A munkanaplóba kerül minden lelkipásztori szolgálat, amit egyházközségünkben végzünk, mi, vagy a vendég, beszolgáló, meghívott lelkipásztor, szolgálati körök szerint.” (66/2023. IT határozat)",
      "A dátum és a szolgálat jellege kötelező; a jelentésbe a dátum, a jelleg, a napszak és a résztvevők száma kerül, de a többi oszlopot is ki kell tölteni.",
      "Vasárnapi i.t.: közönséges vasárnap. Ünnepi i.t.: Újév, Böjtfő, Virágvasárnap, Nagypéntek, Áldozócsütörtök, Újzsenge, Reformáció, Advent, Óév. A sátoros ünnepeknek saját jellegük van.",
      "Hétköznapi i.t.: csak a rendszeresen tartott hétköznapi istentiszteletek.",
      "Keresztelő és temetés: minden megkeresztelt / eltemetett személy külön sor (F. = férfi/fiú, N. = nő/lány).",
      "Azonos esketés: mindkét fél református; vegyes esketés: az egyik fél más felekezetű.",
      "Du. oszlop: üresen délelőtt. A bűnbánati alkalmak általában délutániak, ott kötelező kitölteni. Ha egy vasárnap vagy ünnepnap ugyanabban a napszakban második istentisztelet is van, azt „De.2” / „Du.2” jelöléssel kell beírni: így a résztvevők összeadódnak (100 + 200 = 300), különben átlagolódnak (150).",
      "Digitális alkalmak: csak a kizárólag digitálisak (a közvetített istentiszteletet nem). Egyéb szolgálat: ami máshova nem sorolható.",
      "A „Más bibliaóra 1 / 2” megnevezését az Adatlapon kell megadni.",
    ],
  },
  katekezis: {
    cim: "Súgó – katekézis",
    pontok: [
      "A dátum és a katekézis jellege kötelező; a jelentésbe a jelleg és a résztvevők száma kerül, de a többi oszlopot is ki kell tölteni.",
      "Több vallásórás csoportnál az „egy alkalommal vallásórára járt” átlag a vallásórás hetek számával oszt, amit a „Vallásóra 1. csoport” órái adnak meg (10 + 20 gyermek két csoportban = 30).",
    ],
  },
  latogatas: {
    cim: "Súgó – családlátogatás",
    pontok: [
      "CsL = családlátogatás, BL = beteglátogatás. A jelentésbe a dátum és a jelleg kerül, de a többi oszlopot is ki kell tölteni.",
      "A sorszámozás minden évben 1-től indul.",
    ],
  },
  adatlap: {
    cim: "Súgó – lelkészi jelentés",
    pontok: [
      "Az űrlapot az Igazgatótanács a 2025. október 8-i ülésén 65/2025. szám alatt fogadta el; 2026-tól kötelező.",
      "Magába foglalja a lélekszámjelentést, az építési-javítási és a diakóniai jelentést, ezeket nem kell külön leadni.",
      "A kezdés évében kell beírni az előző évi lélekszámot és családszámot; a későbbi években az előző év záró adata jön át.",
      "A lelkipásztor és a gondnok nevét elég egyszer beírni; a következő év átveszi, csere esetén javítandó.",
      "A VII. fejezet számainak egyezniük kell a számadással. A szöveges mezők legfeljebb 200 (a IX–X. fejezetben 400) karakteresek.",
      "Alapeszköz: a törvényes küszöbnél (2500 lej) drágább, egy évnél tovább használt leltári tárgy.",
    ],
  },
};

export function SugoKartya({ melyik }: { melyik: keyof typeof SUGO }) {
  const [nyitva, setNyitva] = useState(false);
  const s = SUGO[melyik];
  return (
    <Osszecsukhato cim={s.cim} ikon={IconInfo} nyitva={nyitva} valt={() => setNyitva((n) => !n)}>
      <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 6 }}>
        {s.pontok.map((p) => <li key={p}>{p}</li>)}
      </ul>
    </Osszecsukhato>
  );
}
