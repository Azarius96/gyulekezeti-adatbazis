// Irattípus-rövidítések, ahogy az egyházkerületi könyvelésben (és az Excelben) szerepelnek.
export const NYUGTA_TIPUS = "CH"; // chitanță
export const BANK_TIPUS = "extras"; // extras de cont
/** A "Nyugta" a korábbi megnevezés. */
export const NYUGTA_TIPUSOK = [NYUGTA_TIPUS, "Nyugta"];
export const nyugtaIratTipus = (t: string | null | undefined) => NYUGTA_TIPUSOK.includes(t?.trim() ?? "");
