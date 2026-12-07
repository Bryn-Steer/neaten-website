// Verified answers used without any AI call: when the free AI allowance or
// the site-wide daily cap is used up, when the AI provider fails or isn't
// configured, and when an AI reply mentions a price or a date (which the
// website never publishes). Every link here also appears in
// assistant/knowledge.md, so it survives sanitiseLinks().

const ANSWERS = {
    price: "We don’t publish prices yet. Every space is different, so the price is agreed with you when bookings open and confirmed before any cleaning begins, with no commitment until you’re happy. [Join the waiting list](waiting-list.html) to hear first when bookings open.",
    launch: "Bookings aren’t open yet and we haven’t announced a launch date. [Join the waiting list](waiting-list.html) and we’ll email you as soon as bookings open. It’s free, with no commitment.",
    airbnb: "Our [Airbnb & Short-Term Rental Cleaning](services/airbnb-cleaning/) covers guest changeovers across Greater Manchester: bedrooms and living areas, bathrooms and kitchens, and property presentation, as one-offs or a regular arrangement. Bookings aren’t open yet, so [join the waiting list for Airbnb cleaning](waiting-list.html?service=Airbnb%20%26%20Short-Term%20Rental%20Cleaning) to hear first.",
    areas: "We’re based in Manchester and cover all ten boroughs of Greater Manchester: Manchester, Salford, Trafford, Stockport, Bolton, Bury, Oldham, Rochdale, Tameside and Wigan. Check your postcode on our [Areas we cover](locations/) page, or [join the waiting list](waiting-list.html) with your postcode. We’ll confirm coverage for your exact address when bookings open.",
    contact: "While we prepare to launch, the website doesn’t have a contact form, phone number or email address. Our [FAQ](faq.html) answers common questions, and people on the [waiting list](waiting-list.html) will hear from us when bookings open.",
    waitlist: "You can [join the waiting list](waiting-list.html) with your first name, email address, postcode and the service you’re interested in. It’s free, with no commitment, and we’ll email you when bookings open. You can unsubscribe at any time.",
    services: "We’ll offer seven services in three collections:\n\n- **Gleam Home:** Regular Domestic Cleaning, Deep Cleaning and Move-In & Move-Out Cleaning\n- **Gleam Work:** Office Cleaning, Communal Area Cleaning and Scheduled Commercial Cleaning\n- **Gleam Stay:** [Airbnb & Short-Term Rental Cleaning](services/airbnb-cleaning/)\n\n[Explore our services](services.html) to find the right fit.",
    privacy: "Our [privacy policy](privacy-policy.html) explains how [waiting list details](privacy-policy.html#waiting-list) are used and how this [assistant](privacy-policy.html#assistant) works. We don’t sell your details, and you can unsubscribe at any time.",
    about: "Gleam Team is a new Manchester cleaning company preparing to launch home, workplace and Airbnb cleaning, built on thoughtful care, dependable standards and clear communication. Read more on [Our Story](about.html).",
    general: "I can help with Gleam Team’s cleaning services, the areas we cover and our waiting list. You can [explore our services](services.html), read the [FAQ](faq.html) or [join the waiting list](waiting-list.html) to hear when bookings open.",
};

// Checked in order: the first match wins.
const TOPICS = [
    ["price", /\b(price|prices|pricing|cost|costs|how much|quote|rates?|charges?|fees?|cheap|expensive|afford|budget|per hour|hourly)\b|£/i],
    ["airbnb", /\b(airbnbs?|short[- ]?term|holiday let|serviced apartment|host|hosts|changeovers?|guests?)\b/i],
    ["launch", /\b(launch|launching|when (?:will|do|can|are)|open(?:ing)?|book|booking|bookings|availab(?:le|ility)|start date|dates?|slots?)\b/i],
    ["areas", /\b(areas?|cover|covered|coverage|postcodes?|where|location|manchester|salford|trafford|stockport|bolton|bury|oldham|rochdale|tameside|wigan|didsbury|chorlton|altrincham|sale|urmston|flixton|stretford|eccles|swinton|worsley|prestwich)\b|\b[a-z]{1,2}\d{1,2}[a-z]?\b/i],
    ["contact", /\b(contact|phone|telephone|call|email address|e-mail|address|speak|talk to|human|person|office hours)\b/i],
    ["waitlist", /\b(waiting list|wait list|waitlist|join|sign ?up|register|registration|subscribe|unsubscribe)\b/i],
    ["services", /\b(services?|offer|deep clean(?:ing)?|regular|domestic|homes?|houses?|flats?|offices?|workplaces?|communal|commercial|move[- ]?(?:in|out)|end of tenancy|one[- ]off)\b/i],
    ["privacy", /\b(privacy|personal data|gdpr|data protection|my data|cookies?)\b/i],
    ["about", /\b(who are you|about (?:you|gleam)|company|story|gleam team)\b/i],
];

/** A verified answer chosen from the visitor's latest message. */
export function fallbackReply(text = "") {
    const topic = TOPICS.find(([, re]) => re.test(text));
    return ANSWERS[topic ? topic[0] : "general"];
}

export function fallbackFor(topic) {
    return ANSWERS[topic] || ANSWERS.general;
}

// A price or currency amount anywhere in a reply.
const MONEY = /[£$€]\s?\d|\b\d+(?:\.\d+)?\s?(?:pounds|gbp|quid|p\/h|ph)\b|\bper (?:hour|room|visit|clean)\b|\b(?:an|per) hour\b/i;
// A date, month, year or timeframe (but not "as soon as").
const TIMEFRAME = /\b(?:january|february|march|april|june|july|august|september|october|november|december)\b|\b20\d\d\b|\b(?:next|this|later this|early|late) (?:week|month|year|spring|summer|autumn|winter|season)\b|\bin (?:a few|a couple of|\d+|two|three|four|several) (?:days|weeks|months)\b|(?<!as )\bsoon\b|\bshortly\b|\bwithin (?:days|weeks)\b/i;

/**
 * The website publishes no prices and no launch date, so a reply that
 * mentions either is replaced by the verified answer on that topic.
 * Returns the reply unchanged when it's safe, or the replacement.
 */
export function guardReply(reply) {
    if (MONEY.test(reply)) return { reply: ANSWERS.price, replaced: "price" };
    if (TIMEFRAME.test(reply)) return { reply: ANSWERS.launch, replaced: "timeframe" };
    return { reply, replaced: null };
}
