import { Fragment, Suspense, useState, useRef } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { PaymentSessionWidget } from "./PaymentSessionWidget";
import { PageLoader } from "./Loading";
import { isAdmin, isStatsOnly, isLelkesz, canManageTovabbkepzes, ownGyulekezetIds } from "../lib/types";
import { TopBar } from "./TopBar";
import { ErrorBoundary } from "./ErrorBoundary";
import { RendszerInfo } from "./RendszerInfo";
import { GyulekezetSelect } from "./GyulekezetSelect";
import { useGyulekezetContext } from "../context/GyulekezetContext";
import {
  IconHome,
  IconWallet,
  IconCross,
  IconChurch,
  IconOrgChart,
  IconUsers,
  IconUpload,
  IconLogout,
  IconChevronDown,
  IconBook,
  IconHistory,
  IconDownload,
  IconClock,
  IconTrash,
  IconLedger,
  IconInbox,
  IconBox,
  IconLeltar,
  IconNotebook,
} from "./icons";

const attekintesNavItem = { to: "/", label: "Áttekintés", end: true, icon: IconChurch, tone: "blue" };

const navItems = [
  { to: "/haztartasok", label: "Háztartások", icon: IconHome, tone: "orange" },
  { to: "/anyakonyvek", label: "Anyakönyvek", icon: IconBook, tone: "purple" },
  { to: "/temeto", label: "Temető", icon: IconCross, tone: "graphite" },
  { to: "/penzugyek", label: "Pénzügyek", icon: IconWallet, tone: "green" },
  { to: "/konyveles", label: "Könyvelés", icon: IconLedger, tone: "teal" },
  { to: "/iktato", label: "Iktató", icon: IconInbox, tone: "indigo" },
  { to: "/munkanaplo", label: "Munkanapló", icon: IconNotebook, tone: "blue" },
  { to: "/raktar", label: "Raktár", icon: IconBox, tone: "pink" },
  { to: "/leltar", label: "Leltár", icon: IconLeltar, tone: "orange" },
  { to: "/dokumentumok", label: "Letölthető dokumentumok", end: false, icon: IconDownload, tone: "muted" },
  { to: "/valtozas-tortenet", label: "Változás-történet", end: false, icon: IconClock, tone: "indigo" },
  { to: "/papirkosar", label: "Papírkosár", end: false, icon: IconTrash, tone: "muted" },
];

/** A menü csoportjai (a sorrend a fenti tömböké); ami egyikben sincs, a „Kezelés” alá kerül. */
const NAV_CSOPORTOK: { cim: string; utak: string[] }[] = [
  { cim: "", utak: ["/"] },
  { cim: "Nyilvántartás", utak: ["/haztartasok", "/anyakonyvek", "/temeto"] },
  { cim: "Pénz és iroda", utak: ["/penzugyek", "/konyveles", "/iktato", "/munkanaplo", "/raktar", "/leltar"] },
  { cim: "Egyéb", utak: ["/dokumentumok", "/valtozas-tortenet", "/papirkosar"] },
];

// Egy sima lelkésznek nem releváns (a saját gyülekezetén túlmutató szervezeti áttekintést ad) -
// csak esperesnek/püspöknek/adminnak jelenik meg, ld. Layout() `items` összeállítását.
const szervezetNavItem = { to: "/szervezet", label: "Szervezeti felépítés", end: false, icon: IconOrgChart, tone: "teal" };

const lelekszamNavItem = { to: "/lelekszam-jelentes", label: "Lélekszám jelentés", end: false, icon: IconBook, tone: "purple" };

const tovabbkepzesNavItem = { to: "/tovabbkepzesek", label: "Lelkészek továbbképzése", end: false, icon: IconBook, tone: "purple" };

const gyulekezetekNavItem = { to: "/gyulekezetek", label: "Gyülekezetek", end: false, icon: IconChurch, tone: "indigo" };

const adminNavItems = [
  gyulekezetekNavItem,
  { to: "/felhasznalok", label: "Felhasználók", end: false, icon: IconUsers, tone: "pink" },
  { to: "/import", label: "Excel import", end: false, icon: IconUpload, tone: "red" },
  { to: "/mentesek", label: "Biztonsági mentések", end: false, icon: IconHistory, tone: "indigo" },
];

function initials(nev: string | undefined): string {
  if (!nev) return "?";
  const parts = nev.trim().split(/\s+/);
  return parts
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();
}

