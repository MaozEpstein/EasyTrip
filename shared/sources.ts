import type { Trip } from './types';

/**
 * The official sources of visitor information, country by country: the national tourism site, the body that runs
 * the parks or the sites, and where warnings are published. Every address here was opened on 18 Dec 2026.
 * Facts worth checking (hours, closures, prices) are looked for on these sites before anywhere else.
 */
export interface CountrySources {
  /** As the country is written at the end of a base's search area, lower case. */
  names: string[];
  hebrew: string;
  tourism?: string;
  /** National parks, nature and heritage sites. */
  parks?: string[];
  /** Weather warnings, roads, civil protection. */
  alerts?: string[];
  /** A kosher certification body or community list. `checked`: a list of kosher places was seen there. */
  kosher?: { url: string; name: string; checked?: boolean }[];
  /** A data service of the country that software can ask directly. `live`: the app asks it. */
  data?: { name: string; what: string; docs: string; key: boolean; live?: boolean }[];
}

const C = (names: string | string[], hebrew: string, rest: Omit<CountrySources, 'names' | 'hebrew'>): CountrySources => ({ names: [names].flat().map((n) => n.toLowerCase()), hebrew, ...rest });

export const COUNTRY_SOURCES: CountrySources[] = [
  C('Greece', 'יוון', { tourism: 'https://www.visitgreece.gr/en', parks: ['https://necca.gov.gr/en/'], alerts: ['https://www.emy.gr/en', 'https://www.meteo.gr/'], kosher: [{ url: 'https://www.kis.gr/en/', name: 'ועד הקהילות היהודיות ביוון' }, { url: 'https://www.chabad.gr/', name: 'חב״ד אתונה' }] }),
  C(['United States', 'USA', 'United States of America', 'US'], 'ארצות הברית', {
    tourism: 'https://www.visittheusa.com/',
    parks: ['https://www.nps.gov/', 'https://www.recreation.gov/'],
    alerts: ['https://www.weather.gov/'],
    kosher: [{ url: 'https://oukosher.org/', name: 'OU Kosher' }, { url: 'https://crckosher.org/', name: 'cRc Kosher' }],
    data: [
      { name: 'National Park Service', what: 'סגירות והתראות, דמי כניסה ושעות בפארקים הלאומיים', docs: 'https://www.nps.gov/subjects/developer/api-documentation.htm', key: true, live: true },
      { name: 'Recreation.gov (RIDB)', what: 'קמפינגים והיתרים', docs: 'https://ridb.recreation.gov/docs', key: true },
      { name: 'National Weather Service', what: 'אזהרות מזג אוויר', docs: 'https://www.weather.gov/documentation/services-web-api', key: false },
    ],
  }),
  C('Cyprus', 'קפריסין', { tourism: 'https://www.visitcyprus.com/', parks: ['https://www.gov.cy/moa-fd/'], alerts: ['https://www.dom.org.cy/'], kosher: [{ url: 'https://rabbinatecyprus.org/en/', name: 'הרבנות הראשית לקפריסין', checked: true }] }),
  C(['United Arab Emirates', 'UAE'], 'איחוד האמירויות', { tourism: 'https://www.visitdubai.com/en', alerts: ['https://www.ncm.gov.ae/'], kosher: [{ url: 'https://www.eakc.ae/', name: 'Emirates Agency for Kosher Certification', checked: true }, { url: 'https://www.jewishuae.com/', name: 'הקהילה היהודית באמירויות' }] }),
  C('Italy', 'איטליה', { tourism: 'https://www.italia.it/en', parks: ['https://www.parks.it/', 'https://cultura.gov.it/', 'https://pompeiisites.org/en/'], alerts: ['https://www.protezionecivile.gov.it/en/', 'https://www.meteoam.it/', 'https://www.cciss.it/'], kosher: [{ url: 'https://www.italykosherunion.it/en/', name: 'Italy Kosher Union' }] }),
  C('France', 'צרפת', { tourism: 'https://www.france.fr/en/', parks: ['https://parcsnationaux.fr/'], alerts: ['https://vigilance.meteofrance.fr/fr', 'https://www.bison-fute.gouv.fr/'], kosher: [{ url: 'https://www.consistoire.org/', name: 'הקונסיסטואר של פריז' }], data: [{ name: 'DATAtourisme', what: 'מאגר לאומי של אתרי תיירות', docs: 'https://api.datatourisme.fr/v1/docs', key: true }] }),
  C(['United Kingdom', 'UK', 'England', 'Scotland', 'Wales', 'Great Britain'], 'בריטניה', { tourism: 'https://www.visitbritain.com/en', parks: ['https://nationalparks.uk/', 'https://www.nationaltrust.org.uk/', 'https://www.english-heritage.org.uk/'], alerts: ['https://weather.metoffice.gov.uk/warnings-and-advice/uk-warnings', 'https://www.nationalrail.co.uk/disruptions/'], kosher: [{ url: 'https://kosher.org.uk/', name: 'KLBD' }], data: [{ name: 'National Trust open data', what: 'אתרי מורשת וטבע', docs: 'https://uk-nationaltrust.opendata.arcgis.com/', key: false }] }),
  C('Germany', 'גרמניה', { tourism: 'https://www.germany.travel/en/home.html', parks: ['https://nationale-naturlandschaften.de/'], alerts: ['https://www.dwd.de/EN/weather/warnings/warnings_node.html'], kosher: [{ url: 'https://www.ordonline.de/', name: 'ועידת הרבנים האורתודוקסים' }], data: [{ name: 'German National Tourist Board Knowledge Graph', what: 'אתרים, מסלולים ואירועים', docs: 'https://changelog-dzt-kg.readme.io/docs/how-to-access-the-data', key: true }] }),
  C('Spain', 'ספרד', { tourism: 'https://www.spain.info/en/', parks: ['https://www.miteco.gob.es/en/parques-nacionales-oapn/red-parques-nacionales.html'], alerts: ['https://www.aemet.es/en/eltiempo/prediccion/avisos', 'https://www.dgt.es/'], kosher: [{ url: 'https://www.fcje.org/', name: 'פדרציית הקהילות היהודיות' }] }),
  C('Hungary', 'הונגריה', { tourism: 'https://visithungary.com/en', parks: ['https://www.bfnp.hu/en'], alerts: ['https://www.met.hu/en/idojaras/veszelyjelzes/', 'https://www.utinform.hu/en'], kosher: [{ url: 'https://mazsihisz.hu/', name: 'Mazsihisz' }, { url: 'https://zsido.com/', name: 'EMIH (חב״ד)' }] }),
  C(['Czechia', 'Czech Republic'], 'צ׳כיה', { tourism: 'https://www.visitczechia.com/en-us', parks: ['https://www.krnap.cz/en/', 'https://www.npsumava.cz/en/'], alerts: ['https://www.chmi.cz/?l=en'], kosher: [{ url: 'https://www.kehilaprag.cz/en', name: 'הקהילה היהודית בפראג' }, { url: 'https://chabadprague.cz/', name: 'חב״ד פראג' }] }),
  C('Thailand', 'תאילנד', { tourism: 'https://www.thailandtourismdirectory.go.th/en', parks: ['https://www.dnp.go.th/'], alerts: ['https://www.tmd.go.th/en/'], kosher: [{ url: 'https://www.jewishthailand.com/', name: 'חב״ד תאילנד', checked: true }, { url: 'https://www.thaikashrut.com/', name: 'Thai Kashrut Services', checked: true }], data: [{ name: 'TAT Data API', what: 'אטרקציות, פעילויות ומסלולים', docs: 'https://tatdataapi.io/en/documents/api-reference/web-api-v2', key: true }] }),
  C('Romania', 'רומניה', { tourism: 'https://romaniatourism.com/', parks: ['https://www.rosilva.ro/'], alerts: ['https://www.meteoromania.ro/'], kosher: [{ url: 'https://www.jewishfed.ro/', name: 'פדרציית הקהילות היהודיות' }] }),
  C('Bulgaria', 'בולגריה', { tourism: 'https://visitbulgaria.com/', parks: ['https://www.moew.government.bg/en/'], alerts: ['https://weather.bg/'], kosher: [{ url: 'https://shalom.bg/', name: 'ארגון ״שלום״' }] }),
  C('Georgia', 'גאורגיה', { tourism: 'https://georgia.travel/', parks: ['https://apa.gov.ge/en/'], alerts: ['https://meteo.gov.ge/'] }),
  C(['Netherlands', 'The Netherlands', 'Holland'], 'הולנד', { tourism: 'https://www.holland.com/global/tourism', parks: ['https://nationaleparken.nl/nl', 'https://www.natuurmonumenten.nl/'], alerts: ['https://www.knmi.nl/nederland-nu/weer/waarschuwingen'], kosher: [{ url: 'https://www.nik.nl/', name: 'NIK' }] }),
  C('Austria', 'אוסטריה', { tourism: 'https://www.austria.info/en-gb/', parks: ['https://www.nationalparksaustria.at/en/'], alerts: ['https://warnungen.zamg.at/', 'https://www.oeamtc.at/verkehrsservice/'], kosher: [{ url: 'https://www.ikg-wien.at/', name: 'הקהילה היהודית בווינה' }] }),
  C('Poland', 'פולין', { tourism: 'https://www.poland.travel/en/', alerts: ['https://imgw.pl/'], kosher: [{ url: 'https://jewish.org.pl/', name: 'הקהילה היהודית בפולין' }] }),
  C('Portugal', 'פורטוגל', { parks: ['https://www.icnf.pt/', 'https://natural.pt/?locale=en'], alerts: ['https://www.ipma.pt/en/', 'https://prociv.gov.pt/pt/home/'], kosher: [{ url: 'https://www.cilisboa.org/', name: 'קהילת ליסבון' }], data: [{ name: 'Turismo de Portugal open data', what: 'נתוני תיירות', docs: 'https://dadosabertos.turismodeportugal.pt/', key: false }] }),
  C('Switzerland', 'שווייץ', { tourism: 'https://www.myswitzerland.com/en/', parks: ['https://nationalpark.ch/en/'], alerts: ['https://www.meteoswiss.admin.ch/', 'https://www.slf.ch/en/avalanche-bulletin-and-snow-situation/'], kosher: [{ url: 'https://swissjews.ch/en/', name: 'SIG' }, { url: 'https://www.irgz.ch/', name: 'IRGZ ציריך' }], data: [{ name: 'Switzerland Tourism API', what: 'יעדים, אטרקציות ואירועים', docs: 'https://developer.myswitzerland.io/apidocs/', key: true }] }),
  C('Montenegro', 'מונטנגרו', { tourism: 'https://www.montenegro.travel/en', parks: ['https://nparkovi.me/'], alerts: ['https://www.meteo.co.me/'] }),
  C('Albania', 'אלבניה', { tourism: 'https://akt.gov.al/', parks: ['https://akzm.gov.al/'] }),
  C('Serbia', 'סרביה', { tourism: 'https://www.serbia.travel/en/', alerts: ['https://www.hidmet.gov.rs/', 'https://www.amss.org.rs/'] }),
  C('Croatia', 'קרואטיה', { tourism: 'https://croatia.hr/en-gb', parks: ['https://www.parkovihrvatske.hr/'], alerts: ['https://meteo.hr/index.php?lang=en', 'https://www.hak.hr/en/'] }),
  C('Azerbaijan', 'אזרבייג׳ן', { tourism: 'https://azerbaijan.travel/', parks: ['https://eco.gov.az/'] }),
  C('Japan', 'יפן', { tourism: 'https://www.japan.travel/en/', parks: ['https://www.env.go.jp/en/nature/nps/park/'], alerts: ['https://www.jma.go.jp/jma/indexe.html'], kosher: [{ url: 'https://www.chabad.jp/', name: 'חב״ד טוקיו' }] }),
  C(['Vietnam', 'Viet Nam'], 'וייטנאם', { tourism: 'https://vietnam.travel/', alerts: ['https://www.nchmf.gov.vn/kttv/'], kosher: [{ url: 'https://www.jewishvietnam.com/', name: 'חב״ד וייטנאם' }] }),
  C('Sri Lanka', 'סרי לנקה', { tourism: 'https://www.srilanka.travel/', parks: ['https://www.dwc.gov.lk/'], alerts: ['https://meteo.gov.lk/'] }),
  C('India', 'הודו', { tourism: 'https://www.incredibleindia.gov.in/en', parks: ['https://asi.nic.in/'], alerts: ['https://mausam.imd.gov.in/'], kosher: [{ url: 'https://www.chabadindia.org/', name: 'חב״ד הודו' }] }),
  C('Morocco', 'מרוקו', { tourism: 'https://www.visitmorocco.com/en', alerts: ['https://www.marocmeteo.ma/fr'] }),
  C('Egypt', 'מצרים', { tourism: 'https://www.experienceegypt.eg/en', parks: ['https://egymonuments.gov.eg/en'] }),
  C('Jordan', 'ירדן', { tourism: 'https://international.visitjordan.com/', parks: ['https://www.rscn.org.jo/'] }),
  C(['Turkey', 'Türkiye', 'Turkiye'], 'טורקיה', { tourism: 'https://goturkiye.com/', parks: ['https://www.milliparklar.gov.tr/', 'https://muze.gov.tr/'], alerts: ['https://www.mgm.gov.tr/eng/forecast-cities.aspx'], kosher: [{ url: 'https://www.turkyahudileri.com/', name: 'הקהילה היהודית בטורקיה' }] }),
  C('Malta', 'מלטה', { tourism: 'https://www.visitmalta.com/en/', parks: ['https://heritagemalta.mt/'], kosher: [{ url: 'https://www.jewishmalta.com/', name: 'חב״ד מלטה' }] }),
  C('Ireland', 'אירלנד', { tourism: 'https://www.ireland.com/en-us/', parks: ['https://www.nationalparks.ie/', 'https://heritageireland.ie/'], alerts: ['https://www.met.ie/warnings/today'], kosher: [{ url: 'https://www.jewishireland.org/', name: 'הקהילה היהודית באירלנד' }], data: [{ name: 'Fáilte Ireland Open Data', what: 'אטרקציות ופעילויות', docs: 'https://data.gov.ie/dataset/tourism-activities-and-attractions', key: false }] }),
  C('Slovenia', 'סלובניה', { tourism: 'https://www.slovenia.info/en', parks: ['https://www.tnp.si/en/'], alerts: ['https://www.arso.gov.si/en/'] }),
  C('Iceland', 'איסלנד', { tourism: 'https://www.visiticeland.com/', parks: ['https://www.vatnajokulsthjodgardur.is/en'], alerts: ['https://safetravel.is/', 'https://umferdin.is/en', 'https://www.vedur.is/'] }),
  C('Norway', 'נורווגיה', { tourism: 'https://www.visitnorway.com/', parks: ['https://www.norgesnasjonalparker.no/en/'], alerts: ['https://www.varsom.no/en/'], kosher: [{ url: 'https://www.dmt.oslo.no/en/home/', name: 'הקהילה היהודית באוסלו' }] }),
  C('Finland', 'פינלנד', { tourism: 'https://www.visitfinland.com/en/', parks: ['https://www.luontoon.fi/en'], alerts: ['https://en.ilmatieteenlaitos.fi/'], kosher: [{ url: 'https://jchelsinki.fi/', name: 'קהילת הלסינקי' }], data: [{ name: 'Visit Finland DataHub', what: 'מוצרי תיירות', docs: 'https://datahub.visitfinland.com/', key: true }] }),
  C('Denmark', 'דנמרק', { tourism: 'https://www.visitdenmark.com/', alerts: ['https://www.dmi.dk/'], kosher: [{ url: 'https://djs.dk/', name: 'הקהילה היהודית בדנמרק' }] }),
  C('Belgium', 'בלגיה', { tourism: 'https://www.visitflanders.com/en', alerts: ['https://www.meteo.be/en'], kosher: [{ url: 'https://www.machsike-hadass.be/', name: 'מחזיקי הדת, אנטוורפן' }, { url: 'https://www.shomre-hadas.be/', name: 'שומרי הדת, אנטוורפן' }] }),
  C('Canada', 'קנדה', { tourism: 'https://travel.destinationcanada.com/en-us', parks: ['https://parks.canada.ca/'], alerts: ['https://weather.gc.ca/'], kosher: [{ url: 'https://cor.ca/', name: 'COR' }], data: [{ name: 'Parks Canada open data', what: 'נתוני הפארקים הלאומיים', docs: 'https://open.canada.ca/data/en/organization/pc', key: false }] }),
  C('Mexico', 'מקסיקו', { tourism: 'https://visitmexico.com/', parks: ['https://www.gob.mx/conanp', 'https://www.inah.gob.mx/'], kosher: [{ url: 'https://www.kosher.com.mx/', name: 'KMD' }] }),
  C(['Brazil', 'Brasil'], 'ברזיל', { tourism: 'https://visitbrasil.com/en/', parks: ['https://www.gov.br/icmbio/pt-br'], alerts: ['https://portal.inmet.gov.br/'], kosher: [{ url: 'https://www.bdk.com.br/', name: 'BDK' }] }),
  C('Argentina', 'ארגנטינה', { tourism: 'https://www.argentina.travel/en', parks: ['https://www.argentina.gob.ar/parquesnacionales'] }),
  C('Peru', 'פרו', { tourism: 'https://www.peru.travel/', parks: ['https://www.gob.pe/sernanp', 'https://www.machupicchu.gob.pe/', 'https://tuboleto.cultura.pe/'], alerts: ['https://www.gob.pe/senamhi'] }),
  C('Colombia', 'קולומביה', { tourism: 'https://colombia.travel/en', parks: ['https://www.parquesnacionales.gov.co/'], alerts: ['https://www.ideam.gov.co/'] }),
  C('Costa Rica', 'קוסטה ריקה', { tourism: 'https://www.visitcostarica.com/', parks: ['https://www.sinac.go.cr/EN-US/Pages/default.aspx'], alerts: ['https://www.imn.ac.cr/web/imn/inicio'], kosher: [{ url: 'https://www.chabadcostarica.com/', name: 'חב״ד קוסטה ריקה' }] }),
  C('South Africa', 'דרום אפריקה', { tourism: 'https://www.southafrica.net/gl/en', alerts: ['https://www.weathersa.co.za/'], kosher: [{ url: 'https://www.uos.co.za/', name: 'בית הדין של דרום אפריקה' }] }),
  C('Tanzania', 'טנזניה', { tourism: 'https://tanzaniatourism.go.tz/en', parks: ['https://www.tanzaniaparks.go.tz/'], alerts: ['https://www.meteo.go.tz/'], kosher: [{ url: 'https://chabadtanzania.com/en/', name: 'חב״ד טנזניה' }] }),
  C('Australia', 'אוסטרליה', { tourism: 'https://www.australia.com/en', parks: ['https://parksaustralia.gov.au/'], alerts: ['https://www.bom.gov.au/'], kosher: [{ url: 'https://kosher.org.au/', name: 'Kosher Australia' }, { url: 'https://www.ka.org.au/', name: 'NSW Kashrut Authority' }] }),
  C('New Zealand', 'ניו זילנד', { parks: ['https://www.doc.govt.nz/'], alerts: ['https://www.metservice.com/warnings/home', 'https://www.journeys.nzta.govt.nz/journey-planner'], data: [{ name: 'DOC API', what: 'שבילים, בקתות והתראות', docs: 'https://api.doc.govt.nz/', key: true }] }),
  C(['South Korea', 'Korea', 'Republic of Korea'], 'דרום קוריאה', { tourism: 'https://english.visitkorea.or.kr/', parks: ['https://www.knps.or.kr/'], alerts: ['https://www.weather.go.kr/w/index.do?lang=en'], data: [{ name: 'TourAPI', what: 'אתרי תיירות', docs: 'https://www.data.go.kr/data/15101753/openapi.do', key: true }] }),
  C('Singapore', 'סינגפור', { tourism: 'https://www.visitsingapore.com/', parks: ['https://www.nparks.gov.sg/'], alerts: ['https://www.nea.gov.sg/service-and-information/weather'], kosher: [{ url: 'https://singaporejews.com/', name: 'הקהילה היהודית בסינגפור' }] }),
  C('Philippines', 'הפיליפינים', { tourism: 'https://philippines.travel/', alerts: ['https://www.pagasa.dost.gov.ph/'] }),
  C('Nepal', 'נפאל', { tourism: 'https://ntb.gov.np/', parks: ['https://dnpwc.gov.np/en/'], alerts: ['https://www.dhm.gov.np/'], kosher: [{ url: 'https://chabadnepal.com/', name: 'חב״ד נפאל' }] }),
  C('Seychelles', 'סיישל', { tourism: 'https://www.seychelles.com/', parks: ['https://www.spga.gov.sc/'] }),
];

