export type Category = 'nature' | 'city' | 'culture' | 'food' | 'lodging';
export type PlaceStatus = 'suggested' | 'in_trip' | 'rejected';

export interface Place {
  id: string;
  name: string;
  area: string;
  category: Category;
  description: string;
  durationMinutes: number | null;
  lat: number;
  lng: number;
  imageUrl: string | null;
  sourceUrl: string | null;
  status: PlaceStatus;
  /** A place the user added themselves, not one the AI suggested. */
  custom?: boolean;
  /** The point is the area, not the place itself: it could not be found on the map. */
  approximate?: boolean;
  /** The main thing of its day: what the day is built around. */
  anchor?: boolean;
  /** How much the day depends on it: 'must' is not skipped, 'spare' is the "if we manage" of its day. Absent: worth doing, flexible. */
  priority?: 'must' | 'spare';
  /** A backup for this day, instead of a stop that falls through. It waits under the day: not in its hours, not on its way. Only while 'suggested'. */
  backupDay?: number;
  /** The day it was a backup of before it joined a day: taken off again, it goes back to waiting there. */
  backupWas?: number;
  /** Only worth it at night (a bar, a club, live music, a night walk): the day's hours hold it for the evening. */
  evening?: boolean;
  /** The light the place is for. Absent: daylight for nature, any hour for the rest. An evening place needs none. */
  light?: 'sunrise' | 'day' | 'sunset' | 'any';
  /** For a sunrise place: how many minutes before sunrise to arrive (a climb in the dark takes longer than a viewpoint). */
  lightLead?: number;
  /** Minutes the traveller left free before this stop, with nothing in them: the stop is pushed later by them. */
  gapBefore?: number;
  /** Until when one can go in, and when it closes: typed by the user or read on a page, with where it was read. */
  entry?: PlaceEntry;
  /** Photo sources were asked and have none: not asked again. Absent while they did not answer. */
  noPhoto?: boolean;
  /** The traveller's own line about the place: price, who it suits, what to book. */
  note?: string;
  /** How many people read the place's English Wikipedia article in a month: a rough sign of how well known it is. 0: asked, and there is no such figure. */
  readers?: number;
  /** What going in costs. Typed by the traveller, or filled once by the assistant with where it is from. 0: free. */
  price?: PlacePrice;
  /** The assistant's own line on why this place suits these travellers (not what the place is). Shown on its card. */
  why?: string;
  /** Which request put it on the board (a time): the cards that answer the last one stand first, apart from older ones. */
  batch?: number;
  /** What the user checked about eating here. Their word comes before any source. */
  eats?: { kosher?: boolean; vegan?: 'only' | 'options' };
  /** The name the place was looked up by, in English or the local language: what maps and sites know it as. */
  lookup?: string;
  /** What the map knows about the place itself. Present once it was asked, even when it knew nothing. */
  details?: PlaceDetails;
  /** What a travel guide lists about the place, as written there: it may be old, and the card says where it is from. */
  guide?: PlaceGuide;
  /** A concert, a match, a festival: it has its own date and hour. Optional by default; only what the user asked for is fixed. */
  event?: PlaceEvent;
}

export interface PlaceEvent {
  kind: 'concert' | 'sport' | 'show' | 'festival' | 'other';
  /** "2027-06-20". null: a yearly festival whose date this year is not known. */
  date: string | null;
  /** A festival of several days: its last day. The card stays on the first. */
  endDate?: string;
  /** "21:00", the clock of the place. null: not known. */
  start: string | null;
  end?: string | null;
  /** The user asked for it or has the ticket: the day is built around it. Otherwise it is an extra, "if we manage". */
  mine: boolean;
  /** Where the date comes from: a listing, a guide, or the user. */
  source: string;
  url?: string;
  /** The day it was read, "2026-12-18". */
  checked?: string;
}

export interface PlaceGuide {
  /** The name of the source, as shown: "Wikivoyage". */
  source: string;
  /** The guide page the listing is on. */
  url: string;
  hours?: string;
  price?: string;
  /** The place's own site, as the guide gives it. */
  site?: string;
  /** The day the listing was read, "2026-12-18". */
  checked?: string;
}

export interface PlaceEntry {
  /** "13:00": the last hour to go in. */
  last: string | null;
  closes: string | null;
  /** These hours are only for this half of the year. null: all year, or not said. */
  season: 'winter' | 'summer' | null;
  /** A page or the name of a site. null when the user typed the hours. */
  source: string | null;
  /** false: nobody has confirmed the hours, and the board says so. */
  confirmed: boolean;
}

