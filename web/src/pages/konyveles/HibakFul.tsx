import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { PageLoader } from "../../components/Loading";
import { Pill, StatKartya, StatRacs, UresAllapot, Uzenet } from "../../components/ui/Modul";
import { IconAlertTriangle, IconCheck, IconInfo } from "../../components/icons";

interface Hiba {
  szint: "hiba" | "figyelmeztetes";
  kod: string;
  uzenet: string;
  datum?: string;
}

/** A könyvelés ellenőrzése (az Excel „Hibák" lapja): párosítatlan átvezetés, negatív egyenleg, kasszaplafon, számadási egyenleg. */
export function HibakFul({ gyulekezetId, ev, frissit }: { gyulekezetId: string; ev: number; frissit: number }) {
  const [hibak, setHibak] = useState<Hiba[] | null>(null);
  const [uzenet, setUzenet] = useState<string | null>(null);
  useEffect(() => {
    setHibak(null);
    api
      .get<{ hibak: Hiba[] }>(`/api/konyveles/hibak?gyulekezetId=${gyulekezetId}&ev=${ev}`)
      .then((r) => setHibak(r.hibak))
      .catch(() => setUzenet("Nem sikerült lefuttatni az ellenőrzést"));
  }, [gyulekezetId, ev, frissit]);

  if (uzenet) return <Uzenet tone="hiba">{uzenet}</Uzenet>;
  if (!hibak) return <PageLoader compact />;
  if (hibak.length === 0)
    return (
      <div className="card" style={{ borderColor: "rgba(52, 199, 89, 0.55)" }}>
        <UresAllapot ikon={IconCheck} szin="green" cim="Nincs hiba" leiras="Minden átvezetésnek megvan a párja, egyetlen számla sem megy negatívba, és a számadási egyenleg egyezik a kassza és a bankszámlák egyenlegével." />
      </div>
    );
  const hibaDb = hibak.filter((h) => h.szint === "hiba").length;
  const figyDb = hibak.length - hibaDb;
  // a hibák elöl, utánuk a figyelmeztetések
  const rendezett = [...hibak].sort((a, b) => (a.szint === b.szint ? 0 : a.szint === "hiba" ? -1 : 1));
  return (
    <div className="stack">
      <StatRacs>
        <StatKartya cim="Hiba" ertek={hibaDb} ikon={IconAlertTriangle} szin={hibaDb ? "red" : "green"} veszely={hibaDb > 0} alcim="ki kell javítani" />
        <StatKartya cim="Figyelmeztetés" ertek={figyDb} ikon={IconInfo} szin={figyDb ? "orange" : "green"} alcim="ellenőrizendő" />
      </StatRacs>
      <div className="card kv-hibalista">
        {rendezett.map((h, i) => (
          <div key={i} className={`kv-hiba kv-hiba--${h.szint}`}>
            <Pill tone={h.szint === "hiba" ? "veszely" : "figyelem"}>{h.szint === "hiba" ? "Hiba" : "Figyelem"}</Pill>
            <span className="kv-hiba-szoveg">{h.uzenet}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
