import { Link } from "react-router-dom";
import { useReloadOnPayment } from "../../context/PaymentSessionContext";
import { IconCheck, IconPrinter } from "../../components/icons";
import { maiNap } from "../../lib/datum";
import { datumHu, useFejlec, useTabla, type EvAdat, type Szamla } from "./common";
import { evzarasIdeje, useEvzaras } from "./useEvzaras";
import type { Idoszak, Teendo } from "./nyomtatasiRend";
import {
  idoszakNev, szamlaRovid, teendok, tetelekValtoztak, teendoNev, useNyomtatasAllapot, useNyomtatasJelzes, useNyomtatasMuvelet, useKonyv,
  type NyomtatasMuvelet,
} from "./useNyomtatas";
import "./nyomtatas.css";

type Megnyit = (ful: "nyomtatas" | "szamadas", ev: number) => void;

/** Ugrás a könyvelés egy fülére: a hívó kezelheti (évváltással együtt), különben hivatkozás. */
function Ugras({ ful, ev, megnyit, children }: { ful: "nyomtatas" | "szamadas"; ev: number; megnyit?: Megnyit; children: React.ReactNode }) {
  return megnyit ? (
    <button type="button" className="nyomt-link" onClick={() => megnyit(ful, ev)}>{children}</button>
  ) : (
    <Link className="nyomt-link" to={`/konyveles?ful=${ful}&ev=${ev}`}>{children}</Link>
  );
}

/** A nyomtatás utáni visszajelzés: ha a lap mégsem készült el, visszatehető a listára. */
export function Visszajelzes({ muvelet }: { muvelet: NyomtatasMuvelet }) {
  return (
    <>
      {muvelet.hiba && <div className="nyomt-hiba" role="alert">{muvelet.hiba}</div>}
      {muvelet.utolso && (
        <div className="nyomt-kesz" role="status">
          <IconCheck aria-hidden="true" style={{ width: 16, height: 16 }} /> {muvelet.utolso.szoveg}
          <button type="button" className="nyomt-link" onClick={muvelet.visszatesz}>Visszateszem</button>
        </div>
      )}
    </>
  );
}

/** Egy lezárt hónap / év teendői egy sorban. */
export function IdoszakSor({ idoszak, szamlak, nyomtat, elrejt, megnyit }: {
  idoszak: Idoszak;
  szamlak: Szamla[];
  nyomtat: (t: Teendo) => void;
  elrejt: (nev: string, jelek: Teendo["jelek"]) => void;
  megnyit?: Megnyit;
}) {
  const nev = idoszakNev(idoszak.ev, idoszak.honap);
  // a csoportnaplókat egyenként nyomtatja a böngésző: egy gomb, ami mindig a következőt adja
  const csoportok = idoszak.teendok.filter((t) => t.fajta === "csoportnaplo");
  const tobbi = idoszak.teendok.filter((t) => t.fajta !== "csoportnaplo");
  const gomb = (t: Teendo, felirat: string) => (
    <button key={`${t.fajta}${t.szamlaId}${t.tetelKod}`} type="button" className="btn btn-secondary btn-sm" onClick={() => nyomtat(t)} title={t.modosult ? "A nyomtatás óta módosult" : undefined}>
      <IconPrinter aria-hidden="true" style={{ width: 16, height: 16 }} /> {felirat}{t.modosult ? " (módosult)" : ""}
    </button>
  );
  const pipa = (t: Teendo, felirat: string) => (
    <button type="button" className="btn btn-secondary btn-sm" onClick={() => elrejt(`${teendoNev(t, szamlak)} · ${nev}`, t.jelek)}>
      <IconCheck aria-hidden="true" style={{ width: 16, height: 16 }} /> {felirat}
    </button>
  );
  return (
    <div className="nyomt-sor">
      <strong className="nyomt-idoszak">{nev}</strong>
      {tobbi.map((t) => {
        if (t.fajta === "bankkivonat") return <span key={`k${t.szamlaId}`}>{pipa(t, `Banki kivonat (${szamlaRovid(szamlak, t.szamlaId)}) megvan`)}</span>;
        if (t.fajta === "szamadas" || t.fajta === "leltar") {
          return (
            <span key={t.fajta} className="nyomt-csoport">
              {t.fajta === "szamadas" ? <Ugras ful="szamadas" ev={t.ev} megnyit={megnyit}>Számadás</Ugras> : <Link className="nyomt-link" to="/leltar">Leltárjelentés</Link>}
              {pipa(t, "megvan")}
            </span>
          );
        }
        return gomb(t, teendoNev(t, szamlak));
      })}
      {csoportok.length > 0 && gomb(csoportok[0], `${teendoNev(csoportok[0], szamlak)}${csoportok.length > 1 ? ` (még ${csoportok.length - 1})` : ""}`)}
      <button type="button" className="nyomt-link" onClick={() => elrejt(nev, idoszak.teendok.flatMap((t) => t.jelek))} title="Mind kinyomtatva vagy nem kell: eltűnik a listáról">
        elrejtés
      </button>
    </div>
  );
}

