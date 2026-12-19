import type { Trip } from './types';

/**
 * Emergency numbers and Israeli missions of the countries people travel to most.
 * Numbers: Wikipedia's list of emergency telephone numbers; missions: its list of Israel's diplomatic missions,
 * with the official page of each. Both read in December 2026. A number can change, so the page that shows them says to check.
 * Phones of the missions: the "Contact us" page of each on embassies.gov.il, read on 17 December 2026.
 */
export interface Country {
  name: string;
  /** One number for everything. */
  all?: string;
  police?: string;
  ambulance?: string;
  fire?: string;
  /** Another number worth knowing there. */
  more?: string;
  /** The city of the Israeli embassy, or null where there is none. */
  embassy: string | null;
  /** Its page on embassies.gov.il. */
  page?: string;
}

export interface Phones {
  /** The switchboard, in office hours. */
  main?: string;
  /** The number the embassy itself gives for emergencies. */
  urgent?: string;
  /** What its page says about that number: an extension, WhatsApp, hours. */
  note?: string;
}

const C = (name: string, numbers: Omit<Country, 'name' | 'embassy' | 'page'>, embassy: string | null = null, page?: string): Country => ({ name, ...numbers, embassy, page });
const N = (police: string, ambulance: string, fire: string, all?: string, more?: string) => ({ police, ambulance, fire, all, more });
const A = (all: string, more?: string) => ({ all, more });

