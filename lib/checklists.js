// Checklists (Round 1 plan, section 8.5). Website is the one project type supported well;
// everything else uses the smaller generic checklist.
//
// `priority` ranks client questions (1 = ask first). Order follows plan section 6.3:
// deadline, pages, content owner, budget, reference sites, then the rest.
// `keywords` are used by the offline extractor and by tests; the LLM gets `label` + `hint`.
// Keyword ORDER matters: the offline extractor tries keywords in order, so strong words come first.
// Avoid ambiguous words ("like", "by", "may", "quote") that cause false hits.
// `question` is the default question when the item is Missing.

// Approver: approval words only. "feedback", "review", "owner", "manager" and the like do not name who signs off
// ("customer feedback form" is a feature, "the owner" is often the business). Round 3 spec, Round 2 bug fixes.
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

const WEBSITE_RE = /\b(web ?site|landing page|web ?page|homepage|home page|online (store|shop)|e-?commerce|wordpress|shopify|wix|squarespace|webflow|portfolio site|web app)\b/i;
// The bare word "site" counts as a website unless a non-web word comes right before it
// ("construction site", "job site", "crash site", ...).
const NON_WEB_BEFORE_SITE = 'construction|building|job|work|camp|camping|dig|excavation|crash|scene|historic|archaeological';
const BARE_SITE_RE = new RegExp(`(?<![\\w-])(?<!(?<![\\w-])(?:${NON_WEB_BEFORE_SITE})[\\s-]+)site(?![\\w-])`, 'i');

/** @returns {'website' | 'generic'} */
export function detectProjectType(text) {
  const s = String(text ?? '');
  return WEBSITE_RE.test(s) || BARE_SITE_RE.test(s) ? 'website' : 'generic';
}

export function getChecklist(projectType) {
  return projectType === 'website' ? WEBSITE_CHECKLIST : GENERIC_CHECKLIST;
}
