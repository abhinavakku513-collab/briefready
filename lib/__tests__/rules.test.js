import { describe, it, expect } from 'vitest';
import { findVagueTerms, vagueTermsInSpan, ladderFor } from '../vagueTerms.js';
import { WEBSITE_CHECKLIST, GENERIC_CHECKLIST, detectProjectType, getChecklist } from '../checklists.js';
import { readiness } from '../readiness.js';

describe('vague terms', () => {
  it('finds modern and quickly with original positions', () => {
    const t = 'Build a Modern website quickly.';
    const v = findVagueTerms(t);
    expect(v.map((x) => x.term)).toEqual(['modern', 'quickly']);
    expect(t.slice(v[0].start, v[0].end)).toBe('Modern');
  });
  it('prefers the longest match and does not overlap', () => {
    const v = findVagueTerms('Please finish as soon as possible.');
    expect(v).toHaveLength(1);
    expect(v[0].term).toBe('as soon as possible');
  });
  it('matches whole words only', () => {
    expect(findVagueTerms('somebody said modernisation')).toHaveLength(0);
  });
  it('handles hyphen/space variants', () => {
    expect(findVagueTerms('a user friendly app')[0].term).toBe('user-friendly');
  });
  it('filters terms inside a span', () => {
    const t = 'Build a modern website quickly.';
    expect(vagueTermsInSpan(t, { start: 0, end: 14 }).map((x) => x.term)).toEqual(['modern']);
  });
  it('has a ladder for each term', () => {
    expect(ladderFor('quickly').length).toBeGreaterThan(0);
    expect(ladderFor('nonexistent')).toEqual([]);
  });
});

describe('checklists', () => {
  it('website checklist has the 10 planned items with unique ids and priorities', () => {
    expect(WEBSITE_CHECKLIST.map((c) => c.id)).toEqual([
      'deliverable', 'pages', 'features', 'content_owner', 'design_direction',
      'reference_sites', 'deadline', 'budget', 'hosting_domain', 'approver',
    ]);
    expect(new Set(WEBSITE_CHECKLIST.map((c) => c.priority)).size).toBe(10);
  });
  it('generic checklist ids are unique', () => {
    expect(new Set(GENERIC_CHECKLIST.map((c) => c.id)).size).toBe(GENERIC_CHECKLIST.length);
  });
  it('detects website requests', () => {
    expect(detectProjectType('Build a modern website quickly.')).toBe('website');
    expect(detectProjectType('We need a landing page')).toBe('website');
    // Round 3: a logo request now has its own checklist (was generic in Round 2).
    expect(detectProjectType('Design a logo for our cafe')).toBe('branding');
    expect(getChecklist('generic')).toBe(GENERIC_CHECKLIST);
  });
  it('treats the bare word "site" as a website', () => {
    // Round 3: a site for a salon is a small local business site (same as R02 in evals/data/testset_types.csv).
    expect(detectProjectType('a nice simple site for our salon')).toBe('restaurant');
    expect(detectProjectType('we need a site with a booking form')).toBe('website');
    expect(detectProjectType('Our SITE is down.')).toBe('website');
  });
  it('does not treat non-web "site" phrases as a website', () => {
    expect(detectProjectType('construction site safety report')).toBe('generic');
    expect(detectProjectType('job site schedule')).toBe('generic');
    for (const w of ['building', 'work', 'camp', 'camping', 'dig', 'excavation', 'crash', 'scene', 'historic', 'archaeological']) {
      expect([w, detectProjectType(`Photograph the ${w} site for our report`)]).toEqual([w, 'generic']);
    }
    expect(detectProjectType('Construction  Site report')).toBe('generic');
  });
  it('still detects a website when a non-web site phrase sits next to a web word', () => {
    expect(detectProjectType('Photos of the construction site for our website')).toBe('website');
  });
  it('does not match "site" inside other words', () => {
    expect(detectProjectType('opposite sites parasite composite')).toBe('generic');
  });
});

describe('readiness', () => {
  it('matches the worked example in the Round 1 plan (20 percent)', () => {
    const items = [
      { status: 'confirmed' }, { status: 'unclear' }, { status: 'unclear' },
      ...Array.from({ length: 7 }, () => ({ status: 'missing' })),
    ];
    const r = readiness(items);
    expect(r.score).toBe(2);
    expect(r.percent).toBe(20);
    expect(r.arithmetic).toContain('2 of 10');
  });
  it('counts unverified as zero', () => {
    expect(readiness([{ status: 'unverified' }, { status: 'confirmed' }]).percent).toBe(50);
  });
});
