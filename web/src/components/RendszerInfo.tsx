/** Apró, halvány sor az oldalsáv alján: verziószám, a legutóbbi frissítés időpontja, a készítő és a frissítés éve. */
export function RendszerInfo() {
  const ido = new Date(__BUILD_IDO__);
  const idoSzoveg = ido.toLocaleString("hu-HU", {
    timeZone: "Europe/Budapest",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const ev = ido.toLocaleString("hu-HU", { timeZone: "Europe/Budapest", year: "numeric" }).replace(/\D/g, "");
  return (
    <div
      title={`Verzió ${__BUILD_VERZIO__} · utolsó frissítés: ${idoSzoveg} · Készítette: Szabó László (${ev})`}
      style={{
        marginTop: 6,
        padding: "0 12px",
        fontSize: 11,
        lineHeight: 1.4,
        color: "var(--color-text-muted)",
        opacity: 0.55,
      }}
    >
      <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>v{__BUILD_VERZIO__} · frissítve {idoSzoveg}</div>
      <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>Szabó László · {ev}</div>
    </div>
  );
}
