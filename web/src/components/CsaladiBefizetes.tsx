import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { parsePenz } from "../pages/konyveles/common";
import { useNyugta } from "../lib/nyugtaValasztas";
import { fmtLej, usePaymentSession, type Kuldendo } from "../context/PaymentSessionContext";
import { NyugtaMezo } from "./NyugtaMezo";

export interface Befizeto {
  id: string;
  nev: string;
  /** Az előírt idei díj (vagy null, ha nincs). */
  esedekes: number | null;
  idenHianyzo: number;
  reszbenFizetett: boolean;
  fizetveIdenre: boolean;
}

interface HianyzoEv {
  ev: number;
  hianyzo: number;
}

interface Mezo {
  jarulek: string | null;
  adomany: string;
  ev: number | null;
  evek: HianyzoEv[] | null;
}

const IDEN = new Date().getFullYear();

/** A tag befizetés-gombja: a felirata az idei állapotot mutatja. */
export function BefizetesGomb({ fizetveIdenre, reszbenFizetett, onClick }: { fizetveIdenre: boolean; reszbenFizetett?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className={fizetveIdenre ? "btn btn-secondary btn-sm btn-kesz" : "btn btn-secondary btn-sm"}
      style={reszbenFizetett ? { background: "var(--fiz-reszben-el)", color: "#fff" } : undefined}
      title={reszbenFizetett ? "Részben fizetett - a hátralék előtöltődik" : undefined}
      onClick={(e) => {
        e.preventDefault();
        onClick();
      }}
    >
      {fizetveIdenre ? "✓ Befizetve" : reszbenFizetett ? "Részben fizetve" : "Befizetés"}
    </button>
  );
}

