/** A befizetés nyugtája a listákban (a szerver adja a befizetések mellé). */
export interface NyugtaJel {
  id?: string;
  szam: string | null;
  bank: boolean;
  kimaradt: boolean;
}

/** "Nyugta 105" / "banki befizetés" / "nincs a könyvelésben"; nyilvántartás nélküli (régi) befizetésnél üres. */
export function nyugtaFelirat(n: NyugtaJel | null | undefined): string {
  if (!n) return "";
  if (n.kimaradt) return n.szam ? `Nyugta ${n.szam} (nincs a könyvelésben)` : "nincs a könyvelésben";
  if (n.szam) return `Nyugta ${n.szam}`;
  return n.bank ? "banki befizetés" : "";
}
