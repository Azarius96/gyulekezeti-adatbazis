/**
 * A mai nap ÉÉÉÉ-HH-NN alakban, a gép HELYI ideje szerint. A `toISOString()` UTC-t ad, ami Romániában éjfél után
 * még a tegnapi napot mutatná - az előtöltött dátumok mindenhol ezt a függvényt használják.
 */
export function maiNap(most: Date = new Date()): string {
  const k = (n: number) => String(n).padStart(2, "0");
  return `${most.getFullYear()}-${k(most.getMonth() + 1)}-${k(most.getDate())}`;
}
