/**
 * Main airports people fly to: code, English name, Hebrew names (separated by |), position.
 * Built in, so the codes the flight sites want and the airport's point on the map need no lookup.
 * Not complete: an airport that is missing is found on the map by its name, and its code can be typed.
 */
export interface Airport {
  code: string;
  name: string;
  he: string;
  lat: number;
  lng: number;
}

const RAW: [string, string, string, number, number][] = [
  // Israel
  ['TLV', 'Tel Aviv Ben Gurion', 'תל אביב|נתב"ג|בן גוריון|ישראל', 32.011, 34.887],
  ['ETH', 'Eilat Ramon', 'אילת|רמון', 29.723, 35.012],
  ['HFA', 'Haifa', 'חיפה', 32.809, 35.043],
  // Central Europe
  ['BUD', 'Budapest', 'בודפשט|הונגריה', 47.437, 19.256],
  ['VIE', 'Vienna', 'וינה|אוסטריה', 48.111, 16.569],
  ['BTS', 'Bratislava', 'ברטיסלבה|סלובקיה', 48.17, 17.213],
  ['PRG', 'Prague', 'פראג|צ׳כיה|צכיה', 50.101, 14.26],
  ['WAW', 'Warsaw Chopin', 'ורשה|פולין', 52.166, 20.967],
  ['KRK', 'Krakow', 'קרקוב', 50.078, 19.785],
  ['GDN', 'Gdansk', 'גדנסק', 54.378, 18.467],
  ['BER', 'Berlin Brandenburg', 'ברלין|גרמניה', 52.362, 13.501],
  ['MUC', 'Munich', 'מינכן', 48.354, 11.786],
  ['FRA', 'Frankfurt', 'פרנקפורט', 50.038, 8.562],
  ['HAM', 'Hamburg', 'המבורג', 53.63, 9.988],
  ['DUS', 'Dusseldorf', 'דיסלדורף', 51.289, 6.767],
  ['ZRH', 'Zurich', 'ציריך|שוויץ', 47.458, 8.548],
  ['GVA', 'Geneva', 'ז׳נבה|ג׳נבה', 46.238, 6.109],
  ['SZG', 'Salzburg', 'זלצבורג', 47.794, 13.004],
  ['INN', 'Innsbruck', 'אינסברוק', 47.26, 11.344],
  // Western Europe and the British Isles
  ['CDG', 'Paris Charles de Gaulle', 'פריז|שארל דה גול|צרפת', 49.01, 2.55],
  ['ORY', 'Paris Orly', 'פריז אורלי|אורלי', 48.723, 2.379],
  ['NCE', 'Nice', 'ניס', 43.665, 7.215],
  ['LYS', 'Lyon', 'ליון', 45.726, 5.091],
  ['MRS', 'Marseille', 'מרסיי', 43.436, 5.215],
  ['AMS', 'Amsterdam Schiphol', 'אמסטרדם|הולנד', 52.309, 4.764],
  ['BRU', 'Brussels', 'בריסל|בלגיה', 50.901, 4.484],
  ['LUX', 'Luxembourg', 'לוקסמבורג', 49.627, 6.212],
  ['LHR', 'London Heathrow', 'לונדון היתרו|היתרו|לונדון', 51.47, -0.454],
  ['LGW', 'London Gatwick', 'לונדון גטוויק|גטוויק', 51.148, -0.19],
  ['STN', 'London Stansted', 'לונדון סטנסטד|סטנסטד', 51.885, 0.235],
  ['LTN', 'London Luton', 'לונדון לוטון|לוטון', 51.875, -0.368],
  ['MAN', 'Manchester', 'מנצ׳סטר', 53.354, -2.275],
  ['EDI', 'Edinburgh', 'אדינבורו|סקוטלנד', 55.95, -3.373],
  ['DUB', 'Dublin', 'דבלין|אירלנד', 53.421, -6.27],
  // Southern Europe
  ['FCO', 'Rome Fiumicino', 'רומא|פיומיצ׳ינו|איטליה', 41.8, 12.239],
  ['CIA', 'Rome Ciampino', 'רומא צ׳מפינו|צ׳מפינו', 41.799, 12.595],
  ['MXP', 'Milan Malpensa', 'מילאנו|מלפנסה', 45.63, 8.723],
  ['LIN', 'Milan Linate', 'מילאנו לינאטה|לינאטה', 45.445, 9.277],
  ['BGY', 'Milan Bergamo', 'ברגמו', 45.674, 9.704],
  ['VCE', 'Venice Marco Polo', 'ונציה', 45.505, 12.352],
  ['NAP', 'Naples', 'נאפולי', 40.886, 14.291],
  ['BLQ', 'Bologna', 'בולוניה', 44.535, 11.289],
  ['PSA', 'Pisa', 'פיזה', 43.684, 10.395],
  ['FLR', 'Florence', 'פירנצה', 43.81, 11.205],
  ['BCN', 'Barcelona', 'ברצלונה|ספרד', 41.297, 2.078],
  ['MAD', 'Madrid', 'מדריד', 40.472, -3.561],
  ['VLC', 'Valencia', 'ולנסיה', 39.489, -0.482],
  ['AGP', 'Malaga', 'מלגה', 36.675, -4.499],
  ['PMI', 'Palma de Mallorca', 'פלמה|מיורקה', 39.55, 2.739],
  ['LIS', 'Lisbon', 'ליסבון|פורטוגל', 38.774, -9.134],
  ['OPO', 'Porto', 'פורטו', 41.248, -8.681],
  ['FAO', 'Faro', 'פארו|אלגרבה', 37.017, -7.966],
  ['ATH', 'Athens', 'אתונה|יוון', 37.936, 23.944],
  ['SKG', 'Thessaloniki', 'סלוניקי', 40.52, 22.971],
  ['HER', 'Heraklion Crete', 'הרקליון|כרתים', 35.34, 25.18],
  ['RHO', 'Rhodes', 'רודוס', 36.405, 28.086],
  ['LCA', 'Larnaca', 'לרנקה|קפריסין', 34.875, 33.625],
  ['PFO', 'Paphos', 'פפוס', 34.718, 32.486],
  ['MLA', 'Malta', 'מלטה', 35.857, 14.477],
  // Balkans, Eastern Europe, Caucasus, Baltics
  ['IST', 'Istanbul', 'איסטנבול|טורקיה', 41.275, 28.752],
  ['SAW', 'Istanbul Sabiha Gokcen', 'איסטנבול סבחה|סבחה גוקצ׳ן', 40.898, 29.309],
  ['AYT', 'Antalya', 'אנטליה', 36.899, 30.8],
  ['SOF', 'Sofia', 'סופיה|בולגריה', 42.695, 23.406],
  ['OTP', 'Bucharest Otopeni', 'בוקרשט|רומניה', 44.572, 26.102],
  ['BEG', 'Belgrade', 'בלגרד|סרביה', 44.818, 20.309],
  ['ZAG', 'Zagreb', 'זאגרב|קרואטיה', 45.743, 16.069],
  ['SPU', 'Split', 'ספליט', 43.539, 16.298],
  ['DBV', 'Dubrovnik', 'דוברובניק', 42.561, 18.268],
  ['LJU', 'Ljubljana', 'לובליאנה|סלובניה', 46.224, 14.457],
  ['TBS', 'Tbilisi', 'תבליסי|טביליסי|גאורגיה|גרוזיה', 41.669, 44.955],
  ['KUT', 'Kutaisi', 'קוטאיסי', 42.177, 42.482],
  ['BUS', 'Batumi', 'בטומי', 41.61, 41.6],
  ['EVN', 'Yerevan', 'ירוואן|ארמניה', 40.147, 44.396],
  ['RIX', 'Riga', 'ריגה|לטביה', 56.924, 23.971],
  ['VNO', 'Vilnius', 'וילנה|ליטא', 54.634, 25.286],
  ['TLL', 'Tallinn', 'טאלין|אסטוניה', 59.413, 24.833],
  // Northern Europe
  ['CPH', 'Copenhagen', 'קופנהגן|דנמרק', 55.618, 12.656],
  ['ARN', 'Stockholm Arlanda', 'שטוקהולם|סטוקהולם|שוודיה', 59.652, 17.919],
  ['OSL', 'Oslo', 'אוסלו|נורווגיה', 60.194, 11.1],
  ['HEL', 'Helsinki', 'הלסינקי|פינלנד', 60.317, 24.963],
  ['KEF', 'Reykjavik Keflavik', 'רייקיאוויק|קפלאביק|איסלנד', 63.985, -22.606],
  // North Africa and Middle East
  ['CAI', 'Cairo', 'קהיר|מצרים', 30.122, 31.406],
  ['SSH', 'Sharm el-Sheikh', 'שארם א-שייח׳|שארם', 27.977, 34.395],
  ['CMN', 'Casablanca', 'קזבלנקה|מרוקו', 33.367, -7.59],
  ['RAK', 'Marrakesh', 'מרקש', 31.607, -8.036],
  ['TUN', 'Tunis', 'תוניס', 36.851, 10.227],
  ['AMM', 'Amman', 'עמאן|ירדן', 31.723, 35.993],
  ['AQJ', 'Aqaba', 'עקבה', 29.612, 35.018],
  ['DXB', 'Dubai', 'דובאי|איחוד האמירויות', 25.253, 55.366],
  ['AUH', 'Abu Dhabi', 'אבו דאבי', 24.433, 54.651],
  ['DOH', 'Doha', 'דוחה|קטאר', 25.273, 51.608],
  // Asia and Oceania
  ['BKK', 'Bangkok Suvarnabhumi', 'בנגקוק|תאילנד', 13.69, 100.75],
  ['HKT', 'Phuket', 'פוקט', 8.113, 98.317],
  ['DEL', 'Delhi', 'דלהי|הודו', 28.556, 77.1],
  ['BOM', 'Mumbai', 'מומבאי', 19.089, 72.868],
  ['GOI', 'Goa', 'גואה', 15.38, 73.831],
  ['CMB', 'Colombo', 'קולומבו|סרי לנקה', 7.18, 79.884],
  ['KTM', 'Kathmandu', 'קטמנדו|נפאל', 27.696, 85.359],
  ['MLE', 'Male', 'מלדיביים|מאלה', 4.19, 73.529],
  ['SIN', 'Singapore', 'סינגפור', 1.359, 103.989],
  ['KUL', 'Kuala Lumpur', 'קואלה למפור|מלזיה', 2.746, 101.71],
  ['DPS', 'Bali Denpasar', 'באלי|דנפסר', -8.748, 115.167],
  ['HKG', 'Hong Kong', 'הונג קונג', 22.309, 113.915],
  ['TPE', 'Taipei', 'טאיפיי|טייוואן', 25.078, 121.233],
  ['PEK', 'Beijing Capital', 'בייג׳ינג|פקין|סין', 40.08, 116.585],
  ['PVG', 'Shanghai Pudong', 'שנחאי', 31.144, 121.808],
  ['ICN', 'Seoul Incheon', 'סיאול|דרום קוריאה', 37.469, 126.45],
  ['NRT', 'Tokyo Narita', 'טוקיו נריטה|נריטה|יפן', 35.772, 140.393],
  ['HND', 'Tokyo Haneda', 'טוקיו|האנדה', 35.549, 139.78],
  ['KIX', 'Osaka Kansai', 'אוסקה|קנסאי', 34.427, 135.244],
  ['SYD', 'Sydney', 'סידני|אוסטרליה', -33.946, 151.177],
  ['MEL', 'Melbourne', 'מלבורן', -37.673, 144.843],
  ['AKL', 'Auckland', 'אוקלנד|ניו זילנד', -37.008, 174.792],
  // Americas
  ['JFK', 'New York JFK', 'ניו יורק|ג׳יי אף קיי', 40.641, -73.778],
  ['EWR', 'Newark', 'ניוארק', 40.69, -74.175],
  ['BOS', 'Boston', 'בוסטון', 42.364, -71.005],
  ['IAD', 'Washington Dulles', 'וושינגטון|דאלס', 38.944, -77.456],
  ['MIA', 'Miami', 'מיאמי', 25.796, -80.287],
  ['ORD', 'Chicago O\'Hare', 'שיקגו', 41.979, -87.907],
  ['LAX', 'Los Angeles', 'לוס אנג׳לס', 33.942, -118.408],
  ['SFO', 'San Francisco', 'סן פרנסיסקו', 37.619, -122.375],
  ['YYZ', 'Toronto Pearson', 'טורונטו|קנדה', 43.677, -79.631],
  ['YUL', 'Montreal', 'מונטריאול', 45.47, -73.741],
  ['MEX', 'Mexico City', 'מקסיקו סיטי|מקסיקו', 19.436, -99.072],
  ['CUN', 'Cancun', 'קנקון', 21.037, -86.877],
  ['PTY', 'Panama City', 'פנמה', 9.071, -79.383],
  ['SJO', 'San Jose Costa Rica', 'קוסטה ריקה|סן חוזה', 9.994, -84.209],
  ['LIM', 'Lima', 'לימה|פרו', -12.022, -77.114],
  ['BOG', 'Bogota', 'בוגוטה|קולומביה', 4.702, -74.147],
  ['SCL', 'Santiago', 'סנטיאגו|צ׳ילה', -33.393, -70.786],
  ['EZE', 'Buenos Aires Ezeiza', 'בואנוס איירס|ארגנטינה', -34.822, -58.536],
  ['GRU', 'Sao Paulo Guarulhos', 'סאו פאולו|ברזיל', -23.435, -46.473],
  // Africa
  ['JNB', 'Johannesburg', 'יוהנסבורג|דרום אפריקה', -26.139, 28.246],
  ['CPT', 'Cape Town', 'קייפטאון', -33.969, 18.597],
  ['NBO', 'Nairobi', 'ניירובי|קניה', -1.319, 36.927],
  ['ADD', 'Addis Ababa', 'אדיס אבבה|אתיופיה', 8.978, 38.799],
];

