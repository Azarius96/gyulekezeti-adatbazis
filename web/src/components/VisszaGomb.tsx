import { useNavigate } from "react-router-dom";

/**
 * Vissza gomb: mindig arra az oldalra (és nézetre) visz, ahonnan a felhasználó jött. Ha az oldalt közvetlenül
 * nyitották meg (nincs előzmény az alkalmazáson belül), az `alap` címre lép.
 */
export function VisszaGomb({ alap }: { alap: string }) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      className="btn btn-secondary"
      style={{ alignSelf: "flex-start" }}
      onClick={() => {
        // a React Router az előzménybejegyzés sorszámát a history állapotban tárolja
        const sorszam = (window.history.state as { idx?: number } | null)?.idx ?? 0;
        if (sorszam > 0) navigate(-1);
        else navigate(alap);
      }}
    >
      &larr; Vissza
    </button>
  );
}
