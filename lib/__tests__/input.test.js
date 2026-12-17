import { describe, it, expect } from 'vitest';
import { checkInput, hasWords, EMPTY_ERROR, NO_WORDS_ERROR, NOT_TEXT_ERROR } from '../input.js';

const NOT_ENGLISH = 'This does not look like English. BriefReady v1 is tuned for English, so labels may be wrong.';
const SHORT = 'Very short request. Most items will be Missing.';

const words = (n) => Array.from({ length: n }, () => 'word').join(' ');

describe('checkInput: errors', () => {
  it('rejects empty text', () => {
    const r = checkInput('');
    expect(r.ok).toBe(false);
    expect(r.error).toBeTruthy();
    expect(r.wordCount).toBe(0);
    expect(r.warnings).toEqual([]);
  });
  it('rejects whitespace-only text', () => {
    const r = checkInput('  \n\t  ');
    expect(r.ok).toBe(false);
    expect(r.error).toBeTruthy();
  });
  it('rejects non-strings', () => {
    for (const v of [undefined, null, 42, {}, ['a']]) {
      const r = checkInput(v);
      expect(r.ok).toBe(false);
      expect(r.error).toBeTruthy();
      expect(r.warnings).toEqual([]);
    }
  });
  // Round 3 P5: a wrong type is not "empty", and text with no letters or digits has nothing to label.
  it('says "paste a request" for a missing value and "plain text" for a wrong type', () => {
    for (const v of [undefined, null]) expect(checkInput(v).error).toBe(EMPTY_ERROR);
    for (const v of [42, true, {}, ['a']]) expect(checkInput(v).error).toBe(NOT_TEXT_ERROR);
  });
  it.each([
    ['emojis only', '🙂🙂 🔥🚀'],
    ['symbols only', '!!! ??? *** --- ###'],
    ['arrows and stars', '→ ★ ✓ … ©'],
    ['zero-width spaces and emoji', '​​ 🎉 ✨'],
    ['a flag and a family emoji', '🇬🇧 👨‍👩‍👧'],
  ])('rejects %s with a plain message', (_name, text) => {
    const r = checkInput(text);
    expect(r.ok).toBe(false);
    expect(r.error).toBe(NO_WORDS_ERROR);
    expect(r.warnings).toEqual([]);
  });
  it.each(['5', 'Logo 🙂', 'Necesitamos una web', '我们需要一个网站', '¿Precio?'])('accepts %j: it has a letter or a digit', (text) => {
    expect(checkInput(text).ok).toBe(true);
  });
  it('hasWords is the same check on its own', () => {
    expect(hasWords('🙂 !!!')).toBe(false);
    expect(hasWords('ok 🙂')).toBe(true);
    expect(hasWords(42)).toBe(false);
  });
  it('accepts exactly 3,000 words', () => {
    const r = checkInput(words(3000));
    expect(r.ok).toBe(true);
    expect(r.wordCount).toBe(3000);
    expect(r.error).toBeUndefined();
  });
  it('rejects 3,001 words with the exact message', () => {
    const r = checkInput(words(3001));
    expect(r.ok).toBe(false);
    expect(r.wordCount).toBe(3001);
    expect(r.error).toBe('The request is 3,001 words. The limit is 3,000. Paste the request only, without quoted replies.');
  });
  it('honours a custom maxWords', () => {
    expect(checkInput('one two three four five', { maxWords: 4 }).ok).toBe(false);
    expect(checkInput('one two three four', { maxWords: 4 }).ok).toBe(true);
  });
});

describe('checkInput: warnings', () => {
  it('warns on Spanish text (evals T19) but stays ok', () => {
    const r = checkInput('Hola, necesitamos una página web moderna para nuestro restaurante, rápido por favor.');
    expect(r.ok).toBe(true);
    expect(r.warnings).toContain(NOT_ENGLISH);
  });
  it('warns when most letters are not ASCII, even without spaces', () => {
    const r = checkInput('我们需要一个现代化的网站，请尽快完成。');
    expect(r.ok).toBe(true);
    expect(r.warnings).toContain(NOT_ENGLISH);
  });
  it('does not warn on a detailed English request (evals T06)', () => {
    const r = checkInput('We run a dental clinic in Pune and need a 5 page website: Home, About, Services, Team and Contact. The contact page needs a booking form that emails reception.');
    expect(r.ok).toBe(true);
    expect(r.warnings).toEqual([]);
  });
  it('does not warn on messy English (evals T20)', () => {
    const r = checkInput('hi pls make website  !!! for shop... like amazon but smaller lol, pay later ok?? need by next week');
    expect(r.warnings).not.toContain(NOT_ENGLISH);
  });
  it('does not run the common-word check under 8 words (worked example)', () => {
    const r = checkInput('Build a modern website quickly.');
    expect(r.wordCount).toBe(5);
    expect(r.warnings).toEqual([]);
  });
  it('warns on very short requests (< 4 words)', () => {
    const r = checkInput('Need a website');
    expect(r.ok).toBe(true);
    expect(r.wordCount).toBe(3);
    expect(r.warnings).toContain(SHORT);
  });
  it('does not give the short warning at 4 words', () => {
    expect(checkInput('Need a website please').warnings).not.toContain(SHORT);
  });
});
