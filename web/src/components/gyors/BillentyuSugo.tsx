import "./gyors.css";

/** Rövid billentyű-súgó az űrlapok alján (érintőképernyőn rejtve). */
export function BillentyuSugo({ tovabbi = [], mentes = "mentés és következő", javaslat = true }: { tovabbi?: [string, string][]; mentes?: string; javaslat?: boolean }) {
  const sorok: [string, string][] = [["Tab", "következő mező"], ["Enter", mentes], ...(javaslat ? [["↓", "javaslatok"] as [string, string]] : []), ...tovabbi];
  return (
    <p className="gy-sugo">
      {sorok.map(([b, mit]) => (
        <span key={b}>
          <kbd>{b}</kbd> {mit}
        </span>
      ))}
    </p>
  );
}
