export function ageOn(birth: Date, ref: Date): number {
  // A születési dátum UTC-éjfélként tárolt naptári nap (időzónától független); a viszonyítási nap a helyi naptári nap.
  let age = ref.getFullYear() - birth.getUTCFullYear();
  const m = ref.getMonth() - birth.getUTCMonth();
  if (m < 0 || (m === 0 && ref.getDate() < birth.getUTCDate())) age--;
  return age;
}

/**
 * A személy életkora az ADOTT ÉVET MEGELŐZŐ ÉV DECEMBER 31-ÉN - az egyházfenntartói díj, a kedvezmények és a díjszabás szerinti
 * statisztikák, valamint az ajándék-szűrő ezt használják (egyetlen közös, mérvadó szabály; sosem egy konkrét esemény napjához igazodik).
 * Aki az év első napján (január 1.) tölti be a kort, az az évben még nem számít betöltöttnek. A születési dátum
 * UTC-éjfélként tárolt naptári nap, ezért a számítás nem függ a szerver időzónájától.
 */
export function ageAtPrevYearEnd(birth: Date, year: number): number {
  // a korábbi év végéig mindenki betöltötte a (tavalyi év - születési év) évet, a születés napjától függetlenül
  return year - 1 - birth.getUTCFullYear();
}
