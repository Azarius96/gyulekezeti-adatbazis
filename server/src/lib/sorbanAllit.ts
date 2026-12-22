/**
 * Kulcsonkénti (pl. gyülekezet+év+típus) sorbaállítás EGY szerverfolyamaton belül.
 *
 * Miért kell az adatbázis tanácsadó zára (pg_advisory_xact_lock) mellett? Az interaktív tranzakció a zárra várva is lefoglal egy
 * adatbázis-kapcsolatot, és az 5 másodperces tranzakció-időkorlátból is fogy: 15-25 párhuzamos felvitelnél a várakozók kimerítik
 * a kapcsolatkészletet (az auth és az audit napló írása sem jutna kapcsolathoz), így a kérések 500-as hibával elbuknak. Ha a
 * sorbaállítás a tranzakció NYITÁSA ELŐTT történik, a várakozó kérés csak egy ígéretet tart, kapcsolatot nem. A tanácsadó zár
 * marad (több szerverpéldány esetén is véd), ez csak a tömeges párhuzamosságot szelídíti meg.
 */
const sorok = new Map<string, Promise<unknown>>();

export function sorbanAllit<T>(kulcs: string, fn: () => Promise<T>): Promise<T> {
  const elozo = sorok.get(kulcs) ?? Promise.resolve();
  const most = elozo.then(fn, fn);
  const vege = most.then(
    () => undefined,
    () => undefined,
  );
  sorok.set(kulcs, vege);
  void vege.then(() => {
    if (sorok.get(kulcs) === vege) sorok.delete(kulcs);
  });
  return most;
}

/** Hosszabb tranzakció-időkorlát a sorszámot osztó tranzakcióknak (az alapértelmezett 5 mp tömeges felvitelnél kevés lehet). */
export const SOROS_TRANZAKCIO = { timeout: 30_000, maxWait: 30_000 } as const;
