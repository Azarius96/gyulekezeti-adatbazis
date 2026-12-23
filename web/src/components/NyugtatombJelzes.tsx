import { Link } from "react-router-dom";
import { useNyugtatombok, type NyugtatombAdat } from "../lib/nyugtatomb";
import { Uzenet } from "./ui/Modul";
import { useGyulekezetek } from "./GyulekezetSelect";

/** Figyelmeztetés, ha fogytán a nyugtatömb, vagy a számozás új tömbbe lép. Ha nincs teendő, semmit nem mutat. */
export function NyugtatombSav({ adat, nev }: { adat: NyugtatombAdat | null; nev?: string }) {
  if (!adat) return null;
  const kovetkezo = adat.tombok.find((t) => t.sajat && t.allapot === "RAKTARON");
  const link = (
    <Link className="btn btn-secondary btn-sm" to="/raktar?ful=tombok">
      Nyugtatömbök
    </Link>
  );
  return (
    <>
      {adat.vasarolni && (
        <Uzenet tone="figyelem" gomb={link}>
          <strong>
            {nev ? `${nev}: ` : ""}
            {adat.raktaron === 0 ? "Elfogyott a nyugtatömb a raktárból" : "Elfogyóban a nyugtatömb: csak 1 maradt a raktárban"}
            {adat.raktaron === 1 && kovetkezo ? ` (${kovetkezo.tol}–${kovetkezo.ig})` : ""}.
          </strong>{" "}
          Vásárolni kell.
        </Uzenet>
      )}
      {adat.ugras && (
        <Uzenet tone="info" gomb={link}>
          {nev ? `${nev}: ` : ""}A(z) {adat.ugras.elozo} volt a tömb utolsó lapja, a számozás a következővel folytatódik: <strong>{adat.ugras.tol}–{adat.ugras.ig}</strong>.
          {!adat.ugras.kiadva && " A kiadását még nem rögzítetted a raktárban."}
        </Uzenet>
      )}
    </>
  );
}

export function NyugtatombJelzes({ gyulekezetId, frissit, nev }: { gyulekezetId: string; frissit?: unknown; nev?: string }) {
  return <NyugtatombSav adat={useNyugtatombok(gyulekezetId, frissit)} nev={nev} />;
}

/** Áttekintő oldalakra: a kiválasztott gyülekezet, vagy ha nincs kiválasztva, mindegyik (legfeljebb 5) jelzése. */
export function NyugtatombJelzesek({ gyulekezetId }: { gyulekezetId: string }) {
  const gyulekezetek = useGyulekezetek();
  const lista = gyulekezetId ? gyulekezetek.filter((g) => g.id === gyulekezetId) : gyulekezetek.slice(0, 5);
  return (
    <>
      {lista.map((g) => (
        <NyugtatombJelzes key={g.id} gyulekezetId={g.id} nev={gyulekezetek.length > 1 ? g.nev : undefined} />
      ))}
    </>
  );
}
