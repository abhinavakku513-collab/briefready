// Checklists (Round 1 plan, section 8.5; Round 3 types in docs/product/CHECKLISTS_ROUND3.md).
// Types: website (10), mobile_app (11), branding (11), restaurant (10, also small local businesses), generic (6).
//
// `priority` ranks client questions (1 = ask first). Order follows plan section 6.3:
// deadline, pages, content owner, budget, reference sites, then the rest.
// `keywords` are used by the offline extractor and by tests; the LLM gets `label` + `hint`.
// Keyword ORDER matters: the offline extractor tries keywords in order, so strong words come first.
// Avoid ambiguous words ("like", "by", "may", "quote") that cause false hits.
// `question` is the default question when the item is Missing.

// Approver: approval words only. "feedback", "review", "owner", "manager" and the like do not name who signs off
// ("customer feedback form" is a feature, "the owner" is often the business). Round 3 spec, Round 2 bug fixes.
import { detectType } from './projectType.js';

const APPROVER_KEYWORDS = ['approve', 'approves', 'approved', 'approval', 'sign off', 'sign-off', 'signs off',
  'final say', 'decides', 'decision maker', 'decision-maker'];

export const WEBSITE_CHECKLIST = [
  {
    id: 'deliverable', label: 'Deliverable', priority: 10,
    hint: 'What is being built (a website, landing page, online shop, redesign...).',
    keywords: ['website', 'web site', 'site', 'landing page', 'web page', 'webpage', 'online store', 'online shop', 'e-commerce', 'ecommerce', 'portfolio', 'blog', 'redesign', 'web app'],
    question: 'What exactly should be delivered: a new website, a redesign, a landing page, or an online shop?',
  },
  {
    id: 'pages', label: 'Pages / page count', priority: 2,
    hint: 'How many pages, or which pages (home, about, services, contact...).',
    keywords: ['page', 'pages', 'home', 'homepage', 'about', 'services', 'contact', 'gallery', 'faq', 'menu', 'sections', 'one-pager', 'single page'],
    question: 'Which pages do you need? A list of pages (or at least a page count) would help.',
  },
  {
    id: 'features', label: 'Features', priority: 6,
    hint: 'Functions the site must have (booking, contact form, payments, login, search, CMS...).',
    keywords: ['form', 'booking', 'book', 'payment', 'payments', 'checkout', 'cart', 'login', 'sign up', 'signup', 'search', 'newsletter', 'cms', 'blog', 'chat', 'calendar', 'map', 'integration', 'seo', 'analytics', 'multilingual', 'responsive', 'mobile'],
    question: 'Which features must the site have (for example a contact form, booking, payments, a blog, a login)?',
  },
  {
    id: 'content_owner', label: 'Content owner', priority: 3,
    hint: 'Who supplies the text, photos, logo and other content.',
    keywords: ['content', 'copy', 'text', 'photos', 'images', 'pictures', 'logo', 'copywriting', 'we will provide', 'we will send', 'we have', 'provide'],
    question: 'Who will supply the text, photos and logo, and when will they be ready?',
  },
  {
    id: 'design_direction', label: 'Design direction', priority: 7,
    hint: 'Style, colours, brand guidelines, look and feel.',
    keywords: ['modern', 'design', 'style', 'look and feel', 'colour', 'color', 'colours', 'colors', 'brand', 'branding', 'clean', 'minimal', 'minimalist', 'sleek', 'professional', 'elegant', 'theme', 'font', 'dark', 'premium'],
    question: 'How should it look? Any brand guidelines, colours or styles you want or want to avoid?',
  },
  {
    id: 'reference_sites', label: 'Reference sites', priority: 5,
    hint: 'Example sites the client likes or dislikes.',
    keywords: ['similar to', 'such as', 'reference', 'references', 'inspired', 'inspiration', 'competitor', 'competitors', 'www.', 'http', '.com', 'sites like', 'websites like', 'like amazon'],
    question: 'Can you share two or three websites you like, and say what you like about each?',
  },
  {
    id: 'deadline', label: 'Deadline', priority: 1,
    hint: 'When it must be live, and whether the date is fixed (tied to an event).',
    keywords: ['deadline', 'launch', 'live', 'due', 'before', 'quickly', 'asap', 'as soon as possible', 'urgent', 'soon', 'next week', 'next month', 'tomorrow', 'weeks', 'week', 'days', 'month', 'january', 'february', 'march', 'april', 'june', 'july', 'august', 'september', 'october', 'november', 'december'],
    question: 'What date does the site need to be live, and is that date fixed (for example tied to an event)?',
  },
  {
    id: 'budget', label: 'Budget', priority: 4,
    hint: 'Amount or range the client will pay.',
    keywords: ['budget', 'price', 'cost', 'pay', '$', '₹', '€', '£', 'rs', 'inr', 'usd', 'cheap', 'affordable'],
    question: 'What budget range do you have in mind for this project?',
  },
  {
    id: 'hosting_domain', label: 'Hosting and domain', priority: 8,
    hint: 'Who owns or buys the domain and hosting, existing platform.',
    keywords: ['hosting', 'host', 'domain', 'server', 'wordpress', 'shopify', 'wix', 'squarespace', 'webflow', 'godaddy', 'aws', 'already have'],
    question: 'Do you already have a domain and hosting? If not, who should buy and own them?',
  },
  {
    id: 'approver', label: 'Approver', priority: 9,
    hint: 'Who gives final approval or signs off the work.',
    keywords: APPROVER_KEYWORDS,
    question: 'Who will review the work and give final approval?',
  },
];

