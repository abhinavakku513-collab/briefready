// Round 3, improvement 2: checklists for more project types and weighted type detection.
// All requests below are written for these tests; no real client names, phones or domains.
import { describe, it, expect } from 'vitest';
import {
  PROJECT_TYPES, PROJECT_TYPE_LABELS, getChecklist, detectProjectType,
  WEBSITE_CHECKLIST, GENERIC_CHECKLIST, MOBILE_APP_CHECKLIST, BRANDING_CHECKLIST, RESTAURANT_CHECKLIST,
} from '../checklists.js';
import { detectType, MIN_SCORE, MARGIN } from '../projectType.js';
import { verifyQuote } from '../verifier.js';
import { buildQuestions } from '../questions.js';

// Exact ids and order from docs/product/CHECKLISTS_ROUND3.md.
const EXPECTED_IDS = {
  mobile_app: ['platforms', 'core_features', 'user_accounts', 'payments', 'notifications', 'existing_systems',
    'design_direction', 'app_store_launch', 'budget', 'deadline', 'decision_maker'],
  branding: ['deliverable', 'brand_name', 'business_audience', 'where_used', 'style_references', 'colours',
    'concepts_revisions', 'files_ownership', 'budget', 'deadline', 'decision_maker'],
  restaurant: ['pages', 'menu_services', 'booking_ordering_features', 'business_info_socials', 'content_photos',
    'style_references', 'domain_hosting', 'budget', 'deadline', 'decision_maker'],
};
const EXPECTED_LABELS = {
  mobile_app: ['Platforms', 'Core features', 'User accounts', 'Payments', 'Notifications', 'Existing systems and backend',
    'Design direction', 'App store accounts and launch', 'Budget', 'Deadline', 'Decision maker'],
  branding: ['Deliverable', 'Brand name and tagline', 'Business and audience', 'Where used', 'Style and references', 'Colours',
    'Concepts and revisions', 'Files and ownership', 'Budget', 'Deadline', 'Decision maker'],
  restaurant: ['Pages', 'Menu or services', 'Booking, ordering and features', 'Business info and socials', 'Content and photos',
    'Style and references', 'Domain and hosting', 'Budget', 'Deadline', 'Decision maker'],
};

describe('new checklists', () => {
  it.each([
    ['mobile_app', MOBILE_APP_CHECKLIST, 11],
    ['branding', BRANDING_CHECKLIST, 11],
    ['restaurant', RESTAURANT_CHECKLIST, 10],
  ])('%s has the exact ids, labels and order from CHECKLISTS_ROUND3.md (%#)', (type, list, count) => {
    expect(list).toHaveLength(count);
    expect(list.map((c) => c.id)).toEqual(EXPECTED_IDS[type]);
    expect(list.map((c) => c.label)).toEqual(EXPECTED_LABELS[type]);
    expect(new Set(list.map((c) => c.id)).size).toBe(count);
    expect(getChecklist(type)).toBe(list);
  });

  it('website (10) and generic (6) are unchanged', () => {
    expect(WEBSITE_CHECKLIST).toHaveLength(10);
    expect(GENERIC_CHECKLIST).toHaveLength(6);
    expect(getChecklist('website')).toBe(WEBSITE_CHECKLIST);
    expect(getChecklist('generic')).toBe(GENERIC_CHECKLIST);
    expect(getChecklist('nonsense')).toBe(GENERIC_CHECKLIST);
  });

  it('every item of every checklist has a hint, keywords, a question and a unique priority', () => {
    for (const type of PROJECT_TYPES) {
      const list = getChecklist(type);
      expect([type, new Set(list.map((c) => c.priority)).size]).toEqual([type, list.length]);
      for (const c of list) {
        expect([type, c.id, typeof c.hint, c.keywords.length > 0]).toEqual([type, c.id, 'string', true]);
        expect([type, c.id, c.question.includes('?')]).toEqual([type, c.id, true]);
      }
    }
  });

  it('has a plain label for every type, in the order of the dropdown', () => {
    expect(PROJECT_TYPES).toEqual(['website', 'mobile_app', 'branding', 'restaurant', 'generic']);
    expect(PROJECT_TYPE_LABELS).toEqual({
      website: 'Website',
      mobile_app: 'Mobile app',
      branding: 'Logo and branding',
      restaurant: 'Restaurant or small business',
      generic: 'General',
    });
  });
});

describe('client questions for the new items', () => {
  it.each(['mobile_app', 'branding', 'restaurant'])('%s: one simple, deterministic question per open item, deadline first', (type) => {
    const list = getChecklist(type);
    const items = list.map((c) => ({ id: c.id, status: 'missing', quote: null }));
    const qs = buildQuestions(items, list);
    expect(qs).toHaveLength(list.length);
    expect(qs[0].itemId).toBe('deadline');
    expect(new Set(qs.map((q) => q.itemId))).toEqual(new Set(list.map((c) => c.id)));
    expect(buildQuestions(items, list)).toEqual(qs);
    for (const q of qs) {
      // Simple English: short sentences, no jargon from the checklist ids.
      expect([q.itemId, q.text.includes('_')]).toEqual([q.itemId, false]);
      expect([q.itemId, q.text.split(/\s+/).length <= 30]).toEqual([q.itemId, true]);
    }
  });

  it('an unclear new item quotes the client and uses the vague-word ladder', () => {
    const items = [{ id: 'style_references', status: 'unclear', quote: 'cute and fresh', vagueTerms: ['cute'] }];
    const [q] = buildQuestions(items, BRANDING_CHECKLIST);
    expect(q.text).toMatch(/^You wrote "cute and fresh"\. /);
    expect(q.text).not.toBe(`You wrote "cute and fresh". ${BRANDING_CHECKLIST.find((c) => c.id === 'style_references').question}`);
  });
});

