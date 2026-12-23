/**
 * Önálló dokumentum (kimutatás, névsor) nyomtatása.
 *
 * Szándékosan NEM rejtett keretből (iframe) nyomtatunk: iPhone-on és iPaden a keret print() hívása az egész
 * weboldalt nyomtatja ki. A dokumentum ezért a fő oldalra kerül (árnyék-DOM-ban, hogy az alkalmazás stílusai
 * ne hassanak rá), képernyőn rejtve, nyomtatáskor pedig csak ez látszik.
 */

import { HITELESITES_CSS, hitelesit } from "./hitelesites";

let eltakarit: (() => void) | null = null;

/** A nyomtatandó dokumentum alapstílusa (a lapozás mérése is ezt használja, hogy ugyanazt mérje, ami nyomtatódik). */
export const NYOMTATAS_ALAP_CSS = ":host { all: initial; } .lap { display: block; line-height: normal; color: #000; background: #fff; }";

/** `css` a dokumentum saját stílusa (a teljes lapra a `.lap` választóval), `oldal` a @page tartalma. */
export function nyomtatDokumentum({ cim, css, torzs, oldal }: { cim: string; css: string; torzs: string; oldal: string }) {
  eltakarit?.();

  const doboz = document.createElement("div");
  doboz.id = "nyomtatando";
  const arnyek = doboz.attachShadow({ mode: "open" });
  arnyek.innerHTML = `<style>${NYOMTATAS_ALAP_CSS} ${css} ${HITELESITES_CSS}</style><div class="lap" lang="hu">${torzs}</div>`;
  hitelesit(arnyek);

  const stilus = document.createElement("style");
  stilus.textContent = `
    @page { ${oldal} }
    @media screen { #nyomtatando { display: none !important; } }
    @media print {
      html, body { height: auto !important; margin: 0 !important; background: #fff !important; }
      body > *:not(#nyomtatando) { display: none !important; }
      body::before { display: none !important; }
      #nyomtatando { display: block !important; }
    }`;

  // A lap címe adja a PDF-ként mentett fájl nevét.
  const regiCim = document.title;
  document.title = cim;
  document.head.appendChild(stilus);
  document.body.appendChild(doboz);

  // Telefonon a print() azonnal visszatér, és az előnézet később is újrarajzolja az oldalt, ezért a dokumentum
  // addig marad, amíg a felhasználó újra az alkalmazásban nem csinál valamit.
  const esemenyek = ["pointerdown", "keydown", "popstate"] as const;
  const takarit = () => {
    doboz.remove();
    stilus.remove();
    document.title = regiCim;
    esemenyek.forEach((e) => window.removeEventListener(e, takarit, true));
    eltakarit = null;
  };
  esemenyek.forEach((e) => window.addEventListener(e, takarit, true));
  eltakarit = takarit;

  // Lehetőleg közvetlenül a kattintásból nyomtatunk (a Safari különben rákérdezhet); a logóra csak akkor várunk, ha kell.
  const kepek = Array.from(arnyek.querySelectorAll("img"));
  if (kepek.every((k) => k.complete)) window.print();
  else void Promise.all(kepek.map((k) => k.decode().catch(() => undefined))).then(() => window.print());
}