export const GENERIC_CHECKLIST = [
  {
    id: 'deliverable', label: 'Deliverable', priority: 6,
    hint: 'What is being produced.',
    // Offline labeller: "fix ...", "set up ...", "install ...", "migrate ...", "configure ...", "move ...",
    // "recover ..." name the job; the phrase is the quote (lib/extract/fake.js).
    actionVerbs: true,
    keywords: ['build', 'create', 'make', 'design', 'develop', 'write', 'app', 'logo', 'video', 'report', 'campaign', 'system', 'tool'],
    question: 'What exactly should be delivered at the end of this project?',
  },
  {
    id: 'scope', label: 'Scope / features', priority: 2,
    hint: 'What is included: features, quantities, formats.',
    keywords: ['feature', 'features', 'include', 'including', 'should', 'must', 'need', 'needs', 'want'],
    question: 'What should be included? A list of features, items or quantities would help.',
  },
  {
    id: 'deadline', label: 'Deadline', priority: 1,
    hint: 'When it is due, and whether the date is fixed.',
    keywords: ['deadline', 'launch', 'live', 'due', 'before', 'quickly', 'asap', 'as soon as possible', 'urgent', 'soon', 'next week', 'next month', 'tomorrow', 'weeks', 'week', 'days', 'month', 'january', 'february', 'march', 'april', 'june', 'july', 'august', 'september', 'october', 'november', 'december'],
    question: 'What is the deadline, and is it fixed?',
  },
  {
    id: 'budget', label: 'Budget', priority: 3,
    hint: 'Amount or range.',
    keywords: ['budget', 'price', 'cost', 'pay', '$', '₹', '€', '£', 'rs', 'inr', 'usd', 'cheap', 'affordable'],
    question: 'What budget range do you have in mind?',
  },
  {
    id: 'inputs', label: 'Inputs from client', priority: 4,
    hint: 'Material, access or content the client will provide.',
    keywords: ['content', 'provide', 'send', 'files', 'access', 'data', 'assets', 'photos', 'text', 'logo'],
    question: 'What material or access will you provide, and when?',
  },
  {
    id: 'approver', label: 'Approver', priority: 5,
    hint: 'Who gives final approval or signs off.',
    keywords: APPROVER_KEYWORDS,
    question: 'Who will review the work and give final approval?',
  },
];

// ---------------------------------------------------------------------------------------------------------------
// Round 3 checklists (docs/product/CHECKLISTS_ROUND3.md: ids, labels and order exactly as written there).
//
// Extra fields, read only by the offline extractor (lib/extract/fake.js); the model gets `label` + `hint` only:
// - `round3: true`  uncertain words ("maybe", "not sure", "if possible", ...) in the clause, or a change of mind
//                   ("actually", "no wait") in the sentence, make the item Unclear.
// - `concrete`      the combined-item rule: Confirmed only when the main part is concrete. A RegExp or a function,
//                   tested on the sentence that mentions the item. Without it, the Round 2 markers decide
//                   (a number, a date, an amount, a web address, a named tool).
// - `find`          a pattern that finds the value itself (a business name, "4-page"); a hit counts as concrete.
// - `quoteWord`     a Confirmed item quotes the matched word only ("logo"), like the website deliverable.
// ---------------------------------------------------------------------------------------------------------------

