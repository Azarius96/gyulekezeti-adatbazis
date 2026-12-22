import { useEffect, useState } from "react";

/**
 * Az év beviteli mezője a Könyvelés és az Iktató fejlécében. Szándékosan külön "piszkozat" szöveget tart: a kézzel begépelt
 * év (pl. 2027) első számjegyei még nem érvényes évek, és a közvetlenül az állapotból vezérelt mező ezeket visszaírta volna
 * (így a gépelés nem működött, csak a léptető nyilak). Az évet csak érvényes (2000-2100) érték esetén vesszük át.
 */
export function EvMezo({ ev, setEv }: { ev: number; setEv: (v: number) => void }) {
  const [szoveg, setSzoveg] = useState(String(ev));
  useEffect(() => setSzoveg(String(ev)), [ev]);
  return (
    <input
      type="number"
      min={2000}
      max={2100}
      value={szoveg}
      onChange={(e) => {
        setSzoveg(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value !== "" && Number.isInteger(n) && n >= 2000 && n <= 2100) setEv(n);
      }}
      onBlur={() => setSzoveg(String(ev))}
    />
  );
}