/** Facts volunteers wrote into OpenStreetMap: often missing, sometimes old. Shown as a hint to check, not as a promise. */
export interface PlaceDetails {
  /** Opening hours in the map's own notation: "Tu-Su 10:00-18:00". */
  hours: string | null;
  website: string | null;
  /** true: entry costs money. false: free. */
  fee: boolean | null;
  wheelchair: 'yes' | 'limited' | 'no' | null;
  /** A vegan kitchen, some vegan dishes, or none. null: the map does not say. Absent: not asked yet. */
  vegan?: 'only' | 'yes' | 'no' | null;
  /** The source really answered. Empty facts without this mark are from a lookup that failed, and are asked again. */
  checked?: boolean;
}

/** A stay is a base to sleep in: an area plus a style of lodging, never one specific property. */
export type StayStyle = 'hotel' | 'boutique' | 'apartment' | 'guesthouse' | 'farm_stay' | 'hostel' | 'resort' | 'camping';
export type StayBudget = 'budget' | 'mid' | 'upscale';

export interface Stay {
  id: string;
  /** Display name of the area, in the user's language. */
  name: string;
  /** Area as typed into booking sites, in English: "Tremezzo, Lake Como, Italy". */
  searchArea: string;
  style: StayStyle;
  budget: StayBudget | null;
  description: string;
  /** Night N is the night after day N. Proposed nights while suggested, booked nights once in the trip. */
  nights: number[];
  lat: number;
  lng: number;
  imageUrl: string | null;
  status: PlaceStatus;
  /** A specific place the user closed themselves (a hotel, an apartment), not an area to search in. */
  booked?: boolean;
  /** Its page on the site it was booked on, when the user gave a link. */
  url?: string | null;
  /** The point is the base, not the place itself: it could not be found on the map. */
  approximate?: boolean;
  /** The point is on the right street, but not on the building itself. */
  streetLevel?: boolean;
  /** The exact address as the user wrote it, from the booking. */
  address?: string | null;
  /** What the whole stay costs, as the user wrote it down. */
  price?: StayPrice | null;
  /** An area the user framed on the map: the sites are searched inside this box, not by a name. */
  bounds?: Bounds | null;
  /** The area as the user drew it on the map: corners as [lng, lat]. `bounds` is then the box around it. */
  shape?: number[][];
  /** An area the user added themselves, by name or on the map: its style is a placeholder, not a recommendation. */
  custom?: boolean;
}

export interface Bounds {
  north: number;
  south: number;
  east: number;
  west: number;
}

/** The address of a point, written as people there write it. */
export interface LocalAddress {
  full: string | null;
  /** The same without the house number. */
  street: string | null;
  number: string | null;
  country: string | null;
}

export interface Hospital {
  name: string;
  /** Its name in Hebrew or in English, when the map has one. */
  otherName: string | null;
  address: string | null;
  phone: string | null;
  lat: number;
  lng: number;
  /** As the crow flies, from the base. */
  km: number;
  /** The map says it has an emergency room. */
  emergencyRoom: boolean;
}

/** Travel insurance, as the user copied it from the policy. Kept with the trip and never sent to an assistant. */
export interface Insurance {
  company: string;
  policy: string;
  phone: string;
  notes: string;
}

export type Currency = 'EUR' | 'USD' | 'ILS' | 'GBP';
/** The parts a trip's money goes to. */
export type CostKind = 'flights' | 'lodging' | 'sights' | 'food' | 'around' | 'other';

/** Who wrote a figure. What the traveller typed stays as it is: no estimate replaces it. */
export interface CostOrigin {
  by: 'user' | 'assistant';
  /** Where the assistant took it from: a page, a guide, or its own rough estimate (said as such). */
  source?: string;
  /** The day it was written, "2026-12-23". */
  checked?: string;
}

export interface PlacePrice extends CostOrigin {
  amount: number;
  currency: Currency;
  /** For one adult, or for everybody together. */
  per: 'person' | 'all';
}

export interface BudgetFigure extends CostOrigin {
  amount: number;
  currency: Currency;
}

/** An expense the traveller wrote down: planned ahead, or paid on the road. */
export interface Expense {
  id: string;
  title: string;
  amount: number;
  currency: Currency;
  kind: CostKind;
  /** The day it belongs to. null: the whole trip. */
  day: number | null;
  /** true: money that was really spent. false: a planned expense, part of the estimate. */
  paid: boolean;
}

