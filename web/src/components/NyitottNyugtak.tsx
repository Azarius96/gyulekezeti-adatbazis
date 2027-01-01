import { useEffect, useState } from "react";
import { api, ApiError } from "../lib/api";
import { fmtLej, usePaymentSession } from "../context/PaymentSessionContext";
import { useGyulekezetContext } from "../context/GyulekezetContext";
import { maiNyugtaNap, nyitottBeallit, nyitottNyugta, useNyitottNyugtak, type NyitottNyugta } from "../lib/nyugtaValasztas";

interface NyugtaTartalom {
  szam: string | null;
  datum: string;
  tetelek: { id: string; tipus: "JARULEK" | "ADOMANY" | "AJANDEK" | "SIRHELY" | "NYITO"; nev: string; leiras: string | null; ev: number | null; osszeg: number }[];
}

function mi(t: NyugtaTartalom["tetelek"][number]): string {
  switch (t.tipus) {
    case "JARULEK":
      return t.ev ? `fenntartó ${t.ev}` : "fenntartó";
    case "ADOMANY":
      return "adomány";
    case "AJANDEK":
      return t.leiras || "ajándék";
    case "SIRHELY":
      return "sírhely";
    case "NYITO":
      return "korábbi tartozás";
  }
}

function NyugtaAblak({ gyulekezetId, nyitott, gyulekezetNev }: { gyulekezetId: string; nyitott: NyitottNyugta; gyulekezetNev: string | null }) {
  const { version, kuldesek } = usePaymentSession();
  const [adat, setAdat] = useState<(NyugtaTartalom & { id: string }) | null>(null);
  const [nyitva, setNyitva] = useState(false);
  const { id } = nyitott;

  useEffect(() => {
    if (!id) return;
    let aktiv = true;
    api
      .get<NyugtaTartalom>(`/api/nyugtak/${id}`)
      .then((r) => {
        const most = nyitottNyugta(gyulekezetId);
        if (!aktiv || most?.id !== id) return;
        setAdat({ ...r, id });
        // a számot máshol átírhatták; a nap a szerveré
        if (!r.szam) nyitottBeallit(gyulekezetId, null);
        else if (r.szam !== most.szam || r.datum !== most.nap) nyitottBeallit(gyulekezetId, { id, szam: r.szam, nap: r.datum });
      })
      .catch((e) => {
        if (aktiv && e instanceof ApiError && (e.status === 404 || e.status === 403)) nyitottBeallit(gyulekezetId, null);
      });
    return () => {
      aktiv = false;
    };
  }, [gyulekezetId, id, version]);

  const ment = kuldesek.some((k) => k.gyulekezetId === gyulekezetId && k.allapot === "kuld");
  const tetelek = adat && adat.id === id ? adat.tetelek : null;
  const osszesen = tetelek?.reduce((a, t) => a + t.osszeg, 0);
  const regi = nyitott.nap !== maiNyugtaNap();

  const vegosszeg = ment || osszesen === undefined ? "mentés…" : fmtLej(osszesen);

  if (nyitott.rejtve) {
    return (
      <button type="button" className="nyugta-lap nyugta-csik" title="A nyugta ablakának megnyitása" onClick={() => nyitottBeallit(gyulekezetId, { ...nyitott, rejtve: false })}>
        Nyugta {nyitott.szam} · <strong>{vegosszeg}</strong> ▴
      </button>
    );
  }

  return (
    <section className="nyugta-lap nyugta-ablak" aria-label={`Nyugta ${nyitott.szam}`}>
      {gyulekezetNev && <small className="nyugta-halvany">{gyulekezetNev}</small>}
      <div className="nyugta-lap-fej">
        <button type="button" className="nyugta-ablak-fej" aria-expanded={nyitva} title="A nyugtán lévő befizetések" onClick={() => setNyitva((v) => !v)}>
          <strong>Nyugta {nyitott.szam}</strong>
          <small className="nyugta-halvany">
            {tetelek ? `${tetelek.length} befizetés` : ""} {nyitva ? "▾" : "▴"}
          </small>
        </button>
        <strong className="nyugta-ablak-osszeg">{vegosszeg}</strong>
        <button type="button" className="nyugta-x nyugta-kicsinyit" aria-label="Elrejtés" title="Elrejtés (a nyugta nyitva marad)" onClick={() => nyitottBeallit(gyulekezetId, { ...nyitott, rejtve: true })}>
          −
        </button>
      </div>
      {nyitva && tetelek && (
        <div className="nyugta-sorok">
          {tetelek.map((t) => (
            <div key={t.id}>
              <span>
                {t.nev} <small>{mi(t)}</small>
              </span>
              <span>{fmtLej(t.osszeg)}</span>
            </div>
          ))}
        </div>
      )}
      {regi && <small className="nyugta-halvany">Korábbi napi nyugta: a következő befizetés már új nyugtára kerül.</small>}
      <button type="button" className="btn btn-sm" onClick={() => nyitottBeallit(gyulekezetId, null)}>
        Új nyugta
      </button>
    </section>
  );
}

/** Az alsó ablak(ok): a nyitott nyugta száma, végösszege és tételei - az „Új nyugta” gombig látszik. */
export function NyitottNyugtak() {
  const nyitottak = useNyitottNyugtak();
  const { gyulekezetek } = useGyulekezetContext();
  return (
    <>
      {Object.entries(nyitottak).map(([gyulekezetId, n]) => (
        <NyugtaAblak
          key={gyulekezetId}
          gyulekezetId={gyulekezetId}
          nyitott={n}
          gyulekezetNev={gyulekezetek.length > 1 ? (gyulekezetek.find((g) => g.id === gyulekezetId)?.nev ?? null) : null}
        />
      ))}
    </>
  );
}
