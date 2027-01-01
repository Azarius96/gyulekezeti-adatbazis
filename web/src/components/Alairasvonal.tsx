/** Aláírásvonal a névvel; ha van aláíráskép, a vonal fölé kerül. */
export function Alairasvonal({ nev, cim, kep }: { nev: string; cim: string; kep?: string | null }) {
  return (
    <div style={{ display: "inline-block", textAlign: "center", width: 220, breakInside: "avoid" }}>
      <div style={{ height: "14mm", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
        {kep && <img src={kep} alt="" style={{ maxHeight: "16mm", maxWidth: "100%", marginBottom: "-2mm" }} />}
      </div>
      <div style={{ borderTop: "1px solid #000", paddingTop: 4, minHeight: "1.4em" }}>{nev}</div>
      <div style={{ fontStyle: "italic" }}>{cim}</div>
    </div>
  );
}

/** A pecsét képe (kb. 34 mm, mint a valódi), ennek hiányában a helyét jelölő betűk. */
export function Pecset({ kep, felirat }: { kep: string | null; felirat: string }) {
  return kep ? <img src={kep} alt="" style={{ width: "34mm", height: "34mm", objectFit: "contain", mixBlendMode: "multiply" }} /> : <div>{felirat}</div>;
}
