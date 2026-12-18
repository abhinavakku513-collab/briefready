// Status visuals (docs/product/DESIGN.md §2). Never colour alone: every status has an icon (a name in components/Icon.jsx) and a word, and
// highlights differ by underline style. Class strings are written out in full so Tailwind can find them.

export const STATUS_ORDER = ['confirmed', 'unclear', 'missing', 'unverified'];

export const STATUS = {
  confirmed: {
    icon: 'check',
    word: 'Confirmed',
    badge: 'bg-emerald-50 text-emerald-800 ring-emerald-300',
    quote: 'border-emerald-600',
  },
  unclear: {
    icon: 'question',
    word: 'Unclear',
    badge: 'bg-amber-50 text-amber-900 ring-amber-300',
    quote: 'border-amber-600',
  },
  missing: {
    icon: 'dash',
    word: 'Missing',
    badge: 'bg-slate-100 text-slate-700 ring-slate-300',
    quote: '',
  },
  unverified: {
    icon: 'warning',
    word: 'Unverified',
    badge: 'bg-rose-50 text-rose-800 ring-rose-300',
    quote: '',
  },
};

// Highlight styles for <mark> in the original request.
export const MARK_CLASS = {
  confirmed:
    'rounded-sm bg-emerald-50 text-emerald-800 underline decoration-solid decoration-2 decoration-emerald-700 underline-offset-2',
  unclear:
    'rounded-sm bg-amber-50 text-amber-900 underline decoration-dashed decoration-2 decoration-amber-700 underline-offset-2',
  vague: 'underline decoration-dotted decoration-2 decoration-slate-700 underline-offset-4',
  // A vague word inside a quoted phrase keeps the item's underline and adds a dotted line below it.
  vagueInItem: 'border-b-2 border-dotted border-slate-700 pb-0.5',
};
