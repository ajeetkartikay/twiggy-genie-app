/**
 * Reads the hard facts out of a message: prices, times, allergens, yes and no.
 *
 * The model is good at conversation. It is not the right place to decide whether
 * "ok but make it two" counts as a yes, so that lives here, in code we can test.
 * Understands English and common Hinglish.
 */
import { normaliseAllergens } from "@/commerce/guardrails";

export interface Wish {
  text: string;
  hinglish: boolean;
  /** A plain yes or no, with nothing else attached. */
  yes: boolean;
  no: boolean;
  action: "find" | "quantity" | "swap" | "remove" | "track" | "cancel" | "may_cancel" | "keep_order" | "usual" | "view_cart" | "clear" | "rate" | null;
  /** A line for the rider, such as "Leave at the door". */
  note?: string;
  dishWords: string[];
  unknownFood: string[];
  restaurant?: string;
  cuisine?: string;
  meal?: "breakfast" | "lunch" | "dinner" | "snack";
  light: boolean;
  /** "surprise me", "whatever they recommend": the user has handed over the choice. */
  yourChoice: boolean;
  quantity?: number;
  maxTotal?: number;
  maxEta?: number;
  minSpice?: number;
  maxSpice?: number;
  lessSpicy: boolean;
  vegOnly: boolean;
  /** "I am not vegetarian". It takes back a "vegetarian" said earlier in the chat. */
  notVeg: boolean;
  jainOnly: boolean;
  avoid: string[];
}