const COLOUR_WORDS = 'white|black|blue|red|green|yellow|pink|purple|orange|grey|gray|brown|teal|gold|golden|silver|cream|beige|maroon|navy|pastel|turquoise';
const COLOUR_RE = new RegExp(`\\b(?:${COLOUR_WORDS})\\b`, 'i');
// A named reference: "like Daily Grind", "similar to Maple Bowl's site", or a web address. The name must start
// with a capital letter, so "like a sleek tech brand" is not a reference.
const REFERENCE_RE = /\b(?:[Ll]ike|[Ss]imilar to|[Ii]nspired by)\s+(?:the\s+)?[A-Z][\w'&]*|https?:\/\/|\bwww\./;
const countDistinct = (re, s) => new Set((s.match(re) ?? []).map((m) => m.toLowerCase())).size;

const R3_BUDGET = {
  id: 'budget', label: 'Budget', round3: true,
  hint: 'Amount or range the client will pay.',
  keywords: ['budget', 'price', 'cost', '$', '₹', '€', '£', 'rs', 'inr', 'usd', 'lakh', 'lakhs', 'cheap', 'affordable'],
  concrete: /\d|[$₹€£]|\b(?:rs|inr|usd)\b|\blakhs?\b/i,
  question: 'What budget do you have in mind? An amount or a range is fine.',
};
const MONTHS = /\b(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\b/;
const R3_DEADLINE = {
  id: 'deadline', label: 'Deadline', round3: true,
  hint: 'The date it must be ready, and whether that date is fixed.',
  // Time words first, so "check live stock" or "2 hours before a booking" is not taken for the deadline.
  keywords: ['deadline', 'end of next month', 'end of this month', 'end of the month', 'end of the week', 'next week',
    'next month', 'tomorrow', 'january', 'february', 'march', 'april', 'june', 'july', 'august', 'september', 'october',
    'november', 'december', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'weeks', 'days',
    'launch', 'live', 'due', 'ready', 'before', 'quickly', 'fast', 'asap', 'as soon as possible', 'urgent', 'soon'],
  // A date, a number ("in 2 weeks") or a fixed end point ("by end of next month"). "Next month" alone is not.
  concrete: (s) => /\d/.test(s) || MONTHS.test(s) || /\bend of (?:the|this|next) (?:month|week|year|quarter)\b|\btomorrow\b|\bthis weekend\b/i.test(s),
  question: 'What date do you need this by, and is that date fixed?',
};
const R3_DECISION_MAKER = {
  id: 'decision_maker', label: 'Decision maker', round3: true,
  hint: 'The one person or role who gives final approval.',
  keywords: [...APPROVER_KEYWORDS, 'approving', 'final decision'],
  concrete: /\b(?:I|me|myself)\b|\b(?:[Cc]o-founder|[Ff]ounder|[Pp]artner|[Oo]wner|[Mm]anager|[Dd]irector|[Bb]oss)\b|\bDr\.?\s+[A-Z]|\b[A-Z][a-z]+\s+(?:will|handles|himself|herself|decides|approves)\b/,
  question: 'Who will give the final approval? Please name one person.',
};

const STYLE_KEYWORDS = ['similar to', 'inspired', 'reference', 'references', 'style', 'theme', 'vintage', 'earthy',
  'minimal', 'minimalist', 'modern', 'clean', 'sleek', 'premium', 'elegant', 'professional', 'cute', 'calm', 'nice',
  'traditional', 'hand-drawn', 'rustic', 'cosy', 'cozy', 'bright', 'dark', 'look', 'feel', 'fancy', 'like'];

export const MOBILE_APP_CHECKLIST = [
  {
    id: 'platforms', label: 'Platforms', priority: 2, round3: true,
    hint: 'iOS, Android or both.',
    keywords: ['ios', 'android', 'android-only', 'iphone', 'both platforms', 'cross-platform', 'platform', 'platforms'],
    concrete: /\b(?:ios|android)\b/i,
    question: 'Should the app work on Android, iPhone (iOS), or both?',
  },
  {
    id: 'core_features', label: 'Core features', priority: 3, round3: true,
    hint: 'The named things users must be able to do in the app (including offline use).',
    keywords: ['features', 'feature', 'book', 'order', 'check', 'submit', 'track', 'scan', 'upload', 'chat', 'browse', 'buy', 'view'],
    // Named features: at least two things the user can do, in one sentence.
    concrete: (s) => countDistinct(/\b(?:book|order|check|submit|track|scan|upload|chat|browse|buy|view|pay|create|log in|share|search)\b/gi, s) >= 2,
    question: 'What are the main things people must be able to do in the app? A short list is enough.',
  },
  {
    id: 'user_accounts', label: 'User accounts', priority: 6, round3: true,
    hint: 'Whether users need to log in or sign up.',
    keywords: ['log in', 'login', 'sign up', 'sign-up', 'signup', 'account', 'accounts', 'register', 'members', 'member', 'profile'],
    concrete: /\blog\s?in\b|\bsign[\s-]?up\b|\baccounts?\b|\bregister\b/i,
    question: 'Do users need to log in or create an account? If yes, how should they sign up?',
  },
  {
    id: 'payments', label: 'Payments', priority: 7, round3: true,
    hint: 'UPI, card, subscriptions, or no payments in the app.',
    keywords: ['payments', 'payment', 'pay', 'upi', 'card', 'subscription', 'subscriptions', 'in-app payments', 'passes', 'buy'],
    concrete: /\bupi\b|\bcards?\b|subscription|\bno\b[^.]*\bpayments?\b|razorpay|stripe|paypal|\bcash\b/i,
    question: 'Will people pay inside the app? If yes, how: UPI, card, or a subscription?',
  },
  {
    id: 'notifications', label: 'Notifications', priority: 10, round3: true,
    hint: 'Push notifications yes or no, and what they are for.',
    keywords: ['notifications', 'notification', 'push', 'reminders', 'reminder', 'alerts', 'alert', 'sms'],
    concrete: /\b(?:before|after|when|for|about)\b|\d/i,
    question: 'Should the app send notifications? If yes, what should they be about?',
  },
  {
    id: 'existing_systems', label: 'Existing systems and backend', priority: 5, round3: true,
    hint: 'The system or data the app connects to (backend, billing software, spreadsheet).',
    keywords: ['backend', 'back end', 'existing system', 'spreadsheet', 'excel', 'google sheets', 'software', 'database',
      'api', 'connects', 'connect', 'integrate', 'integration', 'erp', 'crm', 'tally'],
    concrete: /spreadsheet|excel|google sheets|billing software|tally|database|\berp\b|\bcrm\b|\bapi\b/i,
    question: 'Does the app need to connect to any system you already use, such as billing software or a spreadsheet?',
  },
  {
    id: 'design_direction', label: 'Design direction', priority: 9, round3: true,
    hint: 'A named style, colours, or apps the client likes.',
    keywords: [...STYLE_KEYWORDS.filter((k) => k !== 'like'), 'ui', 'design', 'colour', 'color', 'colours', 'colors', 'like'],
    concrete: (s) => COLOUR_RE.test(s) || REFERENCE_RE.test(s),
    question: 'Can you name one or two apps whose look you like, or the colours you want?',
  },
  {
    id: 'app_store_launch', label: 'App store accounts and launch', priority: 8, round3: true,
    hint: 'Which stores, and whose developer accounts are used to publish.',
    keywords: ['play store', 'app store', 'google play', 'apple', 'developer account', 'apk', 'publish'],
    concrete: /\bapk\b|(?:our|my|your|own|client'?s?)\s+(?:developer\s+)?accounts?\b|\bboth stores\b/i,
    question: 'Which app stores should it be on, and whose developer accounts will we use to publish it?',
  },
  { ...R3_BUDGET, priority: 4 },
  { ...R3_DEADLINE, priority: 1 },
  { ...R3_DECISION_MAKER, priority: 11 },
];

const USE_RE = /\b(?:signboard|signage|instagram|facebook|packaging|pouches|labels|visiting cards?|business cards?|website|social media|whatsapp|stationery|menu cards?|t-shirts|merch|letterheads?|pads|profile pic|bags|boxes|banners?)\b/gi;

export const BRANDING_CHECKLIST = [
  {
    id: 'deliverable', label: 'Deliverable', priority: 2, round3: true, quoteWord: true,
    hint: 'A logo only, or a full identity or brand kit.',
    keywords: ['logo refresh', 'logo', 'logos', 'brand kit', 'brand identity', 'visual identity', 'brand book', 'branding', 'rebrand', 'identity'],
    concrete: /\blogos?\b|brand kit|identity|brand book/i,
    question: 'What do you need: a logo only, or a full brand kit (logo, colours, fonts, cards)?',
  },
  {
    id: 'brand_name', label: 'Brand name and tagline', priority: 3, round3: true,
    hint: 'The exact text of the name (and tagline) in the logo.',
    find: /\b(?:called|named)\s+[A-Z][\w'&]*(?:\s+[A-Z][\w'&]*)*|\b[A-Z][a-z]+'s(?:\s+[A-Z][\w'&]*)+/,
    keywords: ['brand name', 'tagline', 'name', 'called', 'named'],
    concrete: /\b(?:called|named)\s+[A-Z]|\b[A-Z][a-z]+'s\s+[A-Z]/,
    question: 'What is the exact name that should appear in the logo, and is there a tagline?',
  },
  {
    id: 'business_audience', label: 'Business and audience', priority: 10, round3: true,
    hint: 'What the business does and who it serves.',
    keywords: ['target', 'audience', 'crowd', 'customers', 'patients', 'clients', 'users', 'students', 'families', 'business', 'label', 'company'],
    concrete: /\b(?:target|audience|crowd|patients|customers|clients|families|students|kids|children|women|men|mens|youth|young|seniors?|senior citizens)\b/i,
    question: 'What does your business do, and who are your main customers?',
  },
  {
    id: 'where_used', label: 'Where used', priority: 5, round3: true,
    hint: 'Named places the logo will go (signboard, Instagram, packaging).',
    keywords: ['signboard', 'signage', 'instagram', 'packaging', 'pouches', 'labels', 'visiting card', 'business card',
      'social media', 'whatsapp', 'stationery', 'menu card', 'merch', 'used on', 'go on', 'print'],
    concrete: (s) => countDistinct(USE_RE, s) >= 2,
    question: 'Where will the logo be used? For example a signboard, Instagram, packaging or visiting cards.',
  },
  {
    id: 'style_references', label: 'Style and references', priority: 6, round3: true,
    hint: 'Example brands or links the client likes, or a named style.',
    keywords: STYLE_KEYWORDS,
    concrete: REFERENCE_RE,
    question: 'Can you share two or three logos or brands you like, and say what you like about them?',
  },
  {
    id: 'colours', label: 'Colours', priority: 8, round3: true,
    hint: 'Named colours.',
    keywords: [...COLOUR_WORDS.split('|'), 'colours', 'colors', 'colour', 'color', 'palette'],
    concrete: COLOUR_RE,
    question: 'Which colours would you like, and are there any colours to avoid?',
  },
  {
    id: 'concepts_revisions', label: 'Concepts and revisions', priority: 9, round3: true,
    hint: 'How many first options, and how many rounds of changes.',
    keywords: ['concepts', 'concept', 'options', 'revisions', 'revision', 'rounds', 'edits', 'changes', 'drafts'],
    concrete: /\b(?:\d+|one|two|three|four|five)\s+(?:rounds?|revisions?)\b/i,
    question: 'How many first designs would you like to see, and how many rounds of changes?',
  },
  {
    id: 'files_ownership', label: 'Files and ownership', priority: 7, round3: true,
    hint: 'File types (SVG, PNG, print) and who owns the final files.',
    keywords: ['ownership', 'source files', 'files', 'file', 'svg', 'png', 'pdf', 'vector', 'print-ready', 'jpg'],
    concrete: /ownership|\bowns?\s+the\b|source files|copyright|\brights\b/i,
    question: 'Which file types do you need (for example SVG, PNG, print PDF), and will you own the final files?',
  },
  { ...R3_BUDGET, priority: 4 },
  { ...R3_DEADLINE, priority: 1 },
  { ...R3_DECISION_MAKER, priority: 11 },
];

