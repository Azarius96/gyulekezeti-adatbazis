import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useSelectedGyulekezet } from "../context/GyulekezetContext";
import { canEditGyulekezet } from "../lib/types";
import { useAuth } from "../context/AuthContext";
import { IconHistory, IconChevronDown, IconChevronRight } from "../components/icons";
import { TeendoKovetkezo } from "../components/TeendoKovetkezo";
import { teendoDatum as formatDate, type TeendoAllapot as Allapot, type TeendoGyulekezetGroup, type TeendoStatus } from "../lib/teendok";

const allapotLabel: Record<Allapot, string> = {
  lejart: "lejárt · nincs teljesítve",
  hamarosan: "hamarosan esedékes",
  folyamatos: "nincs határidő",
  tavoli: "még ráér",
  teljesitve: "teljesítve",
};

const allapotTone: Record<Allapot, { borderColor: string; color: string }> = {
  lejart: { borderColor: "var(--color-danger)", color: "var(--color-danger)" },
  hamarosan: { borderColor: "var(--color-accent)", color: "var(--color-accent)" },
  folyamatos: { borderColor: "var(--color-border)", color: "var(--color-text-muted)" },
  tavoli: { borderColor: "var(--color-border)", color: "var(--color-text-muted)" },
  teljesitve: { borderColor: "var(--color-primary)", color: "var(--color-primary-dark)" },
};

/** A nyilvántartás első éve; a jövő évi lista előre megtekinthető. */
const ELSO_EV = 2026;

/** Az év teendői hónapok szerint (a szerver határidő szerint rendezve küldi). */
function honapokSzerint(teendok: TeendoStatus[]): [string, TeendoStatus[]][] {
  const csoportok = new Map<string, TeendoStatus[]>();
  for (const t of teendok) {
    const nev = t.hataridoDatum
      ? new Date(t.hataridoDatum).toLocaleDateString("hu-HU", { month: "long" })
      : "Az év folyamán (nincs rögzített határidő)";
    csoportok.set(nev, [...(csoportok.get(nev) ?? []), t]);
  }
  return [...csoportok];
}

export function Teendok() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [gyulekezetId] = useSelectedGyulekezet();
  const [groups, setGroups] = useState<TeendoGyulekezetGroup[]>([]);
  const [error, setError] = useState<string | null>(null);
  const idei = new Date().getFullYear();
  const [ev, setEv] = useState(idei);
  const evek = Array.from({ length: idei + 2 - ELSO_EV }, (_, i) => ELSO_EV + i);

  function load() {
    const params = new URLSearchParams({ ev: String(ev) });
    if (gyulekezetId) params.set("gyulekezetId", gyulekezetId);
    api
      .get<TeendoGyulekezetGroup[]>(`/api/teendok?${params.toString()}`)
      .then(setGroups)
      .catch(() => setError("Nem sikerült betölteni a teendőket"));
  }

  useEffect(load, [gyulekezetId, ev]);

  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <h1 style={{ fontSize: "var(--font-size-xl)", margin: 0 }}>Törvényben előírt teendők</h1>
          <p style={{ color: "var(--color-text-muted)", margin: "6px 0 0" }}>
            A Romániai Református Egyház törvénytára alapján esedékes egyházközségi kötelezettségek. Az ismétlődő teendők minden évben újra megjelennek.
          </p>
        </div>
        <div className="row" style={{ gap: 6 }}>
          {evek.map((e) => (
            <button key={e} className={`btn btn-sm ${e === ev ? "" : "btn-secondary"}`} aria-pressed={e === ev} onClick={() => setEv(e)}>
              {e}
            </button>
          ))}
        </div>
      </div>

      {error && <p style={{ color: "var(--color-danger)" }}>{error}</p>}

      {groups.map((g) => (
        <div key={g.gyulekezetId} className="stack">
          {groups.length > 1 && <h2 style={{ fontSize: "var(--font-size-lg)", margin: "8px 0 0" }}>{g.gyulekezetNev}</h2>}
          {honapokSzerint(g.teendok).map(([honap, lista]) => (
            <section key={honap} className="stack" style={{ gap: 10 }}>
              <h3 style={{ fontSize: "var(--font-size-base)", margin: "8px 0 0", color: "var(--color-text-muted)" }}>
                {honap.charAt(0).toUpperCase() + honap.slice(1)}
              </h3>
              {lista.map((t) => (
                <TeendoCard
                  key={`${g.gyulekezetId}-${t.id}-${t.ev}`}
                  teendo={t}
                  gyulekezetId={g.gyulekezetId}
                  canEdit={canEditGyulekezet(user, g.gyulekezetId)}
                  onChanged={load}
                  onNavigate={navigate}
                />
              ))}
            </section>
          ))}
        </div>
      ))}
    </div>
  );
}