const YES = /^(yes|yep|yeah|yup|sure|ok|okay|confirm|confirmed|go ahead|do it|place it|place (the|my) order|order it|sounds good|looks good|perfect|great|proceed|haan?|haan ji|ji|ji haan|theek hai|thik hai|kar do|order kar do|mangwa do|bilkul|pakka)$/;
const NO = /^(no|nope|nah|not yet|wait|stop|don't|do not|dont|cancel that|nahi+|nahin|mat karo|ruko|abhi nahi)$/;
const YES_PADDING = /\b(please|pls|thanks|thank you|genie|now|then|yes|haan|that's fine|thats fine|bhai|yaar)\b/g;

const HINGLISH = /\b(hai|hain|kuch|mujhe|chahiye|karo|kardo|kar do|bina|teekha|tikha|teekhi|andar|mangwa|bhook|khana|khane|nahi|nahin|haan|accha|acha|isko|kitna|kahan|jaldi|wala|wali|meetha|mein|aur|bhai|yaar|do plate)\b/;

const NUMBERS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12,
  couple: 2, dozen: 12, ek: 1, teen: 3, chaar: 4, char: 4, paanch: 5, panch: 5, das: 10,
};

// Every word that appears in a dish name in the dataset, apart from sizes such as "(Large)".
const DISH_WORDS = new Set(
  `mysore masala dosa medu vada idli sambar lemon rice chettinad chicken rava upma manchurian egg fried chilli paneer
   hakka noodles schezwan kung pao mutton biryani hyderabadi dum dabeli kathi roll pani puri pav bhel bhaji quinoa salad
   millet khichdi tikka sprouts chaat grilled bowl gulab jamun peanut chikki rasmalai fruit custard chocolate brownie
   kadai aloo paratha butter rogan josh chole bhature jeera dal makhani crab fish fry prawn curry thali`.split(/\s+/),
);
const SPELLING: Record<string, string> = {
  biriyani: "biryani", briyani: "biryani", panneer: "paneer", noodle: "noodles", prawns: "prawn", shrimp: "prawn",
  eggs: "egg", anda: "egg", murgh: "chicken", samber: "sambar", daal: "dal", parantha: "paratha", idly: "idli",
  sprout: "sprouts", jamuns: "jamun", golgappa: "pani puri", golgappe: "pani puri",
};

const CUISINES: [RegExp, string][] = [
  [/\bchinese\b/, "Chinese"],
  [/\bsouth[- ]?indian\b/, "South Indian"],
  [/\bnorth[- ]?indian\b|\bpunjabi\b/, "North Indian"],
  [/\bindian\b/, "Indian"], // both of the above
  [/\bstreet[- ]?food\b/, "Street Food"],
  [/\bhealthy\b|\bdiet food\b/, "Healthy"],
  [/\bsea[- ]?food\b/, "Seafood"],
  [/\bdesserts?\b|\bsweets?\b|\bsweet dish\b|\bmeetha\b|\bmithai\b/, "Desserts"],
];

// Words that carry no information about what to eat.
const EMPTY_WORDS = new Set(
  `a an the i im am me my we us you your it its is are be was to of for in on at by and or but with some something anything
   thing nice good tasty yummy delicious best great new food eat eating meal hungry order get give want need like would love
   could can please pls find show bring make have has had now today tonight from under below within less than more max minutes
   minute mins min rupees rs inr that this these those arrives arrive arriving deliver delivered delivery quick quickly fast
   hi hello hey genie ok okay yes no not so very really just up office home friends family people person two one lets let do
   what which who how when where why whats help menu suggest recommend recommendation options option craving mood feel feeling
   kuch mujhe chahiye khana khane hai hain ka ki ke ko se do kar karo mangwa mangwao accha acha achha bhook lagi lag rahi bhai yaar haan isko bina plate plates
   sorry allergic allergy actually longer main hoon hun nahi nahin
   yet sure theek thik dikhao dikha batao wala wali add also extra more another same`
    .split(/\s+/),
);

export function understand(raw: string): Wish {
  let text = raw.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();
  const hinglish = HINGLISH.test(text);
  const take = (pattern: RegExp): RegExpMatchArray | null => {
    // Each fact is cut out once it is read, so "30 minutes" is never mistaken for a quantity.
    const match = text.match(pattern);
    if (match) text = text.replace(match[0], " ");
    return match;
  };

  const bare = text.replace(/[.!,?]/g, " ").replace(/\s+/g, " ").trim();
  const core = bare.replace(YES_PADDING, " ").replace(/\s+/g, " ").trim();
  const yes = !text.includes("?") && (YES.test(bare) || YES.test(core) || (core === "" && /\b(yes|haan)\b/.test(bare)));
  const no = NO.test(bare) || NO.test(core);

  const note = readNote(raw);

  const eta = take(/(?:in|within|under|less than)?\s*(\d{1,3})\s*-?\s*(?:minutes?|mins?|mint)\b(?: mein| me)?/);
  const price =
    take(/(?:under|below|within|less than|not more than|max(?:imum)?(?: of)?|up ?to|budget(?: is| of)?)\s*(?:₹|rs\.?|inr)?\s*(\d[\d,]*)(?:\s*(?:rupees|rs\.?|bucks|₹))?/) ??
    take(/(?:₹|rs\.?)?\s*(\d[\d,]*)\s*(?:rupees|rs\.?|₹)?\s*(?:ke andar|se kam|tak|or less|max)\b/) ??
    take(/(?:₹|\brs\.?\s?)\s*(\d[\d,]*)/);

  const avoid = readAvoided(text);
  // "no peanuts" must not make "peanut" look like something the user wants.
  text = text.replace(AVOID_PHRASE, " ").replace(FREE_PHRASE, " ").replace(ALLERGIC_TO, " ");

  const restaurant = readRestaurant(raw);
  if (restaurant) text = text.replace(restaurant.toLowerCase(), " ");

  const lessSpicy = /\b(less|not (?:too |so |very )?|non[- ]?|kam|low) ?(spicy|spice|teekha|tikha|hot)\b|\bmild(er)?\b/.test(text);
  const spicy = !lessSpicy && /\b(spicy|spicier|teekha|tikha|teekhi|fiery|hot and)\b/.test(text);
  const notVeg = NOT_VEG.test(text);
  text = text.replace(NOT_VEG, " "); // "not vegan but vegetarian" must still leave "vegetarian" to read
  const vegan = /\bvegan\b/.test(text);
  const vegOnly = vegan || /\b(vegetarian|shakahari|pure veg|only veg|veg only|(?:i am|i'm|im) veg)\b/.test(text);
  const cuisine = CUISINES.find(([pattern]) => pattern.test(text))?.[1];

  const tokens = (text.match(/[a-z']+|\d+/g) ?? []).flatMap((word) => (SPELLING[word] ?? word).split(" "));
  const singular = (word: string) => (DISH_WORDS.has(word) ? word : word.replace(/s$/, ""));
  const dishWords = [...new Set(tokens.map(singular).filter((word) => DISH_WORDS.has(word)))];
  if (dishWords.length > 0 && /\bveg\b(?! only)/.test(text) && !/non[- ]?veg/.test(text)) dishWords.unshift("veg");
  const known = /^(spic\w*|teekh\w*|tikha|mild\w*|light|vegan|vegetarian|veg|non|nonveg|jain|lunch|dinner|breakfast|snack|usual|checkout|preview|swap|replace|remove|cancel|track|surprise|whatever|they|add|less|too|clear|empty|cart|change|instead|andar|mein|tak)$/;
  const unknownFood = tokens.filter(
    (word) => /^[a-z]{3,}$/.test(word) && !EMPTY_WORDS.has(word) && !(word in NUMBERS) && !known.test(word) &&
      !DISH_WORDS.has(singular(word)) && !CUISINES.some(([pattern]) => pattern.test(word)),
  );

  const quantity = readQuantity(text);
  const action = readAction(text, quantity, dishWords);

  return {
    text: raw, hinglish, yes, no, action, note, dishWords, unknownFood, restaurant, cuisine, quantity,
    meal: (text.match(/\b(breakfast|lunch|dinner|snack)s?\b/)?.[1] ?? (/\bnashta\b/.test(text) ? "breakfast" : undefined)) as Wish["meal"],
    light: /\blight\b|\bhalka\b/.test(text),
    yourChoice: /\b(surprise me|whatever|you (choose|pick|decide)|anything (is fine|works|will do)|kuch bhi|recommend)\b/.test(text),
    maxTotal: price ? Number(price[1].replace(/,/g, "")) : undefined,
    maxEta: eta ? Number(eta[1]) : undefined,
    minSpice: spicy ? 3 : undefined,
    maxSpice: lessSpicy || /\blight\b/.test(text) ? 2 : undefined,
    lessSpicy, vegOnly, notVeg,
    jainOnly: /\bjain\b/.test(text),
    avoid: vegan ? [...new Set([...avoid, "dairy", "egg"])] : avoid,
  };
}

const NOT_VEG = /\b(?<!why )(?:not|isn't|ain't|no longer|don't (?:only )?eat only|don't only eat)\s+(?:a |an |pure |strictly |only )*veg(?:etarian|an)?\b|\b(?:veg(?:etarian|an)?|shakahari) (?:nahi|nahin)\b/;

// The last group is not in the dataset. Knowing the words lets Genie say that it can't check them.
const ALLERGEN_WORD = "(?:peanuts?|groundnuts?|moo?ng(?:ph|f)ali|mungfali|tree nuts?|nuts?|almonds?|cashews?|dairy|milk|lactose|gluten|wheat|soya?|eggs?|anda|shellfish|prawns?|crabs?|mustard|sesame|fish|sea ?food|coconut|mushrooms?|corn|garlic|onions?)";
const LIST = `(?:any |added |the )?${ALLERGEN_WORD}(?:(?:\\s*,\\s*|\\s+(?:and|or|aur|&)\\s+)(?:no )?${ALLERGEN_WORD})*`;
const AVOID_PHRASE = new RegExp(`\\b(?:not |no longer )?(?:no|without|avoid|bina|allergic to|allergy to|allergy hai|can't (?:eat|have)|cannot (?:eat|have)|don't (?:eat|want))\\s+${LIST}`, "g");
const FREE_PHRASE = new RegExp(`\\b${LIST}[\\s-]*(?:free|allergy|allergies|nahi|se allergy)\\b`, "g");
/** Any other word after "allergic to", such as "kiwi". */
const ALLERGIC_TO = /\b(?:not |no longer )?(?:allergic|allergy) to (?:any |the |all )?([a-z]{3,})/;

function readAvoided(text: string): string[] {
  const isLimit = (phrase: string) => !/^(not|no longer) /.test(phrase); // "I am not allergic to nuts"
  const phrases = [...(text.match(AVOID_PHRASE) ?? []), ...(text.match(FREE_PHRASE) ?? [])].filter(isLimit);
  const found = phrases.flatMap((phrase) => phrase.match(new RegExp(ALLERGEN_WORD, "g")) ?? []);
  const other = text.replace(AVOID_PHRASE, " ").match(ALLERGIC_TO);
  if (other && isLimit(other[0]) && !EMPTY_WORDS.has(other[1])) found.push(other[1]);
  return normaliseAllergens(found);
}

function readRestaurant(raw: string): string | undefined {
  // "Spice House 7" anywhere, or "from Meghana's".
  return (
    raw.match(/\b([A-Z][a-z]+ [A-Z][a-z]+ \d{1,3})\b/)?.[1] ??
    raw.match(/\bfrom\s+((?!the\b|there\b|them\b|a\b|my\b|same\b)[a-z][a-z']+(?:\s+[a-z']+)?\s+\d{1,3}|[A-Z][\w']+(?:\s+[A-Z][\w']+)*)/)?.[1]
  );
}

const NOTE_WORDS = /^(?:please )?((?:leave (?:it|my order|the food|the order)? ?(?:at|with|outside)|don'?t ring|do not ring|call (?:me )?(?:when|on arrival)|no cutlery|send cutlery)\b.*?)(?: please)?[.!]?$/i;

/** "Leave it at the door", or anything after "note:". The whole message has to be the note. */
function readNote(raw: string): string | undefined {
  const text = raw.trim().replace(/[’‘]/g, "'");
  return (text.match(/^(?:add a )?note(?: for the (?:rider|kitchen))?:\s*(.+)$/i) ?? text.match(NOTE_WORDS))?.[1].slice(0, 140);
}

// "I don't want to cancel", "cancel mat karo". The words between must belong to the refusal,
// so that "I don't want it anymore, cancel my order" is still a request.
const REFUSES = /\b(?:don't|dont|do not|never|not|no need to|mat)\s+(?:(?:you|ever|dare|just|please|want|need|wish|have|going|to|me|kar|karo)\s+)*cancel|\bcancel\s+(?:(?:it|this|that|my|the|order|kar|karo|karna|karne)\s+)*(?:mat|na|nahi|nahin)\b(?! chahiye)|\bmat karo cancel/;
const ASKS = /\b(?:can|could|may|should|do|did|will|if) (?:i|we)\b|\b(?:can|could|will|did) (?:it|you still|this|that|my order|the order)\b|\bdid you\b|\btoo late\b|\bcan(?:'t|not| not) cancel|\bpossible\b|\bhow (?:do|to|can)\b|\b(?:if|unless|agar|why|when)\b|\bcancel (?:ho|kar|karna) ?(?:sakta|sakte|sakti|payega|possible)/;

/** Only a clear request cancels an order. A refusal keeps it, and a question gets an answer. */
function readCancel(text: string): "cancel" | "may_cancel" | "keep_order" {
  if (REFUSES.test(text)) return "keep_order";
  const wantsItCancelled = /\b(?:want|get|have|need) (?:it|this|that|my order|the order) cancell?ed\b/.test(text);
  if (ASKS.test(text) || (/\bcancel(?:l?ed|lation|l?ing)\b/.test(text) && !wantsItCancelled)) return "may_cancel";
  return "cancel";
}

function readQuantity(text: string): number | undefined {
  const digits = text.match(/\b(\d{1,2})\b/);
  if (digits) return Number(digits[1]);
  // In Hinglish "do" is two, but in English it is a verb, so it needs a hint beside it.
  if (/\bdo (plates?|kar|log|logon)\b/.test(text)) return 2;
  const word = text.match(new RegExp(`\\b(${Object.keys(NUMBERS).join("|")})\\b`));
  if (word) return NUMBERS[word[1]];
  return /\b(double it|both of us)\b/.test(text) ? 2 : undefined;
}

function readAction(text: string, quantity: number | undefined, dishWords: string[]): Wish["action"] {
  if (/\b(track|where('s| is) my|order status|status of|how long|kahan (hai|pahuncha|tak)|kitni der)\b/.test(text)) return "track";
  if (/\brate (it|that|this|my|the)\b/.test(text) || /^(?:(?:it was|i(?:'d| would)? give it|give it)(?: a)? )?(?:one|two|three|four|five|[1-5]) (?:stars?|out of (?:5|five))[.!]?$/.test(text.trim())) return "rate";
  if (/\bcancel/.test(text)) return readCancel(text);
  if (/\b(clear|empty)\b.*\bcart\b|\bstart over\b/.test(text)) return "clear";
  if (/\b(usual|same as last|last order|phir se wahi|hamesha wala)\b/.test(text)) return "usual";
  if (/\b(swap|replace|instead of|switch|badal)\b|\bchange the\b/.test(text)) return "swap";
  if (/\b(remove|delete|take out|drop the|hata)\b/.test(text)) return "remove";
  if (/\b(check ?out|preview)\b/.test(text)) return "view_cart";
  if (/\b(what's in|whats in|show|view|see)\b.*\bcart\b/.test(text)) return "view_cart";
  if (quantity !== undefined && /\b(make (it|that|them|the [a-z ]+?)|isko|change (it )?to|double it|kar do)\b/.test(text)) return "quantity";
  return dishWords.length > 0 ? "find" : null;
}