/** A nyomtatandó kísérőívek egy sorban: az első azonnal nyomtatható, a többi a Nyomtatás fülön. */
export function KiseroivSor({ teendok, szamlak, nyomtat, ev, megnyit }: {
  teendok: Teendo[];
  szamlak: Szamla[];
  nyomtat: (t: Teendo) => void;
  ev: number;
  megnyit?: Megnyit;
}) {
  const t = teendok[0];
  if (!t) return null;
  return (
    <div className="nyomt-sor" role="status">
      <span>
        <strong>Kiadási kísérőív</strong> · {datumHu(t.nap!)} · {szamlaRovid(szamlak, t.szamlaId)} · {t.db} kiadás{t.modosult ? " (módosult)" : ""}
      </span>
      <button type="button" className="btn btn-sm" onClick={() => nyomtat(t)}>
        <IconPrinter aria-hidden="true" style={{ width: 16, height: 16 }} /> Nyomtatás
      </button>
      {teendok.length > 1 && <Ugras ful="nyomtatas" ev={ev} megnyit={megnyit}>+{teendok.length - 1} másik nap</Ugras>}
    </div>
  );
}

const LATHATO_IDOSZAK = 2;

/**
 * Tömör emlékeztető a lezárult hónapok és évek nyomtatandó lapjairól (az idei és a tavalyi könyvből), novembertől
 * márciusig egy sorban az évzárási listáról is. Semmit nem jelenít meg, ha nincs teendő, vagy a felhasználó csak megtekinthet.
 */
export function NyomtatasEmlekezteto({ gyulekezetId, kiseroivek = false, megnyit }: {
  gyulekezetId: string;
  /** A nyomtatandó kiadási kísérőíveket is mutassa (a Pénztárkönyv fülön ez már magától látszik). */
  kiseroivek?: boolean;
  megnyit?: Megnyit;
}) {
  const ev = Number(maiNap().slice(0, 4));
  const allapot = useNyomtatasAllapot(gyulekezetId, ev);
  const valtozas = useNyomtatasJelzes("tetel");
  // a befizetésekből keletkező tételek is számítanak
  useReloadOnPayment(tetelekValtoztak);
  const idei = useKonyv(gyulekezetId, ev, valtozas);
  const tavalyi = useKonyv(gyulekezetId, ev - 1, valtozas);
  const tabla = useTabla();
  const fejlec = useFejlec(gyulekezetId);
  const muvelet = useNyomtatasMuvelet(gyulekezetId);
  const zarandoEv = evzarasIdeje();
  const evzaras = useEvzaras(gyulekezetId, zarandoEv, zarandoEv === ev ? idei : tavalyi);
  if (!allapot?.szerkeszthet || !tabla || !fejlec) return null;

  const evek = [tavalyi, idei].filter((a): a is EvAdat => !!a).map((adat) => ({ adat, ...teendok(adat, allapot) }));
  const nyomtat = (adat: EvAdat) => (t: Teendo) => void muvelet.nyomtat(t, { gyulekezetId, gyulekezetNev: fejlec.gyulekezetNev, fejlec, adat, tabla });
  // a legutóbb lezárult időszak a legfontosabb, ezért az van elöl
  const idoszakok = evek.flatMap(({ adat, idoszakok }) => idoszakok.map((idoszak) => ({ adat, idoszak }))).reverse();
  const kiser = kiseroivek ? [...evek].reverse().find((e) => e.kiseroivek.length > 0) : undefined;
  const hatra = evzaras.sorok?.filter((s) => !s.kesz) ?? [];
  const nyomtatando = idoszakok.length > 0 || !!kiser;
  if (!nyomtatando && hatra.length === 0 && !muvelet.utolso && !muvelet.hiba) return null;

  return (
    <div className="card nyomt-emlek">
      {nyomtatando && <div className="nyomt-cim">Nyomtatásra vár</div>}
      {kiser && <KiseroivSor teendok={[...kiser.kiseroivek].reverse()} szamlak={kiser.adat.szamlak} nyomtat={nyomtat(kiser.adat)} ev={kiser.adat.ev} megnyit={megnyit} />}
      {idoszakok.slice(0, LATHATO_IDOSZAK).map(({ adat, idoszak }) => (
        <IdoszakSor key={`${idoszak.ev}-${idoszak.honap}`} idoszak={idoszak} szamlak={adat.szamlak} nyomtat={nyomtat(adat)} elrejt={muvelet.elrejt} megnyit={megnyit} />
      ))}
      {idoszakok.length > LATHATO_IDOSZAK && (
        <div>
          <Ugras ful="nyomtatas" ev={idoszakok[LATHATO_IDOSZAK].idoszak.ev} megnyit={megnyit}>+{idoszakok.length - LATHATO_IDOSZAK} korábbi időszak</Ugras>
        </div>
      )}
      {evzaras.sorok && hatra.length > 0 && (
        <div className="nyomt-sor">
          <span>
            <strong>Évzárás {zarandoEv}</strong> · {evzaras.sorok.length - hatra.length} / {evzaras.sorok.length} kész · következő: {hatra[0].cim}
          </span>
          <Link className="btn btn-secondary btn-sm" to={`/teendok?nezet=evzaras&ev=${zarandoEv}`}>Teendőlista</Link>
        </div>
      )}
      <Visszajelzes muvelet={muvelet} />
    </div>
  );
}
