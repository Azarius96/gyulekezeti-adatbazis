/** Egy teendő alatt: az elmaradt előző évi jelzése, illetve lejárat után a soron következő lépés. */
export function TeendoKovetkezo({
  teendo,
}: {
  teendo: { kovetkezo: { cim: string; datum: string } | null; elozoNincsTeljesitve: number | null };
}) {
  return (
    <>
      {teendo.elozoNincsTeljesitve && (
        <div style={{ color: "var(--color-danger)", fontSize: 13, fontWeight: 600 }}>A {teendo.elozoNincsTeljesitve}. évi nincs teljesítve</div>
      )}
      {teendo.kovetkezo && (
        <div style={{ fontSize: 13, marginTop: 4 }}>
          <strong>Következő teendő:</strong> {teendo.kovetkezo.cim} –{" "}
          {new Date(teendo.kovetkezo.datum).toLocaleDateString("hu-HU", { year: "numeric", month: "long", day: "numeric" })}
        </div>
      )}
    </>
  );
}