/** "Yosemite Valley, California, United States" -> the entry of the United States. */
export function sourcesOfArea(searchArea: string | null | undefined): CountrySources | null {
  const last = searchArea?.split(',').pop()?.trim().toLowerCase();
  return last ? (COUNTRY_SOURCES.find((c) => c.names.includes(last)) ?? null) : null;
}

/** The countries a trip passes through that have an entry, in the order of the trip. */
export function tripSources(trip: Trip): CountrySources[] {
  const found: CountrySources[] = [];
  for (const area of [...trip.days.map((d) => d.base?.searchArea), trip.arrival?.searchArea, trip.departure?.searchArea]) {
    const c = sourcesOfArea(area);
    if (c && !found.includes(c)) found.push(c);
  }
  return found;
}

/** "https://www.nps.gov/yell/x.htm" -> "nps.gov". */
export const siteOf = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};

/** The sites of a country that count as official when a fact is looked up: tourism, parks and alerts. */
export const officialSites = (c: CountrySources): string[] => [...new Set([c.tourism, ...(c.parks ?? []), ...(c.alerts ?? [])].filter((u): u is string => !!u).map(siteOf).filter(Boolean))];

/** Is this address on one of these sites (or on a part of one)? */
export const onSites = (url: string, sites: string[]): boolean => {
  const host = siteOf(url.includes('://') ? url : `https://${url}`);
  return !!host && sites.some((s) => host === s || host.endsWith(`.${s}`));
};
