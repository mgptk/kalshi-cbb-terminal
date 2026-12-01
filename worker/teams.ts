// Team-name normalization so Kalshi, Torvik, KenPom and ESPN names line up.
// Everything is keyed on ESPN team IDs.

export interface EspnTeam {
  id: string;
  location: string; // "North Carolina A&T"
  displayName: string; // "North Carolina A&T Aggies"
  shortDisplayName: string; // "NC A&T"
  abbreviation: string; // "NCAT"
  name?: string; // mascot, "Aggies"
  logo?: string;
}

/** Lowercase, strip punctuation, unify "State"/"St."/"Saint" etc. */
export function normName(raw: string): string {
  let s = raw
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // accents (San José)
    .toLowerCase()
    .replace(/[’'`ʻ]/g, "")
    .replace(/&/g, " and ")
    .replace(/[().,\-/]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  s = s
    .replace(/\bstate\b/g, "st")
    .replace(/\bsaint\b/g, "st")
    .replace(/\bthe\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return ALIASES[s] ?? s;
}

// Normalized alternate name -> normalized ESPN location.
// Left side is what Kalshi / Torvik / KenPom say, right side is ESPN's `location`
// after normName (without alias lookup).
const ALIASES: Record<string, string> = {
  "uconn": "connecticut",
  "ole miss": "mississippi",
  "miami fl": "miami",
  "miami oh": "miami oh",
  "nc st": "nc st",
  "n c st": "nc st",
  "north carolina st": "nc st",
  "unc": "north carolina",
  "usc": "usc",
  "southern california": "usc",
  "lsu": "lsu",
  "louisiana st": "lsu",
  "smu": "smu",
  "southern methodist": "smu",
  "tcu": "tcu",
  "byu": "byu",
  "brigham young": "byu",
  "ucf": "ucf",
  "central florida": "ucf",
  "vcu": "vcu",
  "virginia commonwealth": "vcu",
  "unlv": "unlv",
  "utep": "utep",
  "utsa": "utsa",
  "uab": "uab",
  "fiu": "florida international",
  "fau": "florida atlantic",
  "liu": "long island",
  "liu brooklyn": "long island",
  "long island university": "long island",
  "umbc": "umbc",
  "umass": "massachusetts",
  "umass lowell": "umass lowell",
  "massachusetts lowell": "umass lowell",
  "umkc": "kansas city",
  "kansas city": "kansas city",
  "unc wilmington": "unc wilmington",
  "uncw": "unc wilmington",
  "unc greensboro": "unc greensboro",
  "uncg": "unc greensboro",
  "unc asheville": "unc asheville",
  "unca": "unc asheville",
  "illinois chicago": "uic",
  "uic": "uic",
  "louisiana lafayette": "louisiana",
  "ul lafayette": "louisiana",
  "louisiana monroe": "ul monroe",
  "ulm": "ul monroe",
  "ul monroe": "ul monroe",
  "texas a and m corpus christi": "texas a and m corpus christi",
  "texas a and m cc": "texas a and m corpus christi",
  "texas a and m corpus chris": "texas a and m corpus christi",
  "a and m corpus christi": "texas a and m corpus christi",
  "tamu cc": "texas a and m corpus christi",
  "cal st bakersfield": "cal st bakersfield",
  "csu bakersfield": "cal st bakersfield",
  "cal st fullerton": "cal st fullerton",
  "csu fullerton": "cal st fullerton",
  "cal st northridge": "cal st northridge",
  "csun": "cal st northridge",
  "csu northridge": "cal st northridge",
  "long beach st": "long beach st",
  "cal baptist": "california baptist",
  "sacramento st": "sacramento st",
  "sac st": "sacramento st",
  "sam houston": "sam houston",
  "sam houston st": "sam houston",
  "stephen f austin": "stephen f austin",
  "sfa": "stephen f austin",
  "southeastern louisiana": "se louisiana",
  "se louisiana": "se louisiana",
  "southeast missouri st": "southeast missouri st",
  "southeast missouri": "southeast missouri st",
  "semo": "southeast missouri st",
  "tennessee martin": "ut martin",
  "ut martin": "ut martin",
  "ut arlington": "ut arlington",
  "texas arlington": "ut arlington",
  "ut rio grande valley": "ut rio grande valley",
  "utrgv": "ut rio grande valley",
  "texas rio grande valley": "ut rio grande valley",
  "st johns": "st johns",
  "st johns ny": "st johns",
  "st marys": "st marys",
  "st marys ca": "st marys",
  "st peters": "st peters",
  "st josephs": "st josephs",
  "st bonaventure": "st bonaventure",
  "st thomas mn": "st thomas",
  "mount st marys": "mount st marys",
  "mt st marys": "mount st marys",
  "st francis pa": "st francis pa",
  "saint francis": "st francis pa",
  "st francis": "st francis pa",
  "loyola chicago": "loyola chicago",
  "loyola il": "loyola chicago",
  "loyola md": "loyola maryland",
  "loyola maryland": "loyola maryland",
  "loyola marymount": "loyola marymount",
  "lmu": "loyola marymount",
  "penn": "pennsylvania",
  "pitt": "pittsburgh",
  "app st": "app st",
  "appalachian st": "app st",
  "gardner webb": "gardner webb",
  "college charleston": "charleston",
  "college of charleston": "charleston",
  "charleston": "charleston",
  "cofc": "charleston",
  "fdu": "fairleigh dickinson",
  "siue": "siu edwardsville",
  "siu edwardsville": "siu edwardsville",
  "southern illinois edwardsville": "siu edwardsville",
  "detroit": "detroit mercy",
  "detroit mercy": "detroit mercy",
  "purdue fort wayne": "purdue fort wayne",
  "fort wayne": "purdue fort wayne",
  "iupui": "iu indianapolis",
  "iu indy": "iu indianapolis",
  "iu indianapolis": "iu indianapolis",
  "nebraska omaha": "omaha",
  "omaha": "omaha",
  "grambling st": "grambling",
  "grambling": "grambling",
  "mississippi valley st": "mississippi valley st",
  "miss valley st": "mississippi valley st",
  "mvsu": "mississippi valley st",
  "arkansas pine bluff": "arkansas pine bluff",
  "uapb": "arkansas pine bluff",
  "arkansas little rock": "little rock",
  "little rock": "little rock",
  "ualr": "little rock",
  "prairie view a and m": "prairie view a and m",
  "prairie view": "prairie view a and m",
  "bethune cookman": "bethune cookman",
  "maryland eastern shore": "maryland eastern shore",
  "umes": "maryland eastern shore",
  "north carolina a and t": "north carolina a and t",
  "nc a and t": "north carolina a and t",
  "north carolina central": "north carolina central",
  "nc central": "north carolina central",
  "nccu": "north carolina central",
  "southern miss": "southern miss",
  "southern mississippi": "southern miss",
  "usm": "southern miss",
  "middle tennessee": "middle tennessee",
  "middle tennessee st": "middle tennessee",
  "mtsu": "middle tennessee",
  "western kentucky": "western kentucky",
  "wku": "western kentucky",
  "eastern kentucky": "eastern kentucky",
  "ekc": "eastern kentucky",
  "northern kentucky": "northern kentucky",
  "nku": "northern kentucky",
  "seattle": "seattle u",
  "seattle u": "seattle u",
  "seattle university": "seattle u",
  "hawaii": "hawaii",
  "queens": "queens university",
  "queens nc": "queens university",
  "queens university": "queens university",
  "kennesaw st": "kennesaw st",
  "central connecticut": "central connecticut",
  "central connecticut st": "central connecticut",
  "ccsu": "central connecticut",
  "southern connecticut": "southern connecticut",
  "east texas a and m": "east texas a and m",
  "texas a and m commerce": "east texas a and m",
  "tarleton": "tarleton st",
  "tarleton st": "tarleton st",
  "texas a and m": "texas a and m",
  "nicholls": "nicholls",
  "nicholls st": "nicholls",
  "mcneese": "mcneese",
  "mcneese st": "mcneese",
  "albany": "ualbany",
  "albany ny": "ualbany",
  "ualbany": "ualbany",
  "boston u": "boston university",
  "boston university": "boston university",
  "bu": "boston university",
  "nebraska": "nebraska",
  "ipfw": "purdue fort wayne",
  "virginia military": "vmi",
  "vmi": "vmi",
  "william and mary": "william and mary",
  "w and m": "william and mary",
  "cal": "california",
  "california": "california",
  "uc irvine": "uc irvine",
  "uc davis": "uc davis",
  "uc riverside": "uc riverside",
  "uc san diego": "uc san diego",
  "ucsd": "uc san diego",
  "uc santa barbara": "uc santa barbara",
  "ucsb": "uc santa barbara",
  "san jose st": "san jose st",
  "sjsu": "san jose st",
  "fresno st": "fresno st",
  "colorado st": "colorado st",
  "csu": "colorado st",
  "abilene christian": "abilene christian",
  "acu": "abilene christian",
  "houston christian": "houston christian",
  "houston baptist": "houston christian",
  "incarnate word": "incarnate word",
  "uiw": "incarnate word",
  "new orleans": "lsu new orleans",
  "uno": "lsu new orleans",
  "lsu n orleans": "lsu new orleans",
  "north alabama": "north alabama",
  "una": "north alabama",
  "lindenwood": "lindenwood",
  "le moyne": "le moyne",
  "stonehill": "stonehill",
  "west georgia": "west georgia",
  "utah tech": "utah tech",
  "dixie st": "utah tech",
  "southern utah": "southern utah",
  "northern colorado": "northern colorado",
  "unco": "northern colorado",
  "northern arizona": "northern arizona",
  "nau": "northern arizona",
  "south carolina upstate": "south carolina upstate",
  "usc upstate": "south carolina upstate",
  "sc upstate": "south carolina upstate",
  "south carolina st": "south carolina st",
  "sc st": "south carolina st",
  "tennessee st": "tennessee st",
  "tennessee tech": "tennessee tech",
  "east tennessee st": "east tennessee st",
  "etsu": "east tennessee st",
  "central michigan": "central michigan",
  "cmu": "central michigan",
  "eastern michigan": "eastern michigan",
  "western michigan": "western michigan",
  "eastern illinois": "eastern illinois",
  "western illinois": "western illinois",
  "southern illinois": "southern illinois",
  "siu": "southern illinois",
  "northern illinois": "northern illinois",
  "niu": "northern illinois",
  "illinois st": "illinois st",
  "georgia st": "georgia st",
  "georgia southern": "georgia southern",
  "georgia tech": "georgia tech",
  "florida gulf coast": "florida gulf coast",
  "fgcu": "florida gulf coast",
  "jacksonville st": "jacksonville st",
  "jax st": "jacksonville st",
  "north dakota st": "north dakota st",
  "ndsu": "north dakota st",
  "south dakota st": "south dakota st",
  "sdsu": "south dakota st",
  "san diego st": "san diego st",
  "army": "army",
  "army west point": "army",
  "navy": "navy",
  "air force": "air force",
  "bowling green": "bowling green",
  "bgsu": "bowling green",
  "kent st": "kent st",
  "wright st": "wright st",
  "youngstown st": "youngstown st",
  "cleveland st": "cleveland st",
  "green bay": "green bay",
  "wisconsin green bay": "green bay",
  "milwaukee": "milwaukee",
  "wisconsin milwaukee": "milwaukee",
  "oakland": "oakland",
  "robert morris": "robert morris",
  "pfw": "purdue fort wayne",
  "ut chattanooga": "chattanooga",
  "chattanooga": "chattanooga",
  "unc chapel hill": "north carolina",
  "western carolina": "western carolina",
  "wcu": "western carolina",
  "east carolina": "east carolina",
  "ecu": "east carolina",
  "coastal carolina": "coastal carolina",
  "charleston southern": "charleston southern",
  "presbyterian": "presbyterian",
  "high point": "high point",
  "winthrop": "winthrop",
  "radford": "radford",
  "longwood": "longwood",
  "norfolk st": "norfolk st",
  "delaware st": "delaware st",
  "coppin st": "coppin st",
  "morgan st": "morgan st",
  "howard": "howard",
  "hampton": "hampton",
  "southern": "southern",
  "southern u": "southern",
  "southern university": "southern",
  "jackson st": "jackson st",
  "alcorn st": "alcorn st",
  "alabama st": "alabama st",
  "alabama a and m": "alabama a and m",
  "florida a and m": "florida a and m",
  "famu": "florida a and m",
  "texas southern": "texas southern",
  "kansas st": "kansas st",
  "k st": "kansas st",
  "oklahoma st": "oklahoma st",
  "okla st": "oklahoma st",
  "iowa st": "iowa st",
  "ohio st": "ohio st",
  "michigan st": "michigan st",
  "penn st": "penn st",
  "mississippi st": "mississippi st",
  "miss st": "mississippi st",
  "arizona st": "arizona st",
  "oregon st": "oregon st",
  "washington st": "washington st",
  "boise st": "boise st",
  "utah st": "utah st",
  "new mexico st": "new mexico st",
  "nmsu": "new mexico st",
  "wichita st": "wichita st",
  "murray st": "murray st",
  "morehead st": "morehead st",
  "missouri st": "missouri st",
  "montana st": "montana st",
  "idaho st": "idaho st",
  "weber st": "weber st",
  "portland st": "portland st",
  "wagner": "wagner",
  "bryant": "bryant",
  "new haven": "new haven",
  "mercyhurst": "mercyhurst",
  "chicago st": "chicago st",
};

export interface TeamIndex {
  byId: Map<string, EspnTeam>;
  byKey: Map<string, string>; // normalized name -> espn id
}

export function buildTeamIndex(teams: EspnTeam[]): TeamIndex {
  const byId = new Map<string, EspnTeam>();
  const byKey = new Map<string, string>();
  const add = (k: string, id: string) => {
    if (k && !byKey.has(k)) byKey.set(k, id);
  };
  for (const t of teams) byId.set(t.id, t);
  // Priority order: location first, then display names, then abbreviations.
  for (const t of teams) add(normNoAlias(t.location), t.id);
  for (const t of teams) add(normNoAlias(t.shortDisplayName), t.id);
  for (const t of teams) {
    if (t.name) add(normNoAlias(t.displayName.replace(new RegExp(`\\s*${escapeRe(t.name)}$`), "")), t.id);
  }
  for (const t of teams) add(normNoAlias(t.abbreviation), t.id);
  return { byId, byKey };
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normNoAlias(raw: string): string {
  const n = normName(raw);
  return n;
}

/** Resolve an outside team name to an ESPN team id, or null. */
export function resolveTeam(idx: TeamIndex, raw: string): string | null {
  const n = normName(raw);
  const hit = idx.byKey.get(n);
  if (hit) return hit;
  // Retry without alias, e.g. when alias target isn't how ESPN spells it.
  const plain = raw
    .toLowerCase()
    .replace(/[’'`ʻ]/g, "")
    .replace(/&/g, " and ")
    .replace(/[().,\-/]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return idx.byKey.get(plain) ?? null;
}
