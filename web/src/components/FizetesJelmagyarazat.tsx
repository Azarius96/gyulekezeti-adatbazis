/** A befizetés színkódjának magyarázata a listák fölött. */
export function FizetesJelmagyarazat() {
  return (
    <div className="fiz-jelmagyarazat" role="note">
      <span className="fiz-baj">Nem fizetett</span>
      <span className="fiz-reszben">Részben</span>
      <span className="fiz-rendben">Befizetett / mentes</span>
      <span className="fiz-kedvezmeny">Kedvezményes, nem fizetett</span>
    </div>
  );
}