/** Countries: Hebrew and English names, and the airports in them. Typing a country lists all of its airports. */
const COUNTRIES: [string, string[]][] = [
  ['ישראל|israel', ['TLV', 'ETH', 'HFA']], ['הונגריה|hungary', ['BUD']], ['אוסטריה|austria', ['VIE', 'SZG', 'INN']], ['סלובקיה|slovakia', ['BTS']],
  ['צ׳כיה|צכיה|czechia|czech republic', ['PRG']], ['פולין|poland', ['WAW', 'KRK', 'GDN']], ['גרמניה|germany', ['BER', 'MUC', 'FRA', 'HAM', 'DUS']],
  ['שוויץ|switzerland', ['ZRH', 'GVA']], ['צרפת|france', ['CDG', 'ORY', 'NCE', 'LYS', 'MRS']], ['הולנד|netherlands|holland', ['AMS']], ['בלגיה|belgium', ['BRU']],
  ['לוקסמבורג|luxembourg', ['LUX']], ['בריטניה|אנגליה|england|united kingdom|uk|britain|scotland|סקוטלנד', ['LHR', 'LGW', 'STN', 'LTN', 'MAN', 'EDI']], ['אירלנד|ireland', ['DUB']],
  ['איטליה|italy', ['FCO', 'CIA', 'MXP', 'LIN', 'BGY', 'VCE', 'NAP', 'BLQ', 'PSA', 'FLR']], ['ספרד|spain', ['BCN', 'MAD', 'VLC', 'AGP', 'PMI']], ['פורטוגל|portugal', ['LIS', 'OPO', 'FAO']],
  ['יוון|greece', ['ATH', 'SKG', 'HER', 'RHO']], ['קפריסין|cyprus', ['LCA', 'PFO']], ['מלטה|malta', ['MLA']], ['טורקיה|turkey', ['IST', 'SAW', 'AYT']],
  ['בולגריה|bulgaria', ['SOF']], ['רומניה|romania', ['OTP']], ['סרביה|serbia', ['BEG']], ['קרואטיה|croatia', ['ZAG', 'SPU', 'DBV']], ['סלובניה|slovenia', ['LJU']],
  ['גאורגיה|גרוזיה|georgia', ['TBS', 'KUT', 'BUS']], ['ארמניה|armenia', ['EVN']], ['לטביה|latvia', ['RIX']], ['ליטא|lithuania', ['VNO']], ['אסטוניה|estonia', ['TLL']],
  ['דנמרק|denmark', ['CPH']], ['שוודיה|sweden', ['ARN']], ['נורווגיה|norway', ['OSL']], ['פינלנד|finland', ['HEL']], ['איסלנד|iceland', ['KEF']],
  ['מצרים|egypt', ['CAI', 'SSH']], ['מרוקו|morocco', ['CMN', 'RAK']], ['תוניסיה|tunisia', ['TUN']], ['ירדן|jordan', ['AMM', 'AQJ']],
  ['איחוד האמירויות|האמירויות|uae|united arab emirates', ['DXB', 'AUH']], ['קטאר|qatar', ['DOH']], ['תאילנד|thailand', ['BKK', 'HKT']], ['הודו|india', ['DEL', 'BOM', 'GOI']],
  ['סרי לנקה|sri lanka', ['CMB']], ['נפאל|nepal', ['KTM']], ['מלדיביים|maldives', ['MLE']], ['סינגפור|singapore', ['SIN']], ['מלזיה|malaysia', ['KUL']],
  ['אינדונזיה|indonesia', ['DPS']], ['הונג קונג|hong kong', ['HKG']], ['טייוואן|taiwan', ['TPE']], ['סין|china', ['PEK', 'PVG']], ['דרום קוריאה|קוריאה|korea|south korea', ['ICN']],
  ['יפן|japan', ['NRT', 'HND', 'KIX']], ['אוסטרליה|australia', ['SYD', 'MEL']], ['ניו זילנד|new zealand', ['AKL']],
  ['ארצות הברית|ארהב|אמריקה|usa|united states|america', ['JFK', 'EWR', 'BOS', 'IAD', 'MIA', 'ORD', 'LAX', 'SFO']], ['קנדה|canada', ['YYZ', 'YUL']], ['מקסיקו|mexico', ['MEX', 'CUN']],
  ['פנמה|panama', ['PTY']], ['קוסטה ריקה|costa rica', ['SJO']], ['פרו|peru', ['LIM']], ['קולומביה|colombia', ['BOG']], ['צ׳ילה|chile', ['SCL']], ['ארגנטינה|argentina', ['EZE']],
  ['ברזיל|brazil', ['GRU']], ['דרום אפריקה|south africa', ['JNB', 'CPT']], ['קניה|kenya', ['NBO']], ['אתיופיה|ethiopia', ['ADD']],
];

