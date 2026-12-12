import { describe, it, expect, afterEach, vi } from 'vitest';
import { appendTranscript, getSpeechRecognition, speechErrorMessage } from './speech.js';

describe('appendTranscript', () => {
  it('starts an empty box without a leading space', () => {
    expect(appendTranscript('', ' build a website ')).toBe('build a website');
  });

  it('puts exactly one space between pieces', () => {
    expect(appendTranscript('Build a site', 'with five pages')).toBe('Build a site with five pages');
    expect(appendTranscript('Build a site ', ' with five pages')).toBe('Build a site with five pages');
    expect(appendTranscript('Build a site   ', '  with five pages')).toBe('Build a site with five pages');
  });

  it('collapses double spaces in the spoken piece only, and keeps typed text as it is', () => {
    expect(appendTranscript('Pages:  home\n\n- about', 'and   a  blog')).toBe('Pages:  home\n\n- about and a blog');
  });

  it('keeps a line break at the end of the typed text and adds no space after it', () => {
    expect(appendTranscript('First line\n', 'second line')).toBe('First line\nsecond line');
  });

  it('changes nothing when the piece is empty', () => {
    expect(appendTranscript('Typed text ', '   ')).toBe('Typed text ');
    expect(appendTranscript('Typed text', undefined)).toBe('Typed text');
  });
});

describe('speechErrorMessage', () => {
  it('explains a blocked microphone and silence', () => {
    expect(speechErrorMessage('not-allowed')).toBe("Microphone is blocked. Allow it in the browser's address bar and try again.");
    expect(speechErrorMessage('no-speech')).toBe('No speech heard. Try again.');
  });

  it('has a plain message for network and service errors', () => {
    expect(speechErrorMessage('network')).toMatch(/speech service/);
    expect(speechErrorMessage('service-not-allowed')).toBe(speechErrorMessage('network'));
  });

  it('has one generic message for anything else, without showing the code', () => {
    const generic = speechErrorMessage('audio-capture');
    expect(generic).not.toContain('audio-capture');
    expect(speechErrorMessage(undefined)).toBe(generic);
    expect(generic).not.toBe(speechErrorMessage('network'));
  });
});

describe('getSpeechRecognition', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('finds the standard or the webkit constructor, else null', () => {
    class A {}
    class B {}
    expect(getSpeechRecognition()).toBeNull(); // no window at all
    vi.stubGlobal('window', {});
    expect(getSpeechRecognition()).toBeNull();
    vi.stubGlobal('window', { webkitSpeechRecognition: B });
    expect(getSpeechRecognition()).toBe(B);
    vi.stubGlobal('window', { SpeechRecognition: A, webkitSpeechRecognition: B });
    expect(getSpeechRecognition()).toBe(A);
  });
});
