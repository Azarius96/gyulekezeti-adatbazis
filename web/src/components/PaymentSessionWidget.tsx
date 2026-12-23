import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { EllenorzendoLista } from "./EllenorzendoLista";
import { fmtLej, usePaymentSession, type NyugtaInfo, type SessionPayment } from "../context/PaymentSessionContext";

interface Allapot {
  kovetkezo: string | null;
  szamlak: { id: string; kod: string; nev: string; tipus: "KASSZA" | "BANK" }[];
}

interface NyugtaAdat {
  id: string;
  gyulekezetId: string;
  szam: string | null;
  szamlaId: string;
  konyvelendo: boolean;
  datum: string;
  tetelek: { id: string; tipus: string; hivatkozasId: string; nev: string; leiras: string | null; ev: number | null; osszeg: number }[];
}

/** Egy gyülekezet része az összesítőben: a nyugtája (ha van), az azon lévő és a könyvelésen kívüli befizetések. */
interface Csoport {
  gyulekezetId: string;
  allapot: Allapot | null;
  nyugta: NyugtaAdat | null;
  sorok: { kulcs: string; nev: string; mi: string; fajta: SessionPayment["kind"]; osszeg: number; kivesz?: string }[];
  /** A nyugta nélküli befizetések (az első szám megadásakor ezek kerülhetnek rá). */
  csatolhato: { tipus: string; id: string }[];
}

const FAJTAK: { kind: SessionPayment["kind"]; felirat: string }[] = [
  { kind: "dues", felirat: "egyházfenntartó" },
  { kind: "donation", felirat: "adomány" },
  { kind: "gift", felirat: "ajándék" },
  { kind: "grave", felirat: "sírhelymegváltás" },
];

const TIPUS_FAJTA: Record<string, SessionPayment["kind"]> = { JARULEK: "dues", NYITO: "dues", ADOMANY: "donation", AJANDEK: "gift", SIRHELY: "grave" };

const tetelFelirat = (e: SessionPayment) =>
  e.kind === "donation" ? "adomány" : e.kind === "gift" ? `ajándék${e.cimke ? `: ${e.cimke}` : ""}` : e.kind === "grave" ? "sírhelymegváltás" : e.ev === null ? "korábbi tartozás" : String(e.ev);

const nyugtaTetelFelirat = (t: NyugtaAdat["tetelek"][number]) =>
  t.tipus === "ADOMANY" ? "adomány" : t.tipus === "AJANDEK" ? `ajándék${t.leiras ? `: ${t.leiras}` : ""}` : t.tipus === "SIRHELY" ? "sírhelymegváltás" : t.tipus === "NYITO" ? "korábbi tartozás" : String(t.ev ?? "");

const hibaSzoveg = (e: unknown) => (e instanceof Error ? e.message : "A mentés nem sikerült");