const COUNTRIES: Record<string, Country> = {
  israel: C('ישראל', N('100', '101', '102', '112')),
  austria: C('אוסטריה', N('133', '144', '122', '112', 'חילוץ בהרים: 140'), 'וינה', 'austria'),
  hungary: C('הונגריה', N('107', '104', '105', '112'), 'בודפשט', 'hungary'),
  slovakia: C('סלובקיה', N('158', '155', '150', '112'), 'ברטיסלבה', 'slovakia'),
  'czech republic': C('צ׳כיה', N('158', '155', '150', '112', 'חילוץ בהרים: 1210'), 'פראג', 'czechrepublic'),
  italy: C('איטליה', N('113', '118', '115', '112', 'משמר החופים: 1530'), 'רומא', 'italy'),
  greece: C('יוון', N('100', '166', '199', '112', 'משמר החופים: 108'), 'אתונה', 'greece'),
  cyprus: C('קפריסין', A('112', 'עובד גם 199'), 'ניקוסיה', 'cyprus'),
  france: C('צרפת', N('17', '15', '18', '112', 'חילוץ בים: 196'), 'פריז', 'france'),
  spain: C('ספרד', A('112', 'המשטרה הלאומית: 091'), 'מדריד', 'spain'),
  portugal: C('פורטוגל', A('112'), 'ליסבון', 'portugal'),
  germany: C('גרמניה', N('110', '112', '112', '112'), 'ברלין', 'berlin'),
  switzerland: C('שווייץ', N('117', '144', '118', undefined, 'חילוץ אווירי (Rega): 1414'), 'ברן', 'switzerland'),
  netherlands: C('הולנד', A('112'), 'האג', 'netherlands'),
  belgium: C('בלגיה', N('101', '112', '112', '112'), 'בריסל', 'belgium'),
  luxembourg: C('לוקסמבורג', A('112', 'משטרה: 113')),
  'united kingdom': C('בריטניה', A('999', 'עובד גם 112. ייעוץ רפואי לא דחוף: 111'), 'לונדון', 'england'),
  ireland: C('אירלנד', A('112', 'עובד גם 999')),
  iceland: C('איסלנד', A('112')),
  norway: C('נורווגיה', N('112', '113', '110', undefined, 'חירום בים: 120'), 'אוסלו', 'norway'),
  sweden: C('שוודיה', A('112'), 'סטוקהולם', 'sweden'),
  denmark: C('דנמרק', A('112'), 'קופנהגן', 'denmark'),
  finland: C('פינלנד', A('112'), 'הלסינקי', 'finland'),
  estonia: C('אסטוניה', A('112'), 'טאלין', 'estonia'),
  latvia: C('לטביה', A('112'), 'ריגה', 'riga'),
  lithuania: C('ליטא', A('112'), 'וילנה', 'lithuania'),
  poland: C('פולין', N('997', '999', '998', '112', 'חילוץ בים ובהרים: 985'), 'ורשה', 'poland'),
  slovenia: C('סלובניה', N('113', '112', '112'), 'לובליאנה'),
  croatia: C('קרואטיה', N('192', '194', '193', '112', 'חילוץ בים: 195'), 'זאגרב', 'croatia'),
  montenegro: C('מונטנגרו', N('122', '124', '123', '112')),
  serbia: C('סרביה', N('192', '194', '193'), 'בלגרד', 'serbia'),
  'bosnia and herzegovina': C('בוסניה והרצגובינה', N('122', '124', '123')),
  albania: C('אלבניה', N('129', '127', '128'), 'טירנה', 'albania'),
  'north macedonia': C('צפון מקדוניה', N('192', '194', '193', '112')),
  bulgaria: C('בולגריה', N('166', '150', '160', '112'), 'סופיה', 'bulgaria'),
  romania: C('רומניה', A('112'), 'בוקרשט', 'romania'),
  moldova: C('מולדובה', A('112'), 'קישינב', 'kishinev'),
  malta: C('מלטה', A('112')),
  turkey: C('טורקיה', A('112'), 'אנקרה', 'ankara'),
  georgia: C('גאורגיה', A('112'), 'טביליסי', 'georgia'),
  armenia: C('ארמניה', N('102', '103', '101', '112')),
  azerbaijan: C('אזרבייג׳ן', N('102', '103', '101', '112'), 'באקו', 'azerbaijan'),
  'united states': C('ארצות הברית', A('911'), 'וושינגטון', 'usa'),
  canada: C('קנדה', A('911'), 'אוטווה', 'canada'),
  mexico: C('מקסיקו', A('911'), 'מקסיקו סיטי', 'mexico'),
  'costa rica': C('קוסטה ריקה', A('911'), 'סן חוסה', 'costarica'),
  panama: C('פנמה', A('911'), 'פנמה סיטי', 'panama'),
  cuba: C('קובה', N('106', '104', '105')),
  'dominican republic': C('הרפובליקה הדומיניקנית', A('911'), 'סנטו דומינגו', 'dominican-republic'),
  brazil: C('ברזיל', N('190', '192', '193'), 'ברזיליה', 'brazil'),
  argentina: C('ארגנטינה', N('101', '107', '100', '911'), 'בואנוס איירס', 'argentina'),
  chile: C('צ׳ילה', N('133', '131', '132'), 'סנטיאגו', 'chile'),
  peru: C('פרו', N('105', '106', '116', '911'), 'לימה', 'peru'),
  colombia: C('קולומביה', N('112', '125', '119', '123'), 'בוגוטה', 'colombia'),
  ecuador: C('אקוודור', A('911'), 'קיטו', 'ecuador'),
  bolivia: C('בוליביה', N('110', '118', '119', '911')),
  uruguay: C('אורוגוואי', A('911'), 'מונטווידאו', 'uruguay'),
  thailand: C('תאילנד', N('191', '1669', '199', undefined, 'משטרת התיירות: 1155'), 'בנגקוק', 'thailand'),
  vietnam: C('וייטנאם', N('113', '115', '114'), 'האנוי', 'vietnam'),
  cambodia: C('קמבודיה', N('117', '119', '118')),
  laos: C('לאוס', N('191', '195', '190')),
  japan: C('יפן', N('110', '119', '119', undefined, 'משמר החופים: 118'), 'טוקיו', 'japan'),
  'south korea': C('דרום קוריאה', N('112', '119', '119', undefined, 'קו לתיירים: 1330'), 'סיאול', 'seoul'),
  china: C('סין', N('110', '120', '119'), 'בייג׳ין', 'beijing'),
  'hong kong': C('הונג קונג', A('999')),
  taiwan: C('טאיוואן', N('110', '119', '119')),
  singapore: C('סינגפור', N('999', '995', '995'), 'סינגפור', 'singapore'),
  malaysia: C('מלזיה', A('999', 'מטלפון נייד: 112')),
  indonesia: C('אינדונזיה', A('112', 'משטרה: 110')),
  philippines: C('הפיליפינים', A('911'), 'מנילה', 'philippines'),
  india: C('הודו', N('100', '108', '101', '112', 'קו לתיירים: 1363'), 'ניו דלהי', 'india'),
  nepal: C('נפאל', N('100', '102', '101', undefined, 'מטלפון נייד: 112'), 'קטמנדו', 'nepal'),
  'sri lanka': C('סרי לנקה', N('119', '110', '110')),
  maldives: C('האיים המלדיביים', N('119', '100', '118', '911')),
  'united arab emirates': C('איחוד האמירויות', N('999', '998', '997', undefined, 'משמר החופים: 996'), 'אבו דאבי', 'united-arab-emirates'),
  bahrain: C('בחריין', A('999'), 'מנאמה'),
  jordan: C('ירדן', A('911'), 'עמאן', 'jordan'),
  egypt: C('מצרים', N('122', '123', '180', undefined, 'משטרת התיירות: 126'), 'קהיר', 'egypt'),
  morocco: C('מרוקו', N('19', '15', '15', undefined, 'הז׳נדרמריה: 177'), 'רבאט', 'morocco'),
  kazakhstan: C('קזחסטן', N('102', '103', '101', '112'), 'אסטנה', 'kazakhstan'),
  uzbekistan: C('אוזבקיסטן', N('102', '103', '101'), 'טשקנט', 'uzbekistan'),
  kyrgyzstan: C('קירגיזסטן', A('112')),
  mongolia: C('מונגוליה', N('102', '103', '101', '105')),
  'south africa': C('דרום אפריקה', N('10111', '10177', '10177', undefined, 'מטלפון נייד: 112'), 'פרטוריה', 'southafrica'),
  kenya: C('קניה', A('999', 'עובד גם 112'), 'ניירובי', 'kenya'),
  tanzania: C('טנזניה', N('112', '115', '114')),
  ethiopia: C('אתיופיה', N('991', '907', '939', '911'), 'אדיס אבבה', 'ethiopia'),
  botswana: C('בוטסואנה', N('999', '997', '998')),
  rwanda: C('רואנדה', N('112', '912', '112'), 'קיגאלי', 'rwanda'),
  mauritius: C('מאוריציוס', N('112', '114', '115')),
  seychelles: C('סיישל', A('999', 'עובד גם 112')),
  australia: C('אוסטרליה', A('000'), 'קנברה', 'australia'),
  'new zealand': C('ניו זילנד', A('111'), 'ולינגטון', 'wellington'),
};

