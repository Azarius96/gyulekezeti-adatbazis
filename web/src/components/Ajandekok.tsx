import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { canEditGyulekezet } from "../lib/types";

interface Alkalom {
  id: string;
  nev: string;
  datum: string;
  kijelolt: number;
}

interface Gyerek {
  id: string;
  nev: string;
  szuletesiDatum: string | null;
  kor: number | null;
  konfirmalt: boolean;
  konfirmaciosDatum: string | null;
  cim: string;
  kap: boolean;
}

const ma = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const huDatum = (iso: string) => new Date(iso).toLocaleDateString("hu-HU");

const HTML_ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const esc = (v: string) => v.replace(/[&<>"]/g, (c) => HTML_ESC[c]);

/** A kijelölt gyerekek nyomtatható listája (cím szerint rendezve, kézi pipa-rovattal az átadáshoz). */
function nyomtat(alkalom: Alkalom, gyerekek: Gyerek[]) {
  const rendezett = [...gyerekek].sort((a, b) => a.cim.localeCompare(b.cim, "hu", { numeric: true }) || a.nev.localeCompare(b.nev, "hu"));
  const html = `<!doctype html><html lang="hu"><head><meta charset="utf-8"><title>${esc(alkalom.nev)}</title><style>
    @page { size: A4; margin: 14mm; }
    body { font: 12px Arial, sans-serif; color: #111; }
    h1 { font-size: 18px; margin: 0 0 4px; } p { margin: 0 0 10px; color: #444; }
    table { border-collapse: collapse; width: 100%; } th, td { border: 1px solid #888; padding: 6px 8px; text-align: left; }
    th { background: #dfe6ee; } tr { page-break-inside: avoid; } .c { width: 60px; text-align: center; }
  </style></head><body>
    <h1>Ajándékok – ${esc(alkalom.nev)}</h1>
    <p>${huDatum(alkalom.datum)} · ${gyerekek.length} gyerek</p>
    <table><thead><tr><th>#</th><th>Név</th><th>Kor</th><th>Cím</th><th class="c">Átadva</th></tr></thead><tbody>${rendezett
      .map((g, i) => `<tr><td>${i + 1}</td><td>${esc(g.nev)}</td><td>${g.kor ?? ""}</td><td>${esc(g.cim)}</td><td class="c">☐</td></tr>`)
      .join("")}</tbody></table></body></html>`;
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  if (!doc || !frame.contentWindow) {
    frame.remove();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  const win = frame.contentWindow;
  win.onafterprint = () => frame.remove();
  setTimeout(() => {
    win.focus();
    win.print();
  }, 250);
}

/**
 * Ajándékok: egy alkalomhoz (pl. Karácsony 2026) megjelöljük, melyik gyerek kap ajándékot. A szűrő alapértelmezése a
 * 15 évnél fiatalabb, még nem konfirmált gyerekek; a dátum, a korhatár és a konfirmáltság állítható.
 */
export function Ajandekok({ gyulekezetId }: { gyulekezetId: string }) {
  const { user } = useAuth();
  const hely = useLocation();
  const vissza = hely.pathname + hely.search;
  const szerkeszthet = canEditGyulekezet(user, gyulekezetId);

  const [alkalmak, setAlkalmak] = useState<Alkalom[] | null>(null);
  const [alkalomId, setAlkalomId] = useState("");
  const [urlap, setUrlap] = useState<null | { id: string | null; nev: string; datum: string }>(null);
  const [hiba, setHiba] = useState<string | null>(null);

  // szűrő
  // A kor mindig az "év" előtti év december 31-én számít (sosem az alkalom napjához igazodik); alapértelmezés: az alkalom éve.
  const [ev, setEv] = useState(String(new Date().getFullYear()));
  const [maxEletkor, setMaxEletkor] = useState("15");
  const [nemKonf, setNemKonf] = useState(true);
  const [konf, setKonf] = useState(false);
  const [nezet, setNezet] = useState<"szuro" | "kijeloltek">("szuro");
  const [gyerekek, setGyerekek] = useState<Gyerek[] | null>(null);
  const [kijeloltek, setKijeloltek] = useState<Gyerek[] | null>(null);
  const [betolt, setBetolt] = useState(false);

  const alkalom = alkalmak?.find((a) => a.id === alkalomId) ?? null;

  const alkalmakBetoltese = useCallback(
    (kivalaszt?: string) => {
      if (!gyulekezetId) return;
      api
        .get<Alkalom[]>(`/api/gift-occasions?gyulekezetId=${gyulekezetId}`)
        .then((rows) => {
          setAlkalmak(rows);
          setAlkalomId((cur) => {
            const celpont = kivalaszt ?? cur;
            return rows.some((r) => r.id === celpont) ? celpont : rows[0]?.id ?? "";
          });
        })
        .catch(() => setHiba("Nem sikerült betölteni az alkalmakat"));
    },
    [gyulekezetId]
  );
  useEffect(() => alkalmakBetoltese(), [alkalmakBetoltese]);

  // Alkalom váltáskor a mérvadó év az alkalom éve lesz.
  useEffect(() => {
    if (alkalom) setEv(alkalom.datum.slice(0, 4));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alkalomId]);

  const szuroLekeres = useMemo(() => {
    const p = new URLSearchParams({ gyulekezetId, ev, datum: alkalom?.datum ?? ma(), maxEletkor: maxEletkor || "15", nemKonfirmalt: String(nemKonf), konfirmalt: String(konf) });
    if (alkalomId) p.set("occasionId", alkalomId);
    return p.toString();
  }, [gyulekezetId, ev, alkalom?.datum, maxEletkor, nemKonf, konf, alkalomId]);

  useEffect(() => {
    if (!gyulekezetId || !alkalomId || !/^\d{4}$/.test(ev)) return;
    setBetolt(true);
    const h = setTimeout(() => {
      api
        .get<{ gyerekek: Gyerek[] }>(`/api/gift-children?${szuroLekeres}`)
        .then((r) => {
          setGyerekek(r.gyerekek);
          setHiba(null);
        })
        .catch(() => setHiba("Nem sikerült betölteni a gyerekeket"))
        .finally(() => setBetolt(false));
    }, 200);
    return () => clearTimeout(h);
  }, [szuroLekeres, gyulekezetId, alkalomId, ev]);

  const kijeloltBetoltese = useCallback(() => {
    if (!alkalomId) return;
    api
      .get<{ gyerekek: Gyerek[] }>(`/api/gift-occasions/${alkalomId}/recipients`)
      .then((r) => setKijeloltek(r.gyerekek))
      .catch(() => setHiba("Nem sikerült betölteni a kijelölteket"));
  }, [alkalomId]);
  useEffect(() => {
    if (nezet === "kijeloltek") kijeloltBetoltese();
  }, [nezet, kijeloltBetoltese, alkalom?.kijelolt]);

  async function kijeloles(ids: string[], kap: boolean) {
    if (!alkalomId || ids.length === 0) return;
    const set = new Set(ids);
    const regi = gyerekek;
    setGyerekek((cur) => cur?.map((g) => (set.has(g.id) ? { ...g, kap } : g)) ?? cur);
    try {
      const r = await api.put<{ kijelolt: number }>(`/api/gift-occasions/${alkalomId}/recipients`, { personIds: ids, kap });
      setAlkalmak((cur) => cur?.map((a) => (a.id === alkalomId ? { ...a, kijelolt: r.kijelolt } : a)) ?? cur);
      setHiba(null);
    } catch {
      setGyerekek(regi);
      setHiba("A jelölés mentése nem sikerült");
    }
  }

  async function urlapMentes() {
    if (!urlap || !urlap.nev.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(urlap.datum)) return;
    try {
      if (urlap.id) {
        await api.put(`/api/gift-occasions/${urlap.id}`, { nev: urlap.nev.trim(), datum: urlap.datum });
        alkalmakBetoltese(urlap.id);
      } else {
        const uj = await api.post<Alkalom>("/api/gift-occasions", { gyulekezetId, nev: urlap.nev.trim(), datum: urlap.datum });
        alkalmakBetoltese(uj.id);
      }
      setUrlap(null);
    } catch {
      setHiba("Az alkalom mentése nem sikerült");
    }
  }

  async function alkalomTorles() {
    if (!alkalom) return;
    if (!window.confirm(`Biztosan törli a(z) „${alkalom.nev}” alkalmat és a ${alkalom.kijelolt} kijelölést?`)) return;
    try {
      await api.delete(`/api/gift-occasions/${alkalom.id}`);
      setGyerekek(null);
      setKijeloltek(null);
      alkalmakBetoltese("");
    } catch {
      setHiba("A törlés nem sikerült");
    }
  }

  if (!gyulekezetId) return <p style={{ color: "var(--color-text-muted)" }}>Válasszon gyülekezetet.</p>;

  const lista = nezet === "szuro" ? gyerekek : kijeloltek;
  const latszoKijeloletlen = (gyerekek ?? []).filter((g) => !g.kap).map((g) => g.id);
  const latszoKijelolt = (gyerekek ?? []).filter((g) => g.kap).map((g) => g.id);

  return (
    <div className="stack">
      <div className="card stack">
        <div className="row" style={{ alignItems: "flex-end", flexWrap: "wrap" }}>
          <div className="field" style={{ minWidth: 220 }}>
            <label>Alkalom</label>
            <select value={alkalomId} onChange={(e) => setAlkalomId(e.target.value)} disabled={!alkalmak || alkalmak.length === 0}>
              {alkalmak?.length === 0 && <option value="">Még nincs alkalom</option>}
              {alkalmak?.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nev} · {huDatum(a.datum)} ({a.kijelolt} gyerek)
                </option>
              ))}
            </select>
          </div>
          {szerkeszthet && (
            <>
              <div className="field">
                <label style={{ visibility: "hidden" }}>_</label>
                <button className="btn" onClick={() => setUrlap({ id: null, nev: "", datum: ma() })}>
                  + Új alkalom
                </button>
              </div>
              {alkalom && (
                <>
                  <div className="field">
                    <label style={{ visibility: "hidden" }}>_</label>
                    <button className="btn btn-secondary" onClick={() => setUrlap({ id: alkalom.id, nev: alkalom.nev, datum: alkalom.datum })}>
                      Átnevezés / dátum
                    </button>
                  </div>
                  <div className="field">
                    <label style={{ visibility: "hidden" }}>_</label>
                    <button className="btn btn-secondary" onClick={alkalomTorles}>
                      Törlés
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </div>

        {urlap && (
          <div className="row" style={{ alignItems: "flex-end", flexWrap: "wrap" }}>
            <div className="field" style={{ minWidth: 220 }}>
              <label>Alkalom neve</label>
              <input value={urlap.nev} placeholder="pl. Karácsony 2026" onChange={(e) => setUrlap({ ...urlap, nev: e.target.value })} autoFocus />
            </div>
            <div className="field">
              <label>Dátum</label>
              <input type="date" value={urlap.datum} onChange={(e) => setUrlap({ ...urlap, datum: e.target.value })} />
            </div>
            <div className="field">
              <label style={{ visibility: "hidden" }}>_</label>
              <button className="btn" onClick={urlapMentes} disabled={!urlap.nev.trim()}>
                Mentés
              </button>
            </div>
            <div className="field">
              <label style={{ visibility: "hidden" }}>_</label>
              <button className="btn btn-secondary" onClick={() => setUrlap(null)}>
                Mégse
              </button>
            </div>
          </div>
        )}
      </div>

      {alkalmak && alkalmak.length === 0 && !urlap && (
        <p style={{ color: "var(--color-text-muted)", margin: 0 }}>
          Hozzon létre egy alkalmat (pl. „Karácsony 2026”), és jelölje meg, melyik gyerek kap ajándékot.
        </p>
      )}

      {alkalom && (
        <>
          <div className="card stack">
            <strong>Szűrő</strong>
            <div className="row" style={{ alignItems: "flex-end", flexWrap: "wrap" }}>
              <div className="field" style={{ width: 150 }}>
                <label>Mérvadó év</label>
                <input type="number" min={1900} max={3000} value={ev} onChange={(e) => setEv(e.target.value)} />
              </div>
              <div className="field" style={{ width: 150 }}>
                <label>Életkor: kevesebb mint (év)</label>
                <input type="number" min={1} max={120} value={maxEletkor} onChange={(e) => setMaxEletkor(e.target.value)} />
              </div>
              <label className="row" style={{ gap: 8, alignItems: "center", paddingBottom: 10 }}>
                <input type="checkbox" checked={nemKonf} onChange={(e) => setNemKonf(e.target.checked)} />
                Nem konfirmált
              </label>
              <label className="row" style={{ gap: 8, alignItems: "center", paddingBottom: 10 }}>
                <input type="checkbox" checked={konf} onChange={(e) => setKonf(e.target.checked)} />
                Konfirmált
              </label>
            </div>
            <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>
              Alapbeállítás: 15 évnél fiatalabb, még nem konfirmált gyerekek. Az életkor mindig a mérvadó évet megelőző év december 31-én számít ({Number(ev) - 1}. 12. 31.),
              nem az alkalom napján - ugyanígy, mint az egyházfenntartói kedvezményeknél. A konfirmáltság az alkalom napján ({huDatum(alkalom.datum)}) érvényes állapot; a pipák elhagyhatók: ha egyik sincs bejelölve
              (vagy mindkettő be van), a konfirmáció nem számít. A születési dátum nélküli személyek nem jelennek meg.
            </span>
          </div>

          <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
            <div className="row">
              <button className={nezet === "szuro" ? "btn" : "btn btn-secondary"} onClick={() => setNezet("szuro")}>
                Szűrő szerint{gyerekek ? ` (${gyerekek.length})` : ""}
              </button>
              <button className={nezet === "kijeloltek" ? "btn" : "btn btn-secondary"} onClick={() => setNezet("kijeloltek")}>
                Kijelöltek ({alkalom.kijelolt})
              </button>
            </div>
            <div className="row">
              {szerkeszthet && nezet === "szuro" && (
                <>
                  <button className="btn btn-secondary" disabled={latszoKijeloletlen.length === 0} onClick={() => kijeloles(latszoKijeloletlen, true)}>
                    Mindenki kijelölése ({latszoKijeloletlen.length})
                  </button>
                  <button className="btn btn-secondary" disabled={latszoKijelolt.length === 0} onClick={() => kijeloles(latszoKijelolt, false)}>
                    Kijelölések törlése
                  </button>
                </>
              )}
              <button
                className="btn btn-secondary"
                disabled={alkalom.kijelolt === 0}
                onClick={async () => {
                  try {
                    const r = await api.get<{ gyerekek: Gyerek[] }>(`/api/gift-occasions/${alkalom.id}/recipients`);
                    nyomtat(alkalom, r.gyerekek);
                  } catch {
                    setHiba("A nyomtatási lista betöltése nem sikerült");
                  }
                }}
              >
                Kijelöltek nyomtatása
              </button>
            </div>
          </div>

          {hiba && <p style={{ color: "var(--color-danger)", margin: 0 }}>{hiba}</p>}
          {nezet === "szuro" && betolt && !gyerekek && <p>Betöltés...</p>}

          {lista && lista.length === 0 && (
            <p style={{ color: "var(--color-text-muted)", margin: 0 }}>
              {nezet === "szuro" ? "A szűrőnek egyetlen gyerek sem felel meg." : "Még senki sincs kijelölve erre az alkalomra."}
            </p>
          )}

          {lista?.map((g) => (
            <label key={g.id} className="card row" style={{ alignItems: "center", gap: 14, cursor: szerkeszthet && nezet === "szuro" ? "pointer" : "default" }}>
              <input
                type="checkbox"
                style={{ width: 22, height: 22, flexShrink: 0 }}
                checked={g.kap}
                disabled={!szerkeszthet}
                onChange={(e) => {
                  const kap = e.target.checked;
                  if (nezet === "kijeloltek") {
                    setKijeloltek((cur) => cur?.filter((x) => x.id !== g.id) ?? cur);
                    setGyerekek((cur) => cur?.map((x) => (x.id === g.id ? { ...x, kap } : x)) ?? cur);
                  }
                  void kijeloles([g.id], kap);
                }}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <Link to={`/szemelyek/${g.id}`} state={{ vissza }} style={{ fontWeight: 700 }} onClick={(e) => e.stopPropagation()}>
                  {g.nev}
                </Link>
                <div style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>
                  {g.kor !== null ? `${g.kor} éves` : ""}
                  {g.cim ? ` · ${g.cim}` : ""}
                </div>
              </div>
              <span style={{ fontSize: "var(--font-size-sm)", fontWeight: 600, color: g.konfirmalt ? "var(--color-primary)" : "var(--color-text-muted)" }}>
                {g.konfirmalt ? `Konfirmált${g.konfirmaciosDatum ? ` (${new Date(g.konfirmaciosDatum).getFullYear()})` : ""}` : "Nem konfirmált"}
              </span>
            </label>
          ))}
        </>
      )}
    </div>
  );
}
