/** Dupla kattintás / Enter / újraküldés ellen: az azonos kérés rövid időn belül az első eredményét kapja vissza. */
const futo = new Map<string, Promise<unknown>>();
const ABLAK_MS = 10_000;

export function egyszer<T>(kulcs: string, fn: () => Promise<T>): Promise<T> {
  const van = futo.get(kulcs);
  if (van) return van as Promise<T>;
  const uj = fn();
  futo.set(kulcs, uj);
  uj.then(
    () => setTimeout(() => futo.get(kulcs) === uj && futo.delete(kulcs), ABLAK_MS).unref(),
    () => futo.delete(kulcs),
  );
  return uj;
}

/** Törlés / visszaállítás után ugyanaz a befizetés újra rögzíthető. */
export const egyszerUrit = () => futo.clear();