// Restaurant or small business site: also salons, clinics, repair shops and other local businesses.
export const RESTAURANT_CHECKLIST = [
  {
    id: 'pages', label: 'Pages', priority: 2, round3: true,
    hint: 'A page list or a page count.',
    find: /\b\d+[- ]?pages?\b|\b(?:one|single)[- ]page(?:r)?\b/i,
    keywords: ['pages', 'page', 'one-pager', 'homepage', 'sections'],
    concrete: /\b\d+[- ]?pages?\b|\b(?:one|single)[- ]page|\b(?:home|about|contact|gallery|menu|services)\b[^.]*,[^.]*\b(?:home|about|contact|gallery|menu|services|catering|blog|events)\b/i,
    question: 'Which pages do you need? A list of pages, or at least how many, would help.',
  },
  {
    id: 'menu_services', label: 'Menu or services', priority: 6, round3: true,
    hint: 'What is listed (menu, services, prices) and in what form (photos, PDF).',
    keywords: ['menu', 'services', 'service list', 'price list', 'treatments', 'dishes', 'products'],
    concrete: /\b(?:pdf|word doc|doc|document|excel|sheet|full menu|menu card)\b/i,
    question: 'What should the menu or service list show, and can you send it (for example as a PDF or photos)?',
  },
  {
    id: 'booking_ordering_features', label: 'Booking, ordering and features', priority: 7, round3: true,
    hint: 'Named features: table booking, online order, enquiry form, Google review link, QR code.',
    keywords: ['table booking', 'book a table', 'booking', 'reservation', 'reservations', 'enquiry form', 'inquiry form',
      'contact form', 'online ordering', 'online order', 'order online', 'ordering', 'whatsapp', 'qr code', 'review link',
      'pay online', 'chat button', 'form'],
    concrete: /table booking|booking form|book a table|reservations?|enquiry form|inquiry form|contact form|whatsapp|qr code|order online|online order(?:ing)?|review link|chat button|pay online/i,
    question: 'Which features do you need, for example table booking, online orders, an enquiry form or a WhatsApp button?',
  },
  {
    id: 'business_info_socials', label: 'Business info and socials', priority: 8, round3: true,
    hint: 'Address or map link (hours, phone, WhatsApp and social links are side parts).',
    keywords: ['address', 'location', 'located', 'google maps', 'map', 'find us', 'opening hours', 'timings', 'hours',
      'instagram', 'facebook', 'social', 'reviews', 'phone number'],
    concrete: /\baddress\b|\blocation\b|\blocated\b|\bmaps?\b/i,
    question: 'What is the address or Google Maps link, and which opening hours, phone number and social links should we show?',
  },
  {
    id: 'content_photos', label: 'Content and photos', priority: 3, round3: true,
    hint: 'Who sends the text and the photos.',
    keywords: ['photos', 'photo', 'pictures', 'images', 'text', 'content', 'copy', 'writing'],
    concrete: /\b(?:i|we)\s+(?:will|'ll|can|have)\b|ready to send|\bwill (?:send|share)\b|need help writing|\byou (?:will )?(?:write|take)\b/i,
    question: 'Who will send the text and the photos, and when will they be ready?',
  },
  {
    id: 'style_references', label: 'Style and references', priority: 5, round3: true,
    hint: 'Example sites the client likes, or a named style.',
    keywords: STYLE_KEYWORDS,
    concrete: REFERENCE_RE,
    question: 'Can you share two or three websites you like, and say what you like about each?',
  },
  {
    id: 'domain_hosting', label: 'Domain and hosting', priority: 9, round3: true,
    hint: 'An existing domain, or who buys it, and hosting.',
    keywords: ['domain', 'hosting', 'host', 'server', 'godaddy', 'wordpress'],
    concrete: /already\s+(?:have|bought|own|got)|(?:dont|don't|do not)\s+have|need\s+(?:hosting|a domain)|please include|we have (?:a|our) domain/i,
    question: 'Do you already have a domain name and hosting? If not, who should buy and own them?',
  },
  { ...R3_BUDGET, priority: 4 },
  { ...R3_DEADLINE, priority: 1 },
  { ...R3_DECISION_MAKER, priority: 10 },
];

// ---------------------------------------------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------------------------------------------

/** In the order of the dropdown. */
export const PROJECT_TYPES = ['website', 'mobile_app', 'branding', 'restaurant', 'generic'];

export const PROJECT_TYPE_LABELS = {
  website: 'Website',
  mobile_app: 'Mobile app',
  branding: 'Logo and branding',
  restaurant: 'Restaurant or small business',
  generic: 'General',
};

const CHECKLISTS = {
  website: WEBSITE_CHECKLIST,
  mobile_app: MOBILE_APP_CHECKLIST,
  branding: BRANDING_CHECKLIST,
  restaurant: RESTAURANT_CHECKLIST,
  generic: GENERIC_CHECKLIST,
};

/** Weighted keyword detection (lib/projectType.js). @returns {'website'|'mobile_app'|'branding'|'restaurant'|'generic'} */
export function detectProjectType(text) {
  return detectType(text).type;
}

export function getChecklist(projectType) {
  return Object.hasOwn(CHECKLISTS, projectType) ? CHECKLISTS[projectType] : GENERIC_CHECKLIST;
}