export interface Budget {
  /** The currency the totals are shown in. */
  currency: Currency;
  /** "My budget": the most the trip should cost, in that currency. A mark to compare with, never a limit. */
  ceiling: number | null;
  /** The money the ceiling is in: it keeps its own currency when the totals are shown in another. */
  ceilingCurrency?: Currency;
  /**
   * Whole parts of the cost. flights: all the tickets together. food: one person, one day. around: getting around for
   * the whole trip (car, fuel, tickets). lodging: one room for one night, for the nights that have no priced place yet.
   */
  figures: Partial<Record<'flights' | 'food' | 'around' | 'lodging', BudgetFigure>>;
  /** A nightly room price for one stretch of open nights, keyed by its first night. It comes before figures.lodging. */
  nightly?: Record<string, BudgetFigure>;
  expenses: Expense[];
}

export interface StayPrice {
  amount: number;
  currency: Currency;
}

/** Nightly budget per room, in euros. 'any' = the user set no limit. */
export type BudgetId = 'upto100' | '100to200' | '200to350' | '350plus' | 'any';
export type StayNeed =
  | 'parking'
  | 'breakfast'
  | 'free_cancellation'
  | 'pool'
  | 'jacuzzi'
  | 'spa'
  | 'kitchen'
  | 'view'
  | 'balcony'
  | 'air_conditioning'
  | 'wifi'
  | 'washing_machine'
  | 'gym'
  | 'pets'
  | 'accessible';

/** What the user filled in the lodging form, before any stay is suggested. */
export interface LodgingBrief {
  budget: BudgetId;
  /** Empty = no preference, let EasyTrip recommend. */
  styles: StayStyle[];
  needs: StayNeed[];
  /** Must-haves the user typed in their own words. */
  customNeeds: string[];
  location: 'central' | 'quiet' | 'any';
}

export type FoodNeed = 'any' | 'kosher' | 'vegan' | 'either';

/** What the user filled in the attractions form, before any place is suggested. */
export interface AttractionsBrief {
  /** How many stops a normal day holds. */
  stopsPerDay: 2 | 3 | 4 | 5;
  /** How long a drive from the base is still fine for a day out, in minutes one way. null = no limit. */
  reach: 30 | 60 | 90 | null;
  walking: 'light' | 'moderate' | 'active';
  /** Suggest restaurants, markets and food stops too. */
  food: boolean;
  /** Places the user will not give up on, in their own words. */
  mustSee: string[];
  /** Anything else, in their own words: "no museums", "a stroller". */
  notes: string;
}

export interface Travelers {
  adults: number;
  children: number;
  /** One entry per child, in years; null = not given yet. Always as long as `children`. */
  childAges: (number | null)[];
}

/** Closed lists for the trip frame: the form's chips and the AI's tools use the same values. */
export type PartyId = 'solo' | 'couple' | 'family' | 'friends';
export type PaceId = 'relaxed' | 'balanced' | 'packed';
export type TransportId = 'car' | 'public' | 'mixed';
export type InterestId =
  | 'nature'
  | 'hiking'
  | 'beach'
  | 'city'
  | 'culture'
  | 'food'
  | 'nightlife'
  | 'shopping'
  | 'kids'
  | 'wellness';
export type BudgetLevel = 'budget' | 'mid' | 'upscale';

/** A main city or region of the destination, located on the map by the app. */
export interface Spot {
  name: string;
  lat: number;
  lng: number;
}

/** Where the trip is on a given day, at the level of a town or area. The skeleton of the plan. */
/**
 * The user's say over the chapters. A leg is named by its base and which visit there it is ("moab", "bangkok#2"),
 * so the choice holds when days are added or removed before it.
 */
export interface ChapterPlan {
  /** always: divide even a short trip in one country. never: no chapters. Absent: by the app's threshold. */
  mode?: 'always' | 'never';
  /** The legs chapters start at, in place of the app's division. The first leg always starts one. */
  starts?: string[];
  /** Names the user gave, by the chapter's first leg ("צפון תאילנד"). */
  names?: Record<string, string>;
}

export interface DayBase {
  name: string;
  /** As typed into booking sites: "Bellagio, Lake Como, Italy". */
  searchArea: string;
  lat: number | null;
  lng: number | null;
  /** Set when the name is a wide region or a lake and not a town: how far it stretches, in km. */
  spanKm?: number;
}

