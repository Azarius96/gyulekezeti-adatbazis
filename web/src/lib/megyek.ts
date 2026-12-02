/** Romániai megyék: hivatalos rövidítés (a gépjármű-rendszám és a postai címzések jele), román és magyar név. */
export interface Megye { kod: string; ro: string; hu: string }

export const MEGYEK: Megye[] = [
  { kod: "AB", ro: "Alba", hu: "Fehér" }, { kod: "AR", ro: "Arad", hu: "Arad" }, { kod: "AG", ro: "Argeș", hu: "Argeș" },
  { kod: "BC", ro: "Bacău", hu: "Bákó" }, { kod: "BH", ro: "Bihor", hu: "Bihar" }, { kod: "BN", ro: "Bistrița-Năsăud", hu: "Beszterce-Naszód" },
  { kod: "BT", ro: "Botoșani", hu: "Botoșani" }, { kod: "BV", ro: "Brașov", hu: "Brassó" }, { kod: "BR", ro: "Brăila", hu: "Brăila" },
  { kod: "B", ro: "București", hu: "Bukarest" }, { kod: "BZ", ro: "Buzău", hu: "Buzău" }, { kod: "CS", ro: "Caraș-Severin", hu: "Krassó-Szörény" },
  { kod: "CL", ro: "Călărași", hu: "Călărași" }, { kod: "CJ", ro: "Cluj", hu: "Kolozs" }, { kod: "CT", ro: "Constanța", hu: "Konstanca" },
  { kod: "CV", ro: "Covasna", hu: "Kovászna" }, { kod: "DB", ro: "Dâmbovița", hu: "Dâmbovița" }, { kod: "DJ", ro: "Dolj", hu: "Dolj" },
  { kod: "GL", ro: "Galați", hu: "Galac" }, { kod: "GR", ro: "Giurgiu", hu: "Giurgiu" }, { kod: "GJ", ro: "Gorj", hu: "Gorj" },
  { kod: "HR", ro: "Harghita", hu: "Hargita" }, { kod: "HD", ro: "Hunedoara", hu: "Hunyad" }, { kod: "IL", ro: "Ialomița", hu: "Ialomița" },
  { kod: "IS", ro: "Iași", hu: "Jászvásár" }, { kod: "IF", ro: "Ilfov", hu: "Ilfov" }, { kod: "MM", ro: "Maramureș", hu: "Máramaros" },
  { kod: "MH", ro: "Mehedinți", hu: "Mehedinți" }, { kod: "MS", ro: "Mureș", hu: "Maros" }, { kod: "NT", ro: "Neamț", hu: "Neamț" },
  { kod: "OT", ro: "Olt", hu: "Olt" }, { kod: "PH", ro: "Prahova", hu: "Prahova" }, { kod: "SM", ro: "Satu Mare", hu: "Szatmár" },
  { kod: "SJ", ro: "Sălaj", hu: "Szilágy" }, { kod: "SB", ro: "Sibiu", hu: "Szeben" }, { kod: "SV", ro: "Suceava", hu: "Szucsáva" },
  { kod: "TR", ro: "Teleorman", hu: "Teleorman" }, { kod: "TM", ro: "Timiș", hu: "Temes" }, { kod: "TL", ro: "Tulcea", hu: "Tulcea" },
  { kod: "VS", ro: "Vaslui", hu: "Vaslui" }, { kod: "VL", ro: "Vâlcea", hu: "Vâlcea" }, { kod: "VN", ro: "Vrancea", hu: "Vrancea" },
];

/** A megye szövege az adott nyelven a rövidítéssel: "Fehér megye (AB)", "jud. Alba (AB)", "Alba County (AB)". Ismeretlen kódra üres. */
export function megyeSzoveg(kod: string | null | undefined, nyelv: "hu" | "ro" | "en"): string {
  const m = MEGYEK.find((x) => x.kod === kod);
  if (!m) return "";
  if (m.kod === "B") return `${nyelv === "hu" ? m.hu : m.ro} (B)`;
  if (nyelv === "hu") return `${m.hu} megye (${m.kod})`;
  if (nyelv === "ro") return `jud. ${m.ro} (${m.kod})`;
  return `${m.ro} County (${m.kod})`;
}
