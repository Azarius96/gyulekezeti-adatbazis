import type { ReactNode } from "react";
import { IconChevronDown, IconChevronRight } from "./icons";

/**
 * Egy témakör kártyája: csukva csak a rövid összegzés látszik, a fejére kattintva nyílnak ki az adatok.
 */
export function TemaKartya({
  cim,
  ikon: Ikon,
  szin,
  osszegzes,
  nyitva,
  onValt,
  children,
}: {
  cim: string;
  ikon: typeof IconChevronDown;
  szin: "blue" | "indigo" | "pink" | "green" | "graphite";
  osszegzes: ReactNode;
  nyitva: boolean;
  onValt: () => void;
  children: ReactNode;
}) {
  const Nyil = nyitva ? IconChevronDown : IconChevronRight;
  return (
    <div className="card">
      <button type="button" className="tema-fej" aria-expanded={nyitva} onClick={onValt}>
        <span className={`icon-tile icon-tile--${szin}`}>
          <Ikon style={{ width: 22, height: 22 }} />
        </span>
        <span className="tema-szoveg">
          <span className="tema-cim">{cim}</span>
          <span className="tema-osszegzes">{osszegzes}</span>
        </span>
        <Nyil style={{ width: 20, height: 20, flexShrink: 0, color: "var(--color-text-muted)" }} />
      </button>
      {nyitva && <div className="tema-torzs stack">{children}</div>}
    </div>
  );
}
