// Is the pasted text a client asking for work at all? Used before a brief is built (lib/pipeline.js, api/analyze.js).
//
// Conservative on purpose: refusing a real client is worse than building a thin brief from a pitch. Text is refused only
// when it has no ask in the writer's own name AND it is either a bare greeting or clearly a seller's pitch.

export const NOT_A_REQUEST_ERROR = "This doesn't look like a client request. Paste the client's message.";

const W = '(?<![\\p{L}\\p{N}])';
const E = '(?![\\p{L}\\p{N}])';
const re = (body) => new RegExp(`${W}(?:${body})${E}`, 'iu');
const JOB = 'websites?|web ?sites?|site|web ?page|landing page|page|store|shop|apps?|logos?|brand(?:ing)?|design|posters?|flyers?|banners?|brochures?|menu|videos?';
const MAKE = 'build|design|create|develop|redesign|revamp|rebuild|make|do|fix|set up|help';

// The writer wants something. Any one of these means "keep it", even inside a text full of selling words.
const ASKS = [
  // "I need", "we are looking for", "my shop needs", but not "if you need" and not "we want to help your business".
  re("(?<!you )(?:(?:i|we)(?:['’](?:m|re|d|ve)| am| are| would| have| had| also| just| really| currently| urgently)*|my [\\p{L} ]{1,30}|our [\\p{L} ]{1,30}) "
    + '(?:need|needs|want|wants|wanted|require|requires|like|love|looking for|searching for|asked for|hoping (?:for|to))'
    + '(?! to (?:help|offer|build (?:your|you)|design (?:your|you)|create (?:your|you)|work with|connect|introduce|show you))(?! (?:new )?(?:clients|customers|projects))'),
  re(`looking for (?:someone|somebody|a|an|help)`),
  // Commands and questions to the reader.
  re(`(?:can|could|would|will) you (?:please |also |kindly )*(?:${MAKE}|give|send|tell|quote|add|write)`),
  re(`(?:please|kindly|pls|plz) (?:${MAKE}|quote|write|add)`),
  re('help (?:me|us)'),
  re('(?:but|and|so|also) (?:need|want|require)'),
  re('how much (?:do|would|will|for|is|to)'),
  // A request with no verb: "Website for my studio", "need a logo".
  re(`(?:${JOB}) for (?:my|our)`),
  /(?:^|[.!?\n]\s*)(?:(?:hi|hello|hey)[\s,!.]+)?(?:need|want|looking for|require|build|make|create|design|develop|redo|fix)(?![\p{L}])(?! (?:your|you)(?![\p{L}]))/iu,
];

// Signals that the writer is selling. READER signals are about the reader's business; SELLER signals are about the
// writer's own trade, which a real client may mention too ("our clients", "we are a studio"), so they never decide alone.
const SELLER = 'i|we|our (?:team|agency|company|studio)|my (?:team|agency|company)';
const OFFER = new RegExp(`${W}(?:${SELLER})(?:['’](?:ll|d))?(?: (?:can|could|will|would|are|am|able|to|love|happy|glad|here|also|speciali[sz]e|in))* `
  + `(?:build|building|design|designing|create|creating|develop|developing|redesign|revamp|rebuild|boost|grow|help)${E}`
  + `[^.!?\\n]*?${W}(?:you|your|businesses|it for you|building|one for you)${E}`, 'iu');
const READER_SIGNALS = [
  OFFER,
  // "I came across your shop", "we noticed your website": watching the reader's business.
  re('(?:noticed|saw|seen|seeing|came across|come across|found|visited|reviewed|been following) (?:that )?your (?:[\\p{L}]+ )?(?:business|website|web site|site|shop|store|company|brand|restaurant|online presence)'),
  // "you don't have a website", "your website looks outdated".
  re("you (?:do not|don['’]?t) (?:currently |yet )?have (?:a |an |any )?(?:\\p{L}+ )?(?:website|site|app|logo|online presence|web presence)"),
  re('your (?:website|site|logo|brand|app|online presence) (?:looks|is|seems|feels|could|needs|deserves)'),
];
const SELLER_SIGNALS = [
  re("(?:my|our) (?:past |previous |recent )?(?:portfolio|packages|past projects|clients|case studies)|(?:attached|sharing|sending) (?:my|our) (?:portfolio|work|rates)"),
  re('(?:my|our) (?:past|previous|recent|completed) (?:work|projects)'),
  re("(?:i am|i['’]m|we are|we['’]re) (?:an? )?(?:[\\p{L}-]+ ){0,4}(?:developers?|designers?|agency|freelancer|studio)"),
  re('(?:our|my) (?:[\\p{L}]+ )?agency'),
  re("\\d+\\+? years(?:['’])? (?:of )?experience"),
];

const GREETING_WORDS = new Set(`hi hello hey hii hiii hola greetings good morning afternoon evening day night dear sir madam mam maam team there
how are you doing is it going hope well all everyone thanks thank thankyou thx ok okay yes no bye welcome nice to meet
doing fine great and the your`.trim().split(/\s+/));

const wordsOf = (text) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** @returns {boolean} false only for a bare greeting, or a pitch with no ask: two signals, at least one about the reader */
export function looksLikeClientRequest(text) {
  const s = String(text ?? '');
  const words = wordsOf(s);
  if (words.length && words.every((w) => GREETING_WORDS.has(w))) return false;
  if (ASKS.some((r) => r.test(s))) return true;
  const reader = READER_SIGNALS.filter((r) => r.test(s)).length;
  const seller = SELLER_SIGNALS.filter((r) => r.test(s)).length;
  return reader === 0 || reader + seller < 2;
}