describe('type detection: one per type', () => {
  it.each([
    ['mobile_app', 'We want an Android and iOS app for our tuition centre so students can see homework.'],
    ['mobile_app', 'Need an APK for our delivery boys, not on the Play Store.'],
    ['branding', 'Looking for a logo for our tea stall called Kettle Lane.'],
    ['branding', 'We need a brand identity: logo, colours and a visiting card.'],
    ['restaurant', 'We own a small cafe and need a website with our menu and opening hours.'],
    ['restaurant', 'Need a site for my hair salon with an enquiry form.'],
    ['restaurant', 'Website for our cycle repair workshop, with timings and address.'],
    ['website', 'Build a modern website quickly.'],
    ['website', 'We need a landing page for our new course.'],
    ['generic', 'Our office Wi-Fi and the shared printer keep dropping, please fix them this week.'],
  ])('%s: %s', (type, text) => {
    expect(detectProjectType(text)).toBe(type);
  });

  it('works when the type is never named: phones lean to mobile app', () => {
    expect(detectProjectType('My gym members should book classes from their phones.')).toBe('mobile_app');
  });

  it('a restaurant word inside an app or logo request does not win over the deliverable', () => {
    expect(detectProjectType('Design a logo for our cafe')).toBe('branding');
    expect(detectProjectType('Build an iOS app for our bakery so people can pre-order cakes.')).toBe('mobile_app');
  });

  it('an existing app mentioned in a website request does not make it an app project', () => {
    expect(detectProjectType('Need a landing page for our app launch ASAP.')).toBe('website');
  });
});

describe('"repair" and "workshop" are strong only next to a business word', () => {
  it.each([
    ['website', 'please repair our website'],
    ['website', 'Our workshop page on the website is broken, can you fix the website?'],
    ['restaurant', 'bike repair shop needs a site'],
    ['restaurant', 'Our car workshop wants a website with timings.'],
    ['restaurant', 'Need a site listing our repair services and prices.'],
    ['generic', 'Can you repair the leaking tap in our office?'],
  ])('%s: %s', (type, text) => {
    expect(detectProjectType(text)).toBe(type);
  });

  it('a lone "repair" is a weak word, a "repair shop" is a strong one', () => {
    expect(detectType('please repair our website').scores.restaurant).toBeLessThan(detectType('bike repair shop needs a site').scores.restaurant);
  });
});

describe('type detection: generic fallback', () => {
  it.each([
    'Please make something for our cafe, nothing fancy.',
    'Can you help us with some work next week?',
    'construction site safety report',
    'Need someone to sort out our accounts.',
    '',
  ])('falls back to generic: "%s"', (text) => {
    expect(detectProjectType(text)).toBe('generic');
  });

  it('falls back to generic when two types are too close', () => {
    const r = detectType('Our app and our website both have problems.');
    expect(r.type).toBe('generic');
    expect(r.fallback).toBe(true);
    expect(r.reasons).toEqual([]);
  });

  it('a top score below the minimum falls back to generic', () => {
    const r = detectType('Our members use their mobile a lot.');
    expect(r.scores.mobile_app).toBeLessThan(MIN_SCORE);
    expect(r.type).toBe('generic');
  });

  it('exports the thresholds it uses', () => {
    expect(MIN_SCORE).toBeGreaterThan(0);
    expect(MARGIN).toBeGreaterThan(0);
  });
});

describe('T21 and T22 (Round 2 bug: "website" anywhere picked the website checklist)', () => {
  it('T21: a clothing shop website stays website ("shop" is a weak word only)', () => {
    expect(detectProjectType('I need website for my clothing shop, selling kurtis and jeans online.')).toBe('website');
    expect(detectProjectType('We need a website for our clothing shop.')).toBe('website');
    expect(detectProjectType('I need website for Online cloth business selling\n\nMobile & Lap based model')).toBe('website');
  });

  it('T22: a CRM or email hosting fix goes to generic', () => {
    const crm = 'We are planning to set up an online CRM for our company. Please share the current website hosting '
      + 'provider and Cloudflare DNS access. We need separate hosting for the CRM without affecting the existing website.';
    expect(detectProjectType(crm)).toBe('generic');
    const mail = 'Our company emails stopped working after we moved web hosts. Please fix the MX records and get Outlook working.';
    expect(detectProjectType(mail)).toBe('generic');
  });
});

describe('detection reasons are real words from the request', () => {
  const samples = [
    'Need an app on the Play Store and the App Store for our gym.',
    'Looking for a LOGO and Branding for our shop.',
    'We run a Restaurant and want a site with our Menu and Table Booking.',
    'My gym members should book classes from their phones.',
    'Set up our CRM and fix DNS.',
  ];

  it.each(samples)('every reason quote verifies and sits at its span: %s', (text) => {
    const r = detectType(text);
    expect(r.reasons.length).toBeGreaterThan(0);
    for (const reason of r.reasons) {
      expect(text.slice(reason.span.start, reason.span.end)).toBe(reason.quote);
      const v = verifyQuote(text, reason.quote);
      expect(v.ok).toBe(true);
    }
  });

  it('keeps the client casing in the quote', () => {
    const r = detectType('Need an app on the Play Store for our gym.');
    expect(r.reasons.map((x) => x.quote)).toContain('Play Store');
  });

  it('shows at most 3 reasons and only for the chosen type', () => {
    const r = detectType('Build an iOS and Android app, on the Play Store and App Store, with an APK too.');
    expect(r.type).toBe('mobile_app');
    expect(r.reasons.length).toBeLessThanOrEqual(3);
  });

  it('is deterministic', () => {
    for (const t of samples) expect(detectType(t)).toEqual(detectType(t));
  });
});
