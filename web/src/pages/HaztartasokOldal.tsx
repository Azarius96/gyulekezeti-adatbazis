import { useSearchParams } from "react-router-dom";
import { Ajandekok } from "../components/Ajandekok";
import { useGyulekezetek } from "../components/GyulekezetSelect";
import { Tartozasok } from "../components/Tartozasok";
import { TabSav } from "../components/ui/Modul";
import { useSelectedGyulekezet } from "../context/GyulekezetContext";
import { Households } from "./Households";

const FULEK = [
  { id: "nevsor", cim: "Névsor" },
  { id: "tartozasok", cim: "Tartozások" },
  { id: "ajandekok", cim: "Ajándékok" },
] as const;

type Nezet = (typeof FULEK)[number]["id"];

/** A Háztartások lap három nézete: a névsor (itt megy a befizetés is), a tartozók és a gyerekek ajándékai. */
export function HaztartasokOldal() {
  const [params, setParams] = useSearchParams();
  const gyulekezetek = useGyulekezetek();
  const [gyulekezetId] = useSelectedGyulekezet();
  const nezet: Nezet = FULEK.find((f) => f.id === params.get("nezet"))?.id ?? "nevsor";
  // nézetváltáskor az előző nézet szűrői ne maradjanak a címben
  const fulek = (
    <div className="haz-fulek">
      <TabSav fulek={FULEK} ful={nezet} setFul={(n) => setParams(n === "nevsor" ? {} : { nezet: n }, { replace: true })} cimke="Háztartások nézetei" />
    </div>
  );

  if (nezet === "nevsor") return <Households fulek={fulek} />;
  return (
    <div className="stack">
      <h1 style={{ fontSize: "var(--font-size-xl)", margin: 0 }}>Háztartások</h1>
      {fulek}
      {nezet === "tartozasok" ? (
        <Tartozasok
          gyulekezetId={gyulekezetId}
          showGyulekezetNev={gyulekezetek.length > 1}
          // Folyó évi díjas hátralék-szabálynál a lista alapból a szabály teljes időszakát mutatja
          alapEvekSzama={Math.max(
            3,
            ...gyulekezetek.filter((g) => g.hatralekAktualisDijon && (!gyulekezetId || g.id === gyulekezetId)).map((g) => g.hatralekMaxEv ?? 10)
          )}
        />
      ) : (
        <Ajandekok gyulekezetId={gyulekezetId || gyulekezetek[0]?.id || ""} />
      )}
    </div>
  );
}