function TeendoCard({
  teendo,
  gyulekezetId,
  canEdit,
  onChanged,
  onNavigate,
}: {
  teendo: TeendoStatus;
  gyulekezetId: string;
  canEdit: boolean;
  onChanged: () => void;
  onNavigate: (to: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [saving, setSaving] = useState(false);

  async function toggleDone() {
    setSaving(true);
    try {
      if (teendo.allapot === "teljesitve") {
        await api.delete(`/api/teendok/${teendo.id}/teljesit?gyulekezetId=${gyulekezetId}&ev=${teendo.ev}`);
      } else {
        await api.post(`/api/teendok/${teendo.id}/teljesit`, { gyulekezetId, ev: teendo.ev });
      }
      onChanged();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="card stack" style={{ gap: 10 }}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <button
          onClick={() => setExpanded((v) => !v)}
          className="row list-row"
          style={{
            alignItems: "center",
            gap: 14,
            flex: "1 1 240px",
            minWidth: 0,
            flexWrap: "nowrap",
            padding: "4px 8px",
            background: "none",
            border: "none",
            borderRadius: "var(--radius-sm)",
            cursor: "pointer",
            font: "inherit",
            color: "inherit",
            textAlign: "left",
          }}
        >
          <span className="icon-tile icon-tile--indigo">
            <IconHistory style={{ width: 22, height: 22 }} />
          </span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <strong>{teendo.cim}</strong>
            <div style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>
              {teendo.hataridoDatum ? `Határidő: ${formatDate(teendo.hataridoDatum)} · ` : ""}
              {teendo.gyakorisag}
            </div>
            <TeendoKovetkezo teendo={teendo} />
          </span>
          {expanded ? <IconChevronDown style={{ width: 18, height: 18, flexShrink: 0 }} /> : <IconChevronRight style={{ width: 18, height: 18, flexShrink: 0 }} />}
        </button>
        <span className="badge-sm" style={allapotTone[teendo.allapot]}>
          {allapotLabel[teendo.allapot]}
        </span>
      </div>

      {expanded && (
        <div className="stack" style={{ gap: 10, paddingLeft: 4, borderTop: "1px solid var(--color-border)", paddingTop: 10 }}>
          <div>{teendo.rovidLeiras}</div>
          {teendo.teljesitveDatuma && (
            <div style={{ color: "var(--color-text-muted)" }}>Teljesítve: {formatDate(teendo.teljesitveDatuma)}</div>
          )}
          <div style={{ whiteSpace: "pre-line" }}>{teendo.reszletes}</div>
          <div style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)", fontStyle: "italic" }}>
            {teendo.kanonHivatkozas}
          </div>
          {canEdit && (
            <div className="row">
              {teendo.link && (
                <button className="btn btn-secondary" onClick={() => onNavigate(teendo.link!)}>
                  Ugrás az elvégzéshez
                </button>
              )}
              <button className="btn btn-secondary" disabled={saving} onClick={toggleDone}>
                {saving
                  ? "Mentés..."
                  : teendo.allapot === "teljesitve"
                    ? "Teljesítés visszavonása"
                    : "Megjelölöm teljesítettként"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