export const AIRPORTS: Airport[] = RAW.map(([code, name, he, lat, lng]) => ({ code, name, he, lat, lng }));

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f"'׳״`]/g, '').toLowerCase().trim();

/** Airports that fit what was typed: a code, a name in Hebrew or English, a city. Best matches first. */
export function findAirports(typed: string, limit = 6): Airport[] {
  const q = plain(typed);
  if (q.length < 2) return [];
  // A country: all of its airports, the main one first.
  const country = COUNTRIES.find(([names]) => names.split('|').some((n) => plain(n) === q));
  if (country) return country[1].flatMap((c) => airportByCode(c) ?? []);
  const score = (a: Airport) => {
    if (a.code.toLowerCase() === q) return 0;
    const names = [plain(a.name), ...a.he.split('|').map(plain)];
    if (names.some((n) => n === q)) return 1;
    if (names.some((n) => n.startsWith(q))) return 2;
    if (names.some((n) => n.split(/\s+/).some((w) => w.startsWith(q)))) return 3;
    if (names.some((n) => n.includes(q))) return 4;
    return null;
  };
  return AIRPORTS.flatMap((a) => {
    const s = score(a);
    return s === null ? [] : [{ a, s }];
  })
    .sort((x, y) => x.s - y.s)
    .slice(0, limit)
    .map((x) => x.a);
}

export const airportByCode = (code: string | null) => (code ? AIRPORTS.find((a) => a.code === code.toUpperCase()) ?? null : null);

/** The airport a point of the plan stands for, when it is one of the listed ones (by its label or by its place). */
export function airportOfBase(b: { name: string; lat: number | null; lng: number | null } | null): Airport | null {
  if (!b) return null;
  return AIRPORTS.find((a) => airportLabel(a) === b.name) ?? (b.lat != null && b.lng != null ? AIRPORTS.find((a) => Math.abs(a.lat - b.lat!) < 0.03 && Math.abs(a.lng - b.lng!) < 0.03) ?? null : null);
}

/** "Budapest (BUD)" for a chosen airport. */
export const airportLabel = (a: Airport) => `${a.he.split('|')[0]} (${a.code})`;
