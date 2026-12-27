import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { fmtLej, usePaymentSession, type NyugtaInfo, type NyugtaKeres } from "../context/PaymentSessionContext";

interface Ellenorzendo {
  id: string;
  tipus: "JARULEK" | "ADOMANY" | "AJANDEK" | "SIRHELY" | "NYITO";
  hivatkozasId: string;
  nev: string;
  ev: number | null;
  osszeg: number;
  dontendo: boolean;
  ok: string;
  szemelynelKetszer: boolean;
}

const MI: Record<Ellenorzendo["tipus"], string> = { JARULEK: "egyházfenntartó", ADOMANY: "adomány", AJANDEK: "ajándék", SIRHELY: "sírhelymegváltás", NYITO: "korábbi tartozás" };

/** A kétszer beírt befizetés törlése (a személynél), fajtánként. */
const torlesUt = (t: Ellenorzendo) =>
  t.tipus === "JARULEK" ? `/api/dues-payments/${t.hivatkozasId}` : t.tipus === "ADOMANY" ? `/api/donations/${t.hivatkozasId}` : t.tipus === "NYITO" ? `/api/nyito-befizetesek/${t.id}` : null;

/**
 * Befizetések, amelyeket a program nem írt be (még egyszer) a könyvelésbe: a személynél rögzítve vannak, semmi sem vész el.
 * A biztosan meglévők csak tájékoztatnak; a kétesekről egy kattintással lehet dönteni. `nyugta`: a mentéskor megadott nyugtaszám, hogy a döntés után is az legyen.
 */
export function EllenorzendoLista({
  gyulekezetId,
  csakIdk,
  nyugta,
  onDontes,
}: {
  gyulekezetId: string;
  csakIdk?: string[];
  nyugta?: NyugtaKeres;
  onDontes?: (hivatkozasId: string, nyugta: NyugtaInfo | null) => void;
}) {
  const { version, frissit, removeBefizetes } = usePaymentSession();
  const [tetelek, setTetelek] = useState<Ellenorzendo[]>([]);
  const [hiba, setHiba] = useState<string | null>(null);
  const [folyamatban, setFolyamatban] = useState<string | null>(null);
  const [mind, setMind] = useState(false);

  useEffect(() => {
    let aktiv = true;
    api
      .get<{ tetelek: Ellenorzendo[] }>(`/api/nyugtak/ellenorzendo?gyulekezetId=${gyulekezetId}`)
      .then((r) => aktiv && setTetelek(r.tetelek))
      .catch(() => {});
    return () => {
      aktiv = false;
    };
  }, [gyulekezetId, version]);

  async function tesz(t: Ellenorzendo, muvelet: () => Promise<unknown>) {
    setFolyamatban(t.id);
    setHiba(null);
    try {
      await muvelet();
      frissit();
    } catch (e) {
      setHiba(e instanceof Error ? e.message : "A mentés nem sikerült");
    } finally {
      setFolyamatban(null);
    }
  }

  const lathato = tetelek.filter((t) => !csakIdk || csakIdk.includes(t.hivatkozasId) || csakIdk.includes(t.id));
  if (lathato.length === 0) return null;
  const dontendo = lathato.filter((t) => t.dontendo);
  // a tennivalók mindig látszanak; a csak tájékoztató sorok kérésre
  const sorok = mind || csakIdk ? lathato : dontendo;
  const tajekoztato = lathato.length - dontendo.length;

  return (
    <div className="ellenorzendo" role="region" aria-label="Kettős könyvelés elleni ellenőrzés">
      {!csakIdk && (
        <div className="ellenorzendo-fej">
          <strong>{dontendo.length ? `${dontendo.length} befizetés vár döntésre` : "Kettőzés ellen ellenőrizve"}</strong>
          {tajekoztato > 0 && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setMind((v) => !v)}>
              {mind ? "Elrejtés" : `${tajekoztato} már a könyvben volt`}
            </button>
          )}
        </div>
      )}
      {sorok.map((t) => {
        const torles = t.szemelynelKetszer ? torlesUt(t) : null;
        return (
          <div key={t.id} className="ellenorzendo-sor">
            <div style={{ minWidth: 0 }}>
              <strong>{t.nev}</strong> · {fmtLej(t.osszeg)} · {MI[t.tipus]}
              {t.tipus === "JARULEK" && t.ev ? ` ${t.ev}` : ""}
              <div className="ellenorzendo-ok">
                {t.ok}. {t.dontendo ? "Még nem került a könyvelésbe." : "Nem írtam be újra."}
              </div>
            </div>
            <div className="ellenorzendo-gombok">
              <button type="button" className="btn btn-sm" disabled={folyamatban === t.id} onClick={() => void tesz(t, async () => onDontes?.(t.hivatkozasId, (await api.post<{ nyugta: NyugtaInfo | null }>(`/api/nyugtak/ellenorzendo/${t.id}/konyvel`, nyugta ?? {})).nyugta))}>
                Új pénz, könyveld
              </button>
              {t.dontendo &&
                (torles ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={folyamatban === t.id}
                    onClick={() =>
                      void tesz(t, async () => {
                        await api.delete(torles);
                        onDontes?.(t.hivatkozasId, null);
                        removeBefizetes(t.tipus === "NYITO" ? t.id : t.hivatkozasId);
                      })
                    }
                  >
                    Kétszer írtam be, töröld
                  </button>
                ) : (
                  <button type="button" className="btn btn-secondary btn-sm" disabled={folyamatban === t.id} onClick={() => void tesz(t, async () => { await api.post(`/api/nyugtak/ellenorzendo/${t.id}/ugyanaz`, {}); onDontes?.(t.hivatkozasId, null); })}>
                    Ugyanaz, nem kell
                  </button>
                ))}
            </div>
          </div>
        );
      })}
      {hiba && <div style={{ color: "var(--color-danger)" }}>{hiba}</div>}
    </div>
  );
}