export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const isEsperes = user?.roles.some((r) => r.szerepKor === "ESPERES") ?? false;
  const isEsperesOrPuspok = user?.roles.some((r) => r.szerepKor === "ESPERES" || r.szerepKor === "PUSPOK") ?? false;
  const admin = isAdmin(user);
  const statsOnly = isStatsOnly(user);
  const items = statsOnly
    ? [attekintesNavItem, gyulekezetekNavItem, lelekszamNavItem] // püspök: csak statisztikai oldalak
    : [
        attekintesNavItem,
        ...navItems,
        ...(admin || isEsperesOrPuspok ? [szervezetNavItem] : []),
        ...(admin ? adminNavItems : isEsperes || ownGyulekezetIds(user).length > 0 ? [gyulekezetekNavItem] : []),
        // A rendszergazda a Felhasználók oldal "Lelkészek továbbképzése" fülén éri el; a lelkészértekezleti elnök és a lelkészek külön menüpontból.
        ...(!admin && (canManageTovabbkepzes(user) || isLelkesz(user)) ? [tovabbkepzesNavItem] : []),
      ];
  const csoportositott = NAV_CSOPORTOK.map((cs) => ({
    cim: cs.cim,
    elemek: cs.utak.map((ut) => items.find((i) => i.to === ut)).filter((i): i is (typeof items)[number] => Boolean(i)),
  }));
  const besorolt = new Set(NAV_CSOPORTOK.flatMap((cs) => cs.utak));
  csoportositott.push({ cim: "Kezelés", elemek: items.filter((i) => !besorolt.has(i.to)) });
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const { selectedId, setSelectedId, gyulekezetek } = useGyulekezetContext();

  async function handleLogout() {
    await logout();
    navigate("/bejelentkezes");
  }

  return (
    <div className="app-keret" style={{ display: "flex", minHeight: "100vh" }}>
      {mobileNavOpen && (
        <div
          onClick={() => setMobileNavOpen(false)}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 39 }}
          className="sidebar-overlay"
        />
      )}
      <nav className={`app-sidebar${mobileNavOpen ? " app-sidebar--open" : ""}`} aria-label="Főmenü">
        {/* Az oldalsáv fejléce egyben a főoldal (Áttekintés) linkje. */}
        <Link to="/" title="Főoldal" onClick={() => setMobileNavOpen(false)} className="oldalsav-fej">
          <span className="icon-tile icon-tile--blue">
            <IconChurch style={{ width: 19, height: 19 }} />
          </span>
          <span className="oldalsav-nev">
            Gyülekezeti
            <br />
            adatbázis
          </span>
        </Link>

        {gyulekezetek.length > 1 && (
          <div className="oldalsav-gyulekezet">
            <GyulekezetSelect value={selectedId} onChange={setSelectedId} gyulekezetek={gyulekezetek} />
          </div>
        )}

        {csoportositott
          .filter((cs) => cs.elemek.length > 0)
          .map((cs) => (
            <Fragment key={cs.cim || "fo"}>
              {cs.cim && <div className="nav-csoport">{cs.cim}</div>}
              {cs.elemek.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileNavOpen(false)}
                    className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}
                  >
                    <span className={`icon-tile icon-tile--${item.tone}`}>
                      <Icon style={{ width: 17, height: 17 }} />
                    </span>
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </Fragment>
          ))}

        <div className="oldalsav-lab" ref={menuRef}>
          {menuOpen && (
            <div className="menu-panel" style={{ bottom: "calc(100% + 8px)", left: 0, right: 0 }} onMouseLeave={() => setMenuOpen(false)}>
              <button className="menu-item" onClick={handleLogout}>
                <IconLogout style={{ width: 18, height: 18 }} />
                Kijelentkezés
              </button>
            </div>
          )}
          <button type="button" className="oldalsav-felhasznalo" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)}>
            <span className="monogram">{initials(user?.nev)}</span>
            <span style={{ minWidth: 0, flex: 1 }}>
              <span style={{ display: "block", fontWeight: 700, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {user?.nev}
              </span>
              <span style={{ display: "block", fontSize: 12.5, color: "var(--color-text-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {Array.from(new Set(user?.roles.map((r) => r.szerepKor))).join(", ")}
              </span>
            </span>
            <IconChevronDown style={{ width: 16, height: 16, color: "var(--color-text-muted)", flexShrink: 0 }} />
          </button>
          <RendszerInfo />
        </div>
      </nav>
      <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
        <TopBar onMenuClick={() => setMobileNavOpen((v) => !v)} />
        <main className="app-main" style={{ flex: 1, width: "100%", maxWidth: 1440, margin: "0 auto" }}>
          {user?.csakOlvaso && (
            <p className="card no-print" style={{ margin: "0 0 16px", color: "var(--color-text-muted)" }}>
              Csak olvasó teszt fiók: minden megtekinthető és kipróbálható, de a módosítások nem mentődnek.
            </p>
          )}
          <ErrorBoundary>
            <Suspense fallback={<PageLoader />}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>
        <PaymentSessionWidget />
      </div>
    </div>
  );
}