/** Where to turn there when it hurts but nobody is in danger. */
export interface Care {
  number?: string;
  text: string;
}

/**
 * By country, only where an official or a tourism source confirmed it in December 2026
 * (national health sites, europa.eu, visitgreece.gr, japan.travel, gov.uk travel advice). Everyone else gets the general line.
 */
const CARE: Record<string, Care> = {
  ישראל: { text: 'המוקד הטלפוני של קופת החולים, או מוקד רפואה דחופה פתוח בלילה ובשבת.' },
  אוסטריה: { number: '1450', text: 'ייעוץ רפואי בטלפון, 24 שעות. אומרים לאן לפנות. ייתכן שיענו רק בגרמנית.' },
  הונגריה: { number: '1830', text: 'רופא תורן בערב, בלילה ובסופי שבוע. ביום פונים למרפאה.' },
  גרמניה: { number: '116117', text: 'רופא תורן בלילות, בסופי שבוע ובחגים. ביום פונים למרפאה.' },
  איטליה: { number: '116117', text: 'רופא תורן. באזורי נופש מחפשים בעונה גם Guardia Medica Turistica.' },
  יוון: { number: '1016', text: 'SOS Doctors: רופא פרטי שמגיע למלון, בתשלום.' },
  בריטניה: { number: '111', text: 'ייעוץ רפואי של NHS, 24 שעות. אומרים לאן לפנות.' },
  שוודיה: { number: '1177', text: 'ייעוץ רפואי בטלפון. אומרים לאן לפנות.' },
  פינלנד: { number: '116117', text: 'קו הרופא התורן. מתקשרים לפני שמגיעים למיון.' },
  בלגיה: { number: '1733', text: 'רופא תורן בלילות ובסופי שבוע.' },
  פורטוגל: { number: '808 24 24 24', text: 'SNS 24: ייעוץ רפואי בטלפון. אומרים לאן לפנות.' },
  פולין: { number: '800 190 590', text: 'קו מידע למטופלים, 24 שעות. אומרים איפה יש מרפאה פתוחה.' },
  איסלנד: { number: '1700', text: 'ייעוץ רפואי בטלפון, 24 שעות.' },
  הולנד: { text: 'בערב ובסוף שבוע מחפשים Huisartsenspoedpost ומתקשרים לפני שמגיעים.' },
  אירלנד: { text: 'לשבר או לחתך מחפשים Injury Unit, ולרופא בערב GP out of hours.' },
  'ארצות הברית': { text: 'מרפאת Urgent Care ולא מיון (ER): זול ומהיר בהרבה. גם נסיעה באמבולנס עולה מאות דולרים ויותר.' },
  קנדה: { number: '811', text: 'ייעוץ של אחות בטלפון, ברוב המחוזות.' },
  אוסטרליה: { number: '1800 022 222', text: 'healthdirect: ייעוץ של אחות בטלפון, 24 שעות.' },
  יפן: { number: '050-3816-2787', text: 'קו החירום לתיירים, 24 שעות, באנגלית. עוזרים למצוא מרפאה.' },
  מקסיקו: { text: 'בית חולים פרטי. הרבה מהם גובים מראש, ואת ההחזר מבקשים מהביטוח עם הקבלות.' },
  גאורגיה: { text: 'מחוץ לטביליסי הטיפול מוגבל. מתקשרים מוקדם למוקד הביטוח שיפנה למקום טוב.' },
  נפאל: { text: 'מחוץ לקטמנדו ולפוקרה הטיפול מוגבל, ופינוי במסוק עלול להתעכב. מתקשרים מוקדם למוקד הביטוח.' },
  תאילנד: { text: 'בית חולים פרטי. לעיתים מבקשים פיקדון מראש, ולכן קודם מתקשרים למוקד הביטוח.' },
};
export const careIn = (c: Country): Care => CARE[c.name] ?? { text: 'בית מרקחת או מרפאה. המלון ומוקד הביטוח יודעים להפנות לרופא.' };
/** What to dial there when a life is in danger. */
export const lifeLine = (c: Country) => c.all ?? c.ambulance ?? null;

