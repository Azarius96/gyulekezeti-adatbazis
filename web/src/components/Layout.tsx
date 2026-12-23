import { Suspense, useState, useRef } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { PaymentSessionWidget } from "./PaymentSessionWidget";
import { PageLoader } from "./Loading";
import { isAdmin, isStatsOnly, isLelkesz, canManageTovabbkepzes, ownGyulekezetIds } from "../lib/types";
import { TopBar } from "./TopBar";
import { ErrorBoundary } from "./ErrorBoundary";
import { RendszerInfo } from "./RendszerInfo";
import { GyorsFelvitel } from "./GyorsFelvitel";
import { GyulekezetSelect } from "./GyulekezetSelect";
import { useGyulekezetContext } from "../context/GyulekezetContext";
import {
  IconHome,
  IconDashboard,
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

const attekintesNavItem = { to: "/", label: "Áttekintés", end: true, icon: IconDashboard, tone: "blue" };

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

/**
 * A mindennapi menüpontok mindig látszanak (a látható menüben gyorsabb a tájékozódás, mint a rejtettben), a ritkábban
 * használtak a lenyitható „Több” alatt vannak. A szín a témát jelöli (személyek / pénz / iroda), ez segíti a keresést.
 */
const NAPI_UTAK = ["/", "/haztartasok", "/anyakonyvek", "/penzugyek", "/konyveles", "/munkanaplo", "/iktato"];
const NAV_SZIN: Record<string, "kek" | "zold" | "sarga"> = {
  "/haztartasok": "kek",
  "/anyakonyvek": "kek",
  "/temeto": "kek",
  "/penzugyek": "zold",
  "/konyveles": "zold",
  "/raktar": "zold",
  "/leltar": "zold",
  "/munkanaplo": "sarga",
  "/iktato": "sarga",
  "/dokumentumok": "sarga",
};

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
  // a kevés menüpontos (csak statisztika) fióknak nem kell „Több”
  const napi = statsOnly ? items : NAPI_UTAK.map((ut) => items.find((i) => i.to === ut)).filter((i): i is (typeof items)[number] => Boolean(i));
  const tobbiek = items.filter((i) => !napi.includes(i));
  const { pathname } = useLocation();
  const [tobbNyitva, setTobbNyitva] = useState(() => localStorage.getItem("menu:tobb") === "1");
  const benneVan = tobbiek.some((i) => pathname === i.to || pathname.startsWith(`${i.to}/`));
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const { selectedId, setSelectedId, gyulekezetek } = useGyulekezetContext();

  async function handleLogout() {
    await logout();
    navigate("/bejelentkezes");
  }

  function menupont(item: (typeof items)[number]) {
    const Icon = item.icon;
    return (
      <NavLink key={item.to} to={item.to} end={item.end} onClick={() => setMobileNavOpen(false)} className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
        <span className={`nav-ikon nav-ikon--${NAV_SZIN[item.to] ?? "szurke"}`}>
          <Icon style={{ width: 18, height: 18 }} />
        </span>
        <span>{item.label}</span>
      </NavLink>
    );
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

        {!statsOnly && !user?.csakOlvaso && <GyorsFelvitel utak={items.map((i) => i.to)} valasztva={() => setMobileNavOpen(false)} />}

        {napi.map(menupont)}

        {tobbiek.length > 0 && (
          <>
            <button
              type="button"
              className="nav-tobb"
              aria-expanded={tobbNyitva || benneVan}
              onClick={() => {
                const uj = !(tobbNyitva || benneVan);
                setTobbNyitva(uj);
                localStorage.setItem("menu:tobb", uj ? "1" : "0");
              }}
            >
              <span>Több</span>
              <IconChevronDown style={{ width: 16, height: 16 }} />
            </button>
            {(tobbNyitva || benneVan) && tobbiek.map(menupont)}
          </>
        )}

        <div className="oldalsav-lab" ref={menuRef}>
          {menuOpen && (
            <div className="menu-panel" style={{ bottom: "calc(100% + 8px)", left: 0, right: 0 }} onMouseLeave={() => setMenuOpen(false)}>
              <button className="menu-item" onClick={handleLogout}>
                <IconLogout style={{ width: 18, height: 18 }} />
                Kijelentkezés
              </button>
              <RendszerInfo />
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