/** A család egy nyugtája: akinek összeget írsz be, az kerül rá. Egy szám, egy mentés. */
export function CsaladiBefizetes({ gyulekezetId, tagok, kezdoId, onClose }: { gyulekezetId: string; tagok: Befizeto[]; kezdoId: string; onClose: () => void }) {
  const { kuld } = usePaymentSession();
  const nyugta = useNyugta(gyulekezetId);
  const [mezok, setMezok] = useState<Record<string, Mezo>>({});
  const [hiba, setHiba] = useState<string | null>(null);
  const elkuldve = useRef(false);
  const urlap = useRef<HTMLFormElement>(null);
  const idk = tagok.map((t) => t.id).join();

  const mezo = (id: string): Mezo => mezok[id] ?? { jarulek: null, adomany: "", ev: null, evek: null };
  const ir = (id: string, v: Partial<Mezo>) => setMezok((o) => ({ ...o, [id]: { ...(o[id] ?? { jarulek: null, adomany: "", ev: null, evek: null }), ...v } }));

  useEffect(() => {
    let aktiv = true;
    for (const id of idk.split(",")) {
      api
        .get<{ evek: HianyzoEv[] }>(`/api/persons/${id}/hianyzo-evek`)
        .then((r) => aktiv && ir(id, { evek: r.evek }))
        .catch(() => aktiv && ir(id, { evek: [] }));
    }
    return () => {
      aktiv = false;
    };
  }, [idk]);

  useEffect(() => {
    urlap.current?.scrollIntoView({ block: "nearest" });
  }, []);

  /** A kiválasztott (alapból a legrégebbi hiányzó) év és annak hiánya. */
  function allas(t: Befizeto) {
    const m = mezo(t.id);
    const ev = m.ev ?? m.evek?.[0]?.ev ?? IDEN;
    const talalt = m.evek?.find((e) => e.ev === ev);
    const elotte = t.reszbenFizetett ? t.idenHianyzo : t.fizetveIdenre ? null : t.esedekes;
    const hianyzik = talalt?.hianyzo ?? (m.evek === null ? elotte : null);
    // a kiindulásul választott tag összege előre be van írva
    const ertek = m.jarulek ?? (t.id === kezdoId && hianyzik ? String(hianyzik) : "");
    return { m, ev, hianyzik, ertek };
  }

  const szam = (s: string) => (s.trim() === "" ? 0 : parsePenz(s));
  const osszesen = tagok.reduce((a, t) => a + (szam(allas(t).ertek) || 0) + (szam(mezo(t.id).adomany) || 0), 0);

  function mentes() {
    if (elkuldve.current) return;
    const tetelek: Kuldendo[] = [];
    for (const t of tagok) {
      const { m, ev, ertek } = allas(t);
      const jarulek = szam(ertek);
      const adomany = szam(m.adomany);
      if (Number.isNaN(jarulek) || Number.isNaN(adomany) || jarulek < 0 || adomany < 0) return setHiba(`${t.nev}: hibás összeg (pl. 150 vagy 150,50)`);
      if (jarulek > 0) tetelek.push({ url: "/api/dues-payments", torzs: { personId: t.id, ev, osszeg: jarulek }, personId: t.id, nev: t.nev, mi: String(ev), osszeg: jarulek });
      if (adomany > 0) tetelek.push({ url: "/api/donations", torzs: { personId: t.id, ev: IDEN, osszeg: adomany }, personId: t.id, nev: t.nev, mi: "adomány", osszeg: adomany });
    }
    if (!tetelek.length) return setHiba("Írj be legalább egy összeget");
    if (nyugta.hiba) return setHiba(nyugta.hiba);
    elkuldve.current = true;
    void kuld(gyulekezetId, nyugta.keres(), tetelek);
    onClose();
  }

  return (
    <form
      ref={urlap}
      className="csaladi-bef"
      onSubmit={(e) => {
        e.preventDefault();
        mentes();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <div className="csaladi-bef-sor csaladi-bef-fej">
        <strong>Egy nyugta</strong>
        <span>Egyházfenntartó</span>
        <span>Adomány</span>
      </div>
      {tagok.map((t) => {
        const { m, ev, hianyzik, ertek } = allas(t);
        return (
          <div key={t.id} className="csaladi-bef-sor">
            <span className="csaladi-bef-nev">
              {t.nev}
              {m.evek && m.evek.length > 1 ? (
                <select aria-label={`${t.nev} – melyik évre`} value={ev} onChange={(e) => ir(t.id, { ev: Number(e.target.value), jarulek: ertek ? String(m.evek!.find((x) => x.ev === Number(e.target.value))?.hianyzo ?? ertek) : m.jarulek })}>
                  {m.evek.map((x) => (
                    <option key={x.ev} value={x.ev}>
                      {x.ev}: {x.hianyzo} lej
                    </option>
                  ))}
                </select>
              ) : (
                <small>{hianyzik ? `${ev}: ${hianyzik} lej` : m.evek ? "nincs hátralék" : ev}</small>
              )}
            </span>
            <input
              autoFocus={t.id === kezdoId}
              onFocus={(e) => e.target.select()}
              inputMode="decimal"
              autoComplete="off"
              aria-label={`${t.nev} – egyházfenntartó`}
              value={ertek}
              placeholder={hianyzik ? String(hianyzik) : ""}
              onChange={(e) => ir(t.id, { jarulek: e.target.value })}
            />
            <input aria-label={`${t.nev} – adomány`} inputMode="decimal" autoComplete="off" value={m.adomany} onFocus={(e) => e.target.select()} onChange={(e) => ir(t.id, { adomany: e.target.value })} />
          </div>
        );
      })}
      <div className="csaladi-bef-lab">
        <NyugtaMezo nyugta={nyugta} />
        <strong>{nyugta.rajta ? `Összesen a nyugtán: ${fmtLej(nyugta.rajta.osszesen + osszesen)}` : `Összesen: ${fmtLej(osszesen)}`}</strong>
      </div>
      {hiba && <div className="nyugta-hiba">{hiba}</div>}
      <div className="csaladi-bef-gombok">
        <button type="submit" className="btn">
          Mentés
        </button>
        {tagok.length > 1 && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              for (const t of tagok) {
                const { hianyzik } = allas(t);
                if (hianyzik) ir(t.id, { jarulek: String(hianyzik) });
              }
            }}
          >
            Mindenkinek az előírt
          </button>
        )}
        <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
          Mégse
        </button>
      </div>
    </form>
  );
}