const P = (main?: string, urgent?: string, note?: string): Phones => ({ main, urgent, note });

/** By the page of the mission. Where the page gives one number for both, it appears twice. */
const PHONES: Record<string, Phones> = {
  austria: P('+43 1 476 46587', '+43 676 367 2304'),
  hungary: P('+36 1 392 6200', '+36 30 454 2779'),
  slovakia: P('+421 2 6829 8500', '+421 2 6829 8500', 'שלוחה 1'),
  czechrepublic: P('+420 233 097 500', '+420 233 097 532', 'מחוץ לשעות העבודה'),
  italy: P('+39 06 3619 8500', '+39 340 058 0062'),
  greece: P('+30 210 670 5500', '+30 694 427 1668', 'גם ווטסאפ'),
  cyprus: P('+357 22 369 500', '+357 22 369 500'),
  france: P('+33 1 40 76 55 00', '+33 6 59 44 44 61', '17:30 עד 09:00'),
  spain: P('+34 91 782 9500', '+34 636 713 000', 'מחוץ לשעות העבודה, גם ווטסאפ'),
  portugal: P('+351 210 455 500', '+351 934 158 450', 'גם ווטסאפ'),
  berlin: P('+49 30 8904 5500', '+49 30 8904 5203'),
  switzerland: P('+41 31 356 3500', '+41 31 356 3500'),
  netherlands: P('+31 70 376 0500', '+31 6 3413 8229', 'גם ווטסאפ'),
  belgium: P('+32 2 373 5500', '+32 496 52 52 32', 'לילות, סופי שבוע וחגים'),
  england: P('+44 20 7957 9500', '+44 7511 223617', 'בהודעת ווטסאפ, 24 שעות'),
  norway: P('+47 21 01 95 00', '+47 96 60 79 77'),
  sweden: P('+46 8 528 06 500', '+46 8 528 06 631'),
  denmark: P('+45 88 18 55 00', '+45 21 24 64 08', 'מחוץ לשעות העבודה'),
  finland: P('+358 9 6812 0225', '+358 45 2037 282', 'מחוץ לשעות העבודה'),
  estonia: P('+372 625 8500', '+372 527 7285', 'גם ווטסאפ'),
  riga: P('+371 6763 5500', '+371 2955 5050'),
  lithuania: P('+370 5 250 2500', '+370 671 84720'),
  poland: P('+48 22 597 0502', '+48 453 573 971'),
  croatia: P('+385 1 6169 500', '+385 99 2323 001'),
  serbia: P('+381 11 364 3500', '+381 11 364 3500'),
  albania: P('+972 74 728 7023', '+355 69 606 5991'),
  bulgaria: P('+359 2 903 3500', '+359 2 903 3500'),
  romania: P('+40 21 302 8500', '+40 21 302 8500', 'כשהשגרירות סגורה: שלוחה 1'),
  kishinev: P('+373 22 026 500', '+373 61 211 116'),
  ankara: P(undefined, '+90 532 305 9788'),
  georgia: P('+995 32 255 6500', '+995 32 255 6500'),
  azerbaijan: P('+994 12 489 4500', '+994 50 289 9613'),
  usa: P('+1 202 364 5500', '+1 202 531 9600'),
  canada: P('+1 613 750 7500', '+1 343 998 6202', 'כשהשגרירות סגורה, משאירים הודעה'),
  mexico: P('+52 55 5201 1500', '+52 56 1001 4764'),
  costarica: P('+506 2221 6444', '+506 7181 0960', 'מחוץ לשעות העבודה, סכנת חיים'),
  panama: P('+507 208 4700', '+507 208 4700', 'שלוחה 5'),
  'dominican-republic': P('+1 809 920 1500', '+1 849 585 0661', 'גם ווטסאפ'),
  brazil: P('+55 61 2105 0500', '+55 61 99697 4271', 'גם ווטסאפ'),
  argentina: P('+54 11 3724 4500', '+54 9 11 3950 1427'),
  chile: P('+56 2 2750 0500', '+56 9 3244 4276'),
  peru: P('+51 1 418 0500', '+51 920 120 114', 'מחוץ לשעות העבודה'),
  colombia: P('+57 601 327 7519', '+57 321 923 8787', '24 שעות, גם ווטסאפ'),
  ecuador: P('+593 2 397 1500', '+593 2 397 1500'),
  uruguay: P('+598 2628 8733', '+598 91 593 140'),
  thailand: P('+66 2 204 9200', '+66 2 204 9290'),
  vietnam: P('+84 24 3718 7500', '+84 90 349 8685'),
  japan: P('+81 3 3264 0911'),
  seoul: P('+82 2 3210 8500'),
  beijing: P(undefined, '+86 186 0025 4763'),
  singapore: P('+65 6834 9200', '+65 6834 9200', 'שלוחה 1'),
  philippines: P('+63 2 8883 9500', '+63 962 587 7661'),
  india: P('+91 11 3041 4500', '+91 98103 68926'),
  nepal: P('+977 1 429 0500', '+977 1 443 3966'),
  'united-arab-emirates': P('+971 52 480 2591', '+971 52 480 2591'),
  jordan: P('+962 6 550 3500', '+962 77 672 7193'),
  egypt: P('+20 2 2359 7304'),
  kazakhstan: P('+7 7172 703 400', '+7 701 767 4925'),
  uzbekistan: P('+998 78 140 7500'),
  southafrica: P('+27 12 470 3510', '+27 72 628 7340'),
  kenya: P('+254 20 492 7500', '+254 110 150 031'),
  ethiopia: P('+251 116 195 500', '+251 116 195 500', 'מחוץ לשעות העבודה: שלוחה 1'),
  rwanda: P('+250 252 555 500', '+250 796 375 291'),
  australia: P('+61 2 6215 4500', '+61 457 851 561', 'מחוץ לשעות העבודה'),
  wellington: P('+64 4 439 9500', '+64 22 094 8877'),
};