export interface Day {
  number: number;
  title: string;
  /** Ordered place ids. */
  stops: string[];
  base: DayBase | null;
  /** The night after this day is booked on its own, not together with the previous night. */
  nightSeparate: boolean;
  /** No lodging needed for the night after this day (friends, night train). */
  nightSkipped: boolean;
  /** "05:15": when this day sets out, when it is not the usual nine in the morning. */
  startTime?: string | null;
}

/** One way to divide the days between bases, offered for the user to choose. */
export interface SkeletonOption {
  id: string;
  title: string;
  /** One line: what this division gives and what it costs. */
  summary: string;
  bases: { day: number; base: DayBase }[];
  /** Flies home from another airport than the one on the board: "land in Lisbon, leave from Porto". */
  departure?: DayBase;
}

/** The building blocks of a plan, in their natural order. The user can open any of them at any time. */
export type StageId = 'flight' | 'frame' | 'skeleton' | 'lodging' | 'attractions' | 'summary';

export interface Preferences {
  party: PartyId | null;
  pace: PaceId | null;
  transport: TransportId | null;
  /** With 'mixed': the days that have a car; every other day is on public transport. null = not said yet. */
  carDays: number[] | null;
  /** What the trip is about. Empty = not answered yet. */
  interests: InterestId[];
  /** What they eat. 'any' until they say otherwise. 'either': a certified kosher place or a vegan one, each is fine. */
  diet: FoodNeed;
  /** Overall spending level of the trip. Optional. */
  budget: BudgetLevel | null;
}

/** How Shabbat and holidays shape a trip. Planning remarks only: the choice stays with the traveller. */
export interface Observance {
  shabbat: boolean;
  /** Holidays follow the same rules as Shabbat. */
  holidays: boolean;
  /** How many hours before candle lighting to be at the lodging. */
  arriveHoursBefore: number;
  /** Minutes after sunset at which Shabbat is taken to end. */
  outMinutes: number;
  /** How far one walks from the lodging on Shabbat, as the crow flies (km). */
  walkKm: number;
  /** Times typed by hand ("HH:MM"), used when the calendar has none for the place (polar nights) or the dates are not known. */
  manualCandle: string | null;
  manualEnds: string | null;
  /** The weekday of day 1 (0 = Sunday ... 6 = Saturday) for a trip that has no date yet. */
  startWeekday: number | null;
}

/** Several saved trips that are versions of one trip: they share an id and a name, and each has its own label. */
export interface TripFamily {
  id: string;
  name: string;
  label: string;
}

export interface Trip {
  /** The versions this trip belongs to, if it is one of several. */
  family?: TripFamily | null;
  destination: string | null;
  title: string | null;
  daysCount: number;
  preferences: Preferences;
  days: Day[];
  places: Record<string, Place>;
  /** Where the destination's main cities or regions are, for the map. */
  destinationSpots: Spot[];
  /** Where the trip leaves from, as typed. Optional, for flights. */
  origin: string | null;
  /**
   * When the trip is. Exactly one of the three is set once the question is answered:
   * an exact first day (YYYY-MM-DD), a rough month (YYYY-MM), or "not decided yet".
   */
  startDate: string | null;
  startMonth: string | null;
  datesOpen: boolean;
  travelers: Travelers;
  /** Where the trip lands and where it leaves from (airport, station, city). Optional. */
  arrival: DayBase | null;
  departure: DayBase | null;
  /** When the flight lands on the first day and takes off on the last, as HH:MM. Optional. */
  landingTime: string | null;
  takeoffTime: string | null;
  /** An area the user drew on the map to look for places in: corners as [lng, lat]. */
  searchArea: number[][] | null;
  stays: Record<string, Stay>;
  lodgingBrief: LodgingBrief | null;
  attractionsBrief: AttractionsBrief | null;
  /** What the user decided about the chapters of a long trip. Absent: the app divides the trip by itself. */
  chapterPlan?: ChapterPlan;
  /** Lodging preferences that differ for one slot, keyed by the slot's first night. */
  slotBriefs: Record<string, LodgingBrief>;
  /** Settings that shape the whole trip. */
  observance: Observance;
  /** The two flights of the trip. Landing and take-off times mirror into landingTime and takeoffTime. */
  flights: Flights;
  /** Arrangements around the trip: flights, transfers, the rental car, bookings, contacts. */
  logistics: LogisticsItem[];
  insurance: Insurance | null;
  /** What the trip costs: the figures typed or estimated, and the expenses written down. */
  budget: Budget;
  /** What really happened, per day (key = day number). Written by the traveller, during or after the trip. */
  diary: Record<string, string>;
  /** The stage open on the board right now. */
  stage: StageId;
}

