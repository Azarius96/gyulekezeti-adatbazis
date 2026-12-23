import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ResponsiveContainer, PieChart, Pie, Cell } from "recharts";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import type { DashboardStats } from "../lib/types";
import { isAdmin, isStatsOnly } from "../lib/types";
import { useSelectedGyulekezet, useSelectedMegye } from "../context/GyulekezetContext";
import { EventsBoard } from "../components/EventsBoard";
import {
  IconUsers,
  IconCross,
  IconMapPin,
  IconOrgChart,
  IconHome,
  IconGift,
  IconClock,
} from "../components/icons";
import type { ComponentType, SVGProps } from "react";

const CHART_COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];

/** A "nincs születési dátum" szelet semleges (szürke) színt kap, a többi a diagram sorrendi színeit. */
function sliceColor(label: string, i: number): string {
  return label === "Nincs születési dátum" ? "var(--color-text-muted)" : CHART_COLORS[i % CHART_COLORS.length];
}

function greeting(): string {
  const h = new Date().getHours();
  if (h < 10) return "Jó reggelt";
  if (h < 18) return "Jó napot";
  return "Jó estét";
}

function firstName(nev: string | undefined): string {
  if (!nev) return "";
  const parts = nev.trim().split(/\s+/);
  return parts[parts.length - 1];
}

function StatCard({
  label,
  value,
  to,
  icon: Icon,
  tone = "primary",
}: {
  label: string;
  value: number | string;
  /** Nincs megadva a csak statisztikát látó (püspöki) fióknál: ilyenkor a kártya nem kattintható. */
  to?: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  tone?: "primary" | "muted" | "accent" | "blue";
}) {
  const toneClass = {
    primary: "icon-tile--green",
    muted: "icon-tile--muted",
    accent: "icon-tile--orange",
    blue: "icon-tile--teal",
  }[tone];

  const tartalom = (
    <>
      <span className={`icon-tile ${toneClass}`}>
        <Icon style={{ width: 20, height: 20 }} />
      </span>
      <span className="kv-stat-szoveg">
        <span className="kv-stat-ertek">{value}</span>
        <span className="kv-stat-cim">{label}</span>
      </span>
    </>
  );
  return to ? (
    <Link to={to} className="kv-stat kv-stat--gomb">{tartalom}</Link>
  ) : (
    <div className="kv-stat">{tartalom}</div>
  );
}

function initials(nev: string): string {
  const parts = nev.trim().split(/\s+/);
  return parts
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();
}

function timeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "most";
  if (mins < 60) return `${mins} perce`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} órája`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "tegnap";
  if (days < 7) return `${days} napja`;
  return new Date(iso).toLocaleDateString("hu-HU");
}

interface QuickAction {
  label: string;
  to: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  /** Ha meg van adva, a gomb nem új oldalra visz, hanem az áttekintő ilyen azonosítójú részéhez görget. */
  horgony?: string;
  // Ha igaz, csak adminnak/esperesnek/püspöknek jelenik meg - ugyanaz a szabály, mint a bal
  // oldali navigációban (a lelkész számára a szervezeti felépítés nem releváns). Az ilyen elemek
  // mindig a lista végére kerülnek, hogy a mindenki számára elérhető műveletek elöl legyenek.
  restricted?: boolean;
}

const quickActions: QuickAction[] = [
  { label: "Adományok és ajándékok", to: "/penzugyek?ful=adomanyok&nezet=ajandek", icon: IconGift },
  { label: "Háztartások kezelése", to: "/haztartasok", icon: IconHome },
  { label: "Naptár", to: "#naptar", icon: IconClock, horgony: "naptar" },
  { label: "Temető kezelése", to: "/temeto", icon: IconCross },
  { label: "Szervezeti felépítés", to: "/szervezet", icon: IconOrgChart, restricted: true },
];

export function Dashboard() {
  const { user } = useAuth();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [gyulekezetId] = useSelectedGyulekezet();
  const [megyeId] = useSelectedMegye();

  useEffect(() => {
    api
      .get<DashboardStats>(
        `/api/dashboard/stats${gyulekezetId ? `?gyulekezetId=${gyulekezetId}` : megyeId ? `?egyhazmegyeId=${megyeId}` : ""}`
      )
      .then(setStats)
      .catch(() => setError("Nem sikerült betölteni az adatokat"));
  }, [gyulekezetId, megyeId]);

  const gy = gyulekezetId ? `&gyulekezetId=${gyulekezetId}` : "";
  const currentYear = new Date().getFullYear();

  const canSeeSzervezet =
    isAdmin(user) || (user?.roles.some((r) => r.szerepKor === "ESPERES" || r.szerepKor === "PUSPOK") ?? false);
  const visibleQuickActions = quickActions.filter((a) => !a.restricted || canSeeSzervezet);
  // Püspöki (csak statisztika) fiók: nincs gyors művelet, nincs hivatkozás személyes adatokra, nincs aktivitás/esemény.
  const statsOnly = isStatsOnly(user);
  const linkTo = (to: string) => (statsOnly ? undefined : to);

  const reszletek = stats
    ? [
        { label: "Férfiak", value: stats.ferfiak, to: `/haztartasok?elhunyt=false&nem=FERFI${gy}` },
        { label: "Nők", value: stats.nok, to: `/haztartasok?elhunyt=false&nem=NO${gy}` },
        { label: "18 év alattiak", value: stats.fiatalkoruak, to: `/haztartasok?elhunyt=false&korIg=17${gy}` },
        { label: "Konfirmáló korúak (12-14 év)", value: stats.konfirmaloKoruak, to: `/haztartasok?elhunyt=false&korTol=12&korIg=14${gy}` },
        { label: "Presbiterek", value: stats.presbiterek, to: `/haztartasok?tisztseg=PRESBITER,POTPRESBITER${gy}` },
        { label: "Gondnokok", value: stats.gondnokok, to: `/haztartasok?tisztseg=GONDNOK,FOGONDNOK${gy}` },
        { label: "Nőszövetségi tagok", value: stats.noszovetseg, to: `/haztartasok?tisztseg=NOSZOVETSEGI_TAG,NOSZOVETSEGI_ELNOK${gy}` },
      ]
    : [];

  return (
    <div className="stack">
      <div>
        <h1 style={{ margin: 0 }}>
          {greeting()}, {firstName(user?.nev)}!
        </h1>
        <p className="oldal-alcim">Áttekintés a gyülekezet aktuális helyzetéről.</p>
      </div>

      {error && <p style={{ color: "var(--color-danger)" }}>{error}</p>}

      {!statsOnly && (
        <nav className="gyors-muveletek" aria-label="Gyors műveletek">
          {visibleQuickActions.map((a) => {
            const Icon = a.icon;
            return (
              <Link
                key={a.to}
                to={a.to}
                onClick={(e) => {
                  if (!a.horgony) return;
                  e.preventDefault();
                  document.getElementById(a.horgony)?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
              >
                <Icon />
                {a.label}
              </Link>
            );
          })}
        </nav>
      )}

      {stats && (
        <>
          <div className="kv-stat-racs">
            <StatCard label="Összlétszám (élő tagok)" value={stats.osszlétszám} to={linkTo(`/haztartasok?elhunyt=false${gy}`)} icon={IconUsers} tone="blue" />
            <StatCard label={`Elhunytak (${currentYear})`} value={stats.elhunytakIdenre} to={linkTo("/temeto")} icon={IconCross} tone="muted" />
            <StatCard
              label={`Elköltözött, átiratkozott (${currentYear})`}
              value={stats.elkoltoztekIdenre}
              to={linkTo("/anyakonyvek?ful=koltozesek")}
              icon={IconMapPin}
              tone="accent"
            />
          </div>

          <div className="szam-racs">
            {reszletek.map((row) =>
              statsOnly ? (
                <div key={row.label}>
                  <span>{row.label}</span>
                  <strong>{row.value}</strong>
                </div>
              ) : (
                <Link key={row.label} to={row.to}>
                  <span>{row.label}</span>
                  <strong>{row.value}</strong>
                </Link>
              )
            )}
          </div>
        </>
      )}

      <div className="attekintes-also">
        {!statsOnly && (
          <div id="naptar" style={{ scrollMarginTop: 80, minWidth: 0 }}>
            <EventsBoard gyulekezetId={gyulekezetId} />
          </div>
        )}
        {stats && (
          <div className="card stack">
            <h2 className="szakasz-h">Kor szerinti megoszlás</h2>
            <p style={{ margin: 0, color: "var(--color-text-muted)", fontSize: 14 }}>Az előző év december 31-i életkor szerint (ugyanígy számol az egyházfenntartói díjszabás is: a kedvezmény attól az évtől jár, amelyet megelőző december 31-ig a kedvezményes kort már betöltötte).</p>
            <div className="kor-diagram">
              <div style={{ width: 164, height: 164, flexShrink: 0, position: "relative" }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={stats.korEloszlas} dataKey="count" nameKey="label" innerRadius={52} outerRadius={78} paddingAngle={2} stroke="none" isAnimationActive={false}>
                      {stats.korEloszlas.map((_, i) => (
                        <Cell key={i} fill={sliceColor(stats.korEloszlas[i].label, i)} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
                  <div style={{ fontFamily: "var(--font-display)", fontWeight: 800, fontSize: 24 }}>{stats.osszlétszám}</div>
                  <div style={{ color: "var(--color-text-muted)", fontSize: 13 }}>összesen</div>
                </div>
              </div>
              <div className="stack" style={{ gap: 8, flex: "1 1 180px", fontSize: "var(--font-size-sm)", fontVariantNumeric: "tabular-nums" }}>
                {stats.korEloszlas.map((b, i) => (
                  <div key={b.label} className="row" style={{ justifyContent: "space-between", alignItems: "center", flexWrap: "nowrap" }}>
                    <span className="row" style={{ alignItems: "center", gap: 8, flexWrap: "nowrap" }}>
                      <span style={{ width: 10, height: 10, borderRadius: "50%", background: sliceColor(b.label, i), flexShrink: 0 }} />
                      {b.label}
                    </span>
                    <strong style={{ whiteSpace: "nowrap" }}>
                      {b.count}{" "}
                      <span style={{ color: "var(--color-text-muted)", fontWeight: 400 }}>
                        ({stats.osszlétszám > 0 ? Math.round((b.count / stats.osszlétszám) * 100) : 0}%)
                      </span>
                    </strong>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {stats && !statsOnly && (
        <div className="card stack" style={{ gap: 2 }}>
          <h2 className="szakasz-h">Legutóbbi aktivitás</h2>
          {stats.legutobbiAktivitas.length === 0 && (
            <p style={{ color: "var(--color-text-muted)", margin: 0 }}>Még nincs rögzített tevékenység.</p>
          )}
          {stats.legutobbiAktivitas.map((a) => (
            <Link
              key={a.id}
              to={`/szemelyek/${a.personId}`}
              className="row"
              style={{ alignItems: "center", justifyContent: "space-between", flexWrap: "nowrap", gap: 10, padding: "5px 8px", borderRadius: "var(--radius-sm)", textDecoration: "none", color: "inherit" }}
            >
              <span className="row" style={{ alignItems: "center", gap: 10, flexWrap: "nowrap", minWidth: 0 }}>
                <span
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: "50%",
                    background: "var(--color-primary-light)",
                    color: "var(--color-primary-dark)",
                    display: "grid",
                    placeItems: "center",
                    fontWeight: 700,
                    fontSize: 13,
                    flexShrink: 0,
                  }}
                >
                  {initials(a.nev)}
                </span>
                <span style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.nev}</div>
                  <div style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>{a.leiras}</div>
                </span>
              </span>
              <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)", whiteSpace: "nowrap" }}>{timeAgo(a.idopont)}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
