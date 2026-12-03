import { useEffect, useState } from "react";
import { api } from "../lib/api";

/** Apró, halvány sor az oldalsáv alján: a futó verzió (dátum + commit) és az üzemeltető neve. */
export function RendszerInfo() {
  const [uzemelteto, setUzemelteto] = useState<string | null>(null);
  useEffect(() => {
    api
      .get<{ uzemelteto: string | null }>("/api/rendszer-info")
      .then((r) => setUzemelteto(r.uzemelteto))
      .catch(() => {});
  }, []);

  const verzio = `v${__BUILD_VERZIO__}${__BUILD_COMMIT__ ? ` · ${__BUILD_COMMIT__}` : ""}`;
  const frissitve = new Date(__BUILD_IDO__).toLocaleString("hu-HU", { dateStyle: "medium", timeStyle: "short" });
  return (
    <div
      title={`Verzió: ${verzio}\nFrissítve: ${frissitve}${uzemelteto ? `\nÜzemeltető: ${uzemelteto}` : ""}`}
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
      {verzio}
      {uzemelteto ? ` · ${uzemelteto}` : ""}
    </div>
  );
}