/** One flight of the trip: the way there ('out') or the way back ('back'). Times are the clock of the airport they are at. */
export interface FlightLeg {
  /** Date of take-off, YYYY-MM-DD. */
  date: string | null;
  fromName: string;
  fromCode: string | null;
  toName: string;
  toCode: string | null;
  departTime: string | null;
  arriveTime: string | null;
  /** 1 when the flight lands after midnight, on the day after take-off. */
  arriveDayOffset: 0 | 1 | 2;
  airline: string;
  number: string;
  booked: boolean;
  /** Read from a pasted ticket and not yet looked over by the traveller. */
  unverified?: boolean;
}

export interface Flights {
  out: FlightLeg;
  back: FlightLeg;
}

export type LogisticsKind = 'flight' | 'transfer' | 'car' | 'booking' | 'contact' | 'other';

export interface LogisticsItem {
  id: string;
  kind: LogisticsKind;
  title: string;
  /** Times, a booking number, a phone, an address: free text. */
  detail: string;
  link: string | null;
  /** The day it belongs to, or null for the whole trip. */
  day: number | null;
}

/**
 * Interface commands. The AI emits them through its tools and the user emits
 * them by clicking — both go through the same reducer, so the board has one
 * source of truth.
 */
export type Command =
  | {
      type: 'set_trip';
      destination?: string;
      title?: string;
      daysCount?: number;
      preferences?: Partial<Preferences>;
      dayTitles?: { day: number; title: string }[];
      destinationSpots?: Spot[];
      /** null clears it. */
      origin?: string | null;
      /** Setting one of the three "when" answers clears the other two. null clears the date. */
      startDate?: string | null;
      startMonth?: string | null;
      datesOpen?: boolean;
      travelers?: Partial<Travelers>;
    }
  | { type: 'show_suggestions'; places: Place[]; replace: boolean }
  /** position is 1-based within the target day; omitted = end of day. */
  | { type: 'assign'; placeId: string; day: number; position?: number }
  /** Put a day's stops in another order. `placeIds` must be exactly the stops the day has. */
  | { type: 'order_day'; day: number; placeIds: string[] }
  /** The plans of two days change places: their stops, titles and hours of setting out. Where each night is spent stays. */
  | { type: 'swap_days'; a: number; b: number }
  | { type: 'unassign'; placeIds: string[] }
  /** `withdraw`: the assistant takes back its own wrong card. It leaves no trace among what the user turned down. */
  | { type: 'dismiss'; placeIds: string[]; withdraw?: boolean }
  /** Bring dismissed places back as suggestions. */
  | { type: 'restore' }
  | { type: 'set_stage'; stage: StageId }
  | { type: 'set_bases'; bases: { day: number; base: DayBase | null }[] }
  | { type: 'set_endpoints'; arrival?: DayBase | null; departure?: DayBase | null }
  /** Shows alternative skeletons to choose from. Changes nothing in the trip. */
  | { type: 'skeleton_options'; options: SkeletonOption[] }
  | { type: 'set_night'; day: number; separate?: boolean; skipped?: boolean }
  | { type: 'set_day_start'; day: number; time: string | null }
  | { type: 'set_lodging_brief'; brief: LodgingBrief | null }
  /** Opens the lodging form in the chat. Changes nothing in the trip. */
  | { type: 'lodging_form' }
  | { type: 'set_attractions_brief'; brief: AttractionsBrief | null }
  /** Chapters as the user wants them. Only what is given changes; reset: back to the app's own division. */
  | { type: 'set_chapters'; mode?: 'auto' | 'always' | 'never'; starts?: string[] | null; names?: Record<string, string | null>; reset?: boolean }
  /** Opens the attractions form in the chat. Changes nothing in the trip. */
  | { type: 'attractions_form' }
  /** Corrects what is known about a place: its name, its photo, how long a visit takes. */
  | { type: 'update_place'; placeId: string; patch: Partial<Pick<Place, 'name' | 'imageUrl' | 'durationMinutes' | 'anchor' | 'details' | 'evening' | 'noPhoto' | 'eats' | 'readers'>> & { light?: Place['light']; lightLead?: number | null; entry?: PlaceEntry | null } & { priority?: 'must' | 'normal' | 'spare'; note?: string; /** null: an ordinary card again. A stop that becomes a backup leaves its day. */ backupDay?: number | null; /** Minutes of free time before the stop; null or 0: none. */ gapBefore?: number | null } }
  /** HH:MM, or null to clear. */
  /** null clears it. */
  | { type: 'set_search_area'; shape: number[][] | null }
  | { type: 'set_observance'; patch: Partial<Observance> }
  /** Adds an arrangement, or updates the one with this id. The id comes from the caller so every copy of the trip agrees. */
  | { type: 'set_logistics'; item: { id: string; kind: LogisticsKind; title: string; detail?: string; link?: string | null; day?: number | null } }
  | { type: 'remove_logistics'; id: string }
  | { type: 'set_insurance'; patch: Partial<Insurance> }
  /** What happened on a day. Empty text clears it. */
  | { type: 'set_diary'; day: number; text: string }
  | { type: 'set_family'; family: TripFamily | null }
  | { type: 'set_budget'; currency?: Currency; ceiling?: number | null; ceilingCurrency?: Currency }
  /** A figure the traveller typed. null: back to the estimate. */
  | { type: 'set_budget_figure'; key: 'flights' | 'food' | 'around' | 'lodging'; /** lodging only: the stretch of open nights that starts on this night. */ slot?: number; figure: { amount: number; currency: Currency } | null }
  | { type: 'set_place_price'; placeId: string; price: { amount: number; currency: Currency; per: 'person' | 'all' } | null }
  /** The assistant's one pass over the trip. It never replaces what the traveller typed. */
  | { type: 'fill_prices'; places: { placeId: string; amount: number; currency: Currency; per: 'person' | 'all'; source: string; checked?: string | null }[]; figures?: Partial<Record<'food' | 'around' | 'lodging' | 'flights', { amount: number; currency: Currency; source: string; checked?: string | null }>>; checked: string }
  | { type: 'set_expense'; expense: { id: string; title: string; amount: number; currency: Currency; kind: CostKind; day: number | null; paid: boolean } }
  | { type: 'remove_expense'; id: string }
  /** Fills in or corrects one flight. Its times, date and airports also set the matching facts of the trip. */
  | { type: 'set_flight'; leg: 'out' | 'back'; patch: Partial<FlightLeg> }
  | { type: 'set_flight_times'; landing?: string | null; takeoff?: string | null }
  | { type: 'show_stays'; stays: Stay[]; replace: boolean }
  /** Sleep at this stay on these nights. A night belongs to one stay, so others give it up. */
  | { type: 'choose_stay'; stayId: string; nights: number[] }
  /** Corrects what is known about a stay: its name, its photo, its point on the map. */
  | { type: 'update_stay'; stayId: string; patch: Partial<Pick<Stay, 'name' | 'imageUrl' | 'lat' | 'lng' | 'approximate' | 'streetLevel' | 'url' | 'price' | 'address'>> }
  /** Preferences for one lodging slot only; null goes back to the trip's own. */
  | { type: 'set_slot_brief'; night: number; brief: LodgingBrief | null }
  | { type: 'unchoose_stay'; stayIds: string[] }
  | { type: 'dismiss_stay'; stayIds: string[]; withdraw?: boolean }
  | { type: 'focus_map'; points: { lat: number; lng: number }[] }
  | { type: 'quick_replies'; options: string[] }
  | { type: 'reset' };

/** Events streamed from the server to the chat client (one JSON per line). */
export type ServerEvent =
  /** `replace`: this answer takes the place of what was written so far in the turn. */
  | { type: 'text'; delta: string; replace?: true }
  | { type: 'status'; text: string | null }
  | { type: 'command'; command: Command }
  | { type: 'done'; messages: unknown[] }
  | { type: 'error'; message: string };

/** claude = paid API key · claude_subscription = the user's own Claude login (local, personal use) */
export type Provider = 'claude' | 'claude_subscription' | 'gemini';

export interface ChatRequest {
  provider: Provider;
  /** Opaque provider-format history, exactly as returned by previous `done` events. */
  history: unknown[];
  /**
   * Plain-text conversation so far. Sent instead of `history` when the previous
   * turns were handled by the other provider, whose history format differs.
   */
  transcript?: { role: 'user' | 'assistant'; text: string }[];
  text: string;
  trip: Trip;
}