const ALSO: Record<string, string> = {
  czechia: 'czech republic',
  uk: 'united kingdom',
  'great britain': 'united kingdom',
  england: 'united kingdom',
  scotland: 'united kingdom',
  wales: 'united kingdom',
  'northern ireland': 'united kingdom',
  usa: 'united states',
  us: 'united states',
  'united states of america': 'united states',
  türkiye: 'turkey',
  turkiye: 'turkey',
  uae: 'united arab emirates',
  'the netherlands': 'netherlands',
  holland: 'netherlands',
  'republic of korea': 'south korea',
  bosnia: 'bosnia and herzegovina',
  macedonia: 'north macedonia',
  'viet nam': 'vietnam',
};

const BY_NAME = new Map(Object.values(COUNTRIES).map((c) => [c.name, c]));

/** The country an address ends with: "Lake Como, Italy". */
function countryOf(address: string | null | undefined): Country | null {
  const last = (address ?? '').split(',').pop()!.trim();
  const key = last.toLowerCase();
  return COUNTRIES[ALSO[key] ?? key] ?? BY_NAME.get(last) ?? null;
}

/** The countries of the trip, in the order it comes to them. */
export function tripCountries(trip: Trip): Country[] {
  const addresses = [
    ...trip.days.flatMap((d) => [d.base?.searchArea, ...d.stops.map((id) => trip.places[id]?.area)]),
    trip.arrival?.searchArea,
    trip.departure?.searchArea,
    trip.destination,
  ];
  return [...new Set(addresses.map(countryOf).filter((c): c is Country => Boolean(c)))];
}

/** Israel's Foreign Ministry, around the clock: for Israelis in trouble abroad who cannot reach the embassy. */
export const SITUATION_ROOM = '+972-2-530-3155';
export const SITUATION_WHATSAPP = '+972-50-507-3969';
export const missionPhones = (c: Country): Phones => (c.page && PHONES[c.page]) || {};
export const missionUrl = (c: Country) => (c.page ? `https://embassies.gov.il/${c.page}/en` : null);