/** Diszkrét sarokablak: az aktuális munkamenetben rögzített befizetések összege és a nyugta adatai - egy munkamenet, egy nyugta. */
export function PaymentSessionWidget() {
  const { entries, version, munkamenet, remove, clear, frissit, figyelmeztetes, setFigyelmeztetes } = usePaymentSession();
  const [open, setOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [allapotok, setAllapotok] = useState<Record<string, Allapot>>({});
  const [nyugtak, setNyugtak] = useState<Record<string, NyugtaAdat>>({});

  const gyulekezetek = useMemo(() => [...new Set(entries.flatMap((e) => (e.gyulekezetId ? [e.gyulekezetId] : [])))], [entries]);
  // gyülekezetenként a legutóbbi nyugta
  const nyugtaIdk = useMemo(() => {
    const ki: Record<string, string> = {};
    for (const e of entries) if (e.gyulekezetId && e.nyugtaId) ki[e.gyulekezetId] = e.nyugtaId;
    return ki;
  }, [entries]);
  const kulcs = `${gyulekezetek.join()}|${Object.values(nyugtaIdk).join()}`;

  useEffect(() => {
    let aktiv = true;
    for (const g of gyulekezetek) {
      api
        .get<Allapot>(`/api/nyugtak/allapot?gyulekezetId=${g}`)
        .then((a) => aktiv && setAllapotok((elozo) => ({ ...elozo, [g]: a })))
        .catch(() => {});
    }
    for (const id of Object.values(nyugtaIdk)) {
      api
        .get<NyugtaAdat>(`/api/nyugtak/${id}`)
        .then((n) => aktiv && setNyugtak((elozo) => ({ ...elozo, [id]: n })))
        .catch(() => {});
    }
    return () => {
      aktiv = false;
    };
    // a kulcs a gyülekezetek és nyugták listáját fedi le
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kulcs, version]);

  const csoportok = useMemo<Csoport[]>(() => {
    const idk = [...new Set(entries.map((e) => e.gyulekezetId ?? ""))];
    return idk.map((g) => {
      const nyugta = nyugtak[nyugtaIdk[g]] ?? null;
      const sajat = entries.filter((e) => (e.gyulekezetId ?? "") === g);
      // a nyugtán lévők a szerverről (a javítás / törlés is látszik), a többi a munkamenetből
      const nyugtan = (nyugta?.tetelek ?? []).map((t) => ({ kulcs: t.id, nev: t.nev, mi: nyugtaTetelFelirat(t), fajta: TIPUS_FAJTA[t.tipus] ?? "dues", osszeg: t.osszeg }));
      const kivul = sajat.filter((e) => !nyugta || e.nyugtaId !== nyugta.id);
      return {
        gyulekezetId: g,
        allapot: allapotok[g] ?? null,
        nyugta,
        sorok: [...nyugtan, ...kivul.map((e) => ({ kulcs: e.key, nev: e.nev, mi: tetelFelirat(e), fajta: e.kind, osszeg: e.osszeg, kivesz: e.key }))],
        csatolhato: kivul.flatMap((e) => (!e.nyugtaId && e.hivatkozas ? [e.hivatkozas] : [])),
      };
    });
  }, [entries, nyugtak, nyugtaIdk, allapotok]);

  // amit a kettőzés elleni ellenőrzés kiszűrt: azonnal látszódjon (a sarokablak magától kinyílik)
  const kiszurtIdk = entries.flatMap((e) => (e.kiszurve && e.hivatkozas ? [e.hivatkozas.id] : []));
  const kiszurtDb = kiszurtIdk.length;
  useEffect(() => {
    if (kiszurtDb > 0) setOpen(true);
  }, [kiszurtDb]);

  if (entries.length === 0) return null;

  const sorok = csoportok.flatMap((c) => c.sorok);
  const total = sorok.reduce((sum, e) => sum + e.osszeg, 0);
  const fajtankent = FAJTAK.map((f) => ({ ...f, osszeg: sorok.filter((e) => e.fajta === f.kind).reduce((sum, e) => sum + e.osszeg, 0) })).filter((f) => f.osszeg > 0);
  const fejNyugta = csoportok.length === 1 ? csoportok[0].nyugta : null;
  const szamozasHianyzik = csoportok.some((c) => c.allapot && c.allapot.kovetkezo === null);
  const fejCim = fejNyugta?.szam && fejNyugta.konyvelendo ? `Nyugta ${fejNyugta.szam} · ` : szamozasHianyzik ? "Nyugtaszám? · " : "";

  return (
    <div
      className="card no-print"
      style={{
        position: "fixed",
        right: 10,
        bottom: 10,
        zIndex: 50,
        width: open ? 300 : "auto",
        maxWidth: "calc(100vw - 20px)",
        maxHeight: "calc(100vh - 80px)",
        overflowY: "auto",
        padding: "5px 10px",
        gap: 4,
        borderRadius: 10,
        boxShadow: "0 4px 16px rgba(30, 55, 45, 0.18)",
        // nyitva űrlapmezők vannak benne: a mögötte lévő szöveg ne látsszon át
        background: open ? "var(--color-bg)" : "var(--glass-bg)",
        border: "1px solid var(--color-border-strong)",
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="A mostani nyugta befizetéseinek összege"
        aria-expanded={open}
        style={{
          display: "flex",
          alignItems: "baseline",
          justifyContent: "space-between",
          gap: 10,
          background: "none",
          border: "none",
          padding: 0,
          cursor: "pointer",
          color: "var(--color-text)",
          font: "inherit",
          textAlign: "left",
        }}
      >
        <span style={{ color: "var(--color-text-muted)", fontSize: 12 }}>
          {fejCim}Befizetések ({sorok.length}) {open ? "▾" : "▴"}
        </span>
        <strong style={{ fontFamily: "var(--font-display)", fontSize: "var(--font-size-base)" }}>{fmtLej(total)}</strong>
      </button>
      {figyelmeztetes && (
        <div role="alert" style={{ color: "var(--color-danger)", fontSize: 12, maxWidth: 280 }} onClick={() => setFigyelmeztetes(null)}>
          {figyelmeztetes}
        </div>
      )}
      {open && (
        <div className="stack" style={{ gap: 6 }}>
          {csoportok.map((c) => (
            <div key={c.gyulekezetId} className="stack" style={{ gap: 4 }}>
              {c.gyulekezetId && kiszurtDb > 0 && <EllenorzendoLista gyulekezetId={c.gyulekezetId} csakIdk={kiszurtIdk} />}
              {c.gyulekezetId && c.allapot && (
                <NyugtaMezok
                  key={`${c.gyulekezetId}-${c.nyugta?.id ?? ""}`}
                  csoport={c}
                  munkamenet={munkamenet}
                  onValtozott={(n) => {
                    setFigyelmeztetes(n?.figyelmeztetes ?? null);
                    frissit();
                  }}
                />
              )}
              <div style={{ maxHeight: 150, overflowY: "auto" }} className="stack">
                {c.sorok.map((e) => (
                  <div key={e.kulcs} className="row" style={{ justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 12, flexWrap: "nowrap" }}>
                    <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {e.nev}
                      <span style={{ color: "var(--color-text-muted)" }}> · {e.mi}</span>
                      {c.nyugta && e.kivesz && <span style={{ color: "var(--color-text-muted)" }}> (nincs a nyugtán)</span>}
                    </span>
                    <span style={{ whiteSpace: "nowrap" }}>
                      {fmtLej(e.osszeg)}{" "}
                      {e.kivesz && (
                        <button
                          type="button"
                          title="Kivétel az összesítőből (a rögzített befizetés nem törlődik)"
                          onClick={() => remove(e.kivesz!)}
                          style={{ background: "none", border: "none", color: "var(--color-text-muted)", cursor: "pointer", padding: "0 4px", font: "inherit" }}
                        >
                          ×
                        </button>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
          {fajtankent.length > 1 && (
            <div style={{ color: "var(--color-text-muted)", fontSize: 12 }}>{fajtankent.map((f) => `${f.felirat} ${fmtLej(f.osszeg)}`).join(" · ")}</div>
          )}
          <div className="row" style={{ justifyContent: "flex-end" }}>
            {confirmClear ? (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    clear();
                    setConfirmClear(false);
                  }}
                >
                  Igen, új nyugta
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirmClear(false)}>
                  Mégse
                </button>
              </>
            ) : (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirmClear(true)}>
                Nullázás (új nyugta)
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** A nyugta száma, számlája és a "Ne kerüljön a könyvelésbe" kapcsoló; számozás nélkül az első szám bekérése. */
function NyugtaMezok({ csoport, munkamenet, onValtozott }: { csoport: Csoport; munkamenet: string; onValtozott: (n: NyugtaInfo | null) => void }) {
  const { record, entries } = usePaymentSession();
  const { allapot, nyugta, gyulekezetId } = csoport;
  const [szam, setSzam] = useState(nyugta?.szam ?? "");
  const [hiba, setHiba] = useState<string | null>(null);
  const [mentes, setMentes] = useState(false);

  useEffect(() => setSzam(nyugta?.szam ?? ""), [nyugta?.szam]);

  const modosit = useCallback(
    async (adat: { szam?: string; szamlaId?: string; konyvelendo?: boolean }) => {
      if (!nyugta) return;
      setHiba(null);
      try {
        onValtozott(await api.patch<NyugtaInfo>(`/api/nyugtak/${nyugta.id}`, adat));
      } catch (err) {
        setHiba(hibaSzoveg(err));
        setSzam(nyugta.szam ?? "");
      }
    },
    [nyugta, onValtozott],
  );

  async function elsoSzam(e: React.FormEvent) {
    e.preventDefault();
    if (!szam.trim()) return;
    setMentes(true);
    setHiba(null);
    try {
      const r = await api.put<{ nyugta: NyugtaInfo | null }>("/api/nyugtak/szamozas", {
        gyulekezetId,
        kovetkezo: szam.trim(),
        munkamenet,
        csatol: csoport.csatolhato,
      });
      if (r.nyugta) {
        // a most nyugtára került befizetések megkapják a nyugta azonosítóját
        const csatoltak = new Set(csoport.csatolhato.map((c) => c.id));
        for (const x of entries) {
          if (x.hivatkozas && csatoltak.has(x.hivatkozas.id))
            record({ ...x, valasz: { hivatkozas: x.hivatkozas, gyulekezetId, szamozas: true, nyugta: r.nyugta } });
        }
      }
      onValtozott(r.nyugta);
    } catch (err) {
      setHiba(hibaSzoveg(err));
    } finally {
      setMentes(false);
    }
  }

  const hibaSor = hiba && <div style={{ color: "var(--color-danger)", fontSize: 12 }}>{hiba}</div>;

  if (!nyugta) {
    if (allapot!.kovetkezo !== null) {
      return <div style={{ color: "var(--color-text-muted)", fontSize: 12 }}>A következő nyugtaszám: {allapot!.kovetkezo}</div>;
    }
    return (
      <form onSubmit={elsoSzam} className="stack" style={{ gap: 4 }}>
        <div style={{ fontSize: 12 }}>
          Add meg ennek a nyugtának a számát: a tételei bekerülnek a könyvelésbe, a következő nyugták sorban kapnak számot.
        </div>
        <div className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
          <input value={szam} onChange={(e) => setSzam(e.target.value)} placeholder="Első nyugtaszám" aria-label="Első nyugtaszám" style={{ minWidth: 0, flex: 1, fontSize: 16 }} />
          <button type="submit" className="btn btn-sm" disabled={mentes || !szam.trim()}>
            Beállítás
          </button>
        </div>
        {hibaSor}
      </form>
    );
  }

  const bank = allapot!.szamlak.find((s) => s.id === nyugta.szamlaId)?.tipus === "BANK";
  return (
    <div className="stack" style={{ gap: 4 }}>
      {nyugta.konyvelendo && !bank && (
        <label className="row" style={{ gap: 6, alignItems: "center", flexWrap: "nowrap", fontSize: 12 }}>
          Nyugtaszám
          <input
            value={szam}
            onChange={(e) => setSzam(e.target.value)}
            onBlur={() => {
              if (szam.trim() && szam.trim() !== nyugta.szam) void modosit({ szam: szam.trim() });
              else setSzam(nyugta.szam ?? "");
            }}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            title="Ha átírod, ez lesz a nyugta száma, és a következő innen folytatódik"
            style={{ minWidth: 0, flex: 1, fontSize: 16, fontWeight: 700 }}
          />
        </label>
      )}
      <label className="row" style={{ gap: 6, alignItems: "center", flexWrap: "nowrap", fontSize: 12 }}>
        Számla
        <select value={nyugta.szamlaId} onChange={(e) => void modosit({ szamlaId: e.target.value })} style={{ minWidth: 0, flex: 1, fontSize: 16 }}>
          {allapot!.szamlak.map((s) => (
            <option key={s.id} value={s.id}>
              {s.tipus === "KASSZA" ? "Kassza (készpénz)" : `${s.kod} – ${s.nev}`}
            </option>
          ))}
        </select>
      </label>
      {bank && nyugta.konyvelendo && <div style={{ color: "var(--color-text-muted)", fontSize: 12 }}>Banki befizetés: nincs nyugtaszám.</div>}
      <label className="row" style={{ gap: 6, alignItems: "center", flexWrap: "nowrap", fontSize: 12, cursor: "pointer" }}>
        <input type="checkbox" checked={!nyugta.konyvelendo} onChange={(e) => void modosit({ konyvelendo: !e.target.checked })} />
        Ne kerüljön a könyvelésbe (pl. régi befizetés)
      </label>
      {hibaSor}
    </div>
  );
}
