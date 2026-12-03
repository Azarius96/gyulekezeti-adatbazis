import { useEffect, useState } from "react";
import { api } from "../lib/api";

/** Apró, halvány sor az oldalsáv alján: az üzemeltető (rendszergazda) neve. Ha nincs ilyen, semmi nem jelenik meg. */
export function RendszerInfo() {
  const [uzemelteto, setUzemelteto] = useState<string | null>(null);
  useEffect(() => {
    api
      .get<{ uzemelteto: string | null }>("/api/rendszer-info")
      .then((r) => setUzemelteto(r.uzemelteto))
      .catch(() => {});
  }, []);

  if (!uzemelteto) return null;
  return (
    <div
      style={{
        marginTop: 6,
        padding: "0 12px",
        fontSize: 11,
        lineHeight: 1.3,
        color: "var(--color-text-muted)",
        opacity: 0.55,
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
      }}
    >
      {uzemelteto}
    </div>
  );
}
