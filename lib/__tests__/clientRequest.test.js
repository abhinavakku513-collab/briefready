// "Not a client request" check. Conservative: a pitch or a bare greeting is refused, any real ask gets a brief.
import { describe, it, expect } from 'vitest';
import { looksLikeClientRequest, NOT_A_REQUEST_ERROR } from '../clientRequest.js';
import { analyze, InputError } from '../pipeline.js';
import { getExtractor } from '../extract/index.js';

describe('looksLikeClientRequest', () => {
  it.each([
    'Hi, I am a freelance web developer with 6 years of experience. I can build a fast website for your company at a low price.',
    'Hello sir, I came across your shop on Google and saw that you do not have a website. We can design one for you this week.',
    'Our agency creates logos and brand kits. We would love to help your business stand out. Check out our portfolio.',
    'I noticed your website looks outdated. I can redesign it for you. Here are some of my past projects.',
    'We are a team of app developers. If you need an app, we can develop it for you. Our packages start at $300.',
    'Hello there!',
    'Good morning, how are you?',
    'Thanks',
  ])('is false for a pitch or a bare greeting: %s', (text) => {
    expect(looksLikeClientRequest(text)).toBe(false);
  });

  it.each([
    'website',
    'Need something for my shop, not sure what.',
    'Hi, can you help me?',
    'Poster for a school play',
    'My site is broken',
    'We are a design agency and we need a website. Our portfolio has 40 projects to show.',
    'I am a freelance photographer looking for someone to build my portfolio site.',
    'Saw your portfolio, really nice. Could you do something similar for our studio?',
    'We offer yoga classes in Pune. Website for our studio with timings and prices. We can provide you all the photos.',
    'I have 10 years of experience as a tailor. Please make a page where people can see my work.',
    'We noticed your work on Instagram. How much for a logo?',
    'Hello, how much do you charge for a logo?',
    'Our clients keep asking for an app. We are a small dance studio.',
    'I am a developer. I can help with your backend but need a designer for my app.',
  ])('is true for a real request, however vague: %s', (text) => {
    expect(looksLikeClientRequest(text)).toBe(true);
  });

  it('makes analyze refuse with a clear message instead of returning a brief', async () => {
    const run = analyze('I am a web designer. I can design a modern website for your business.', { extractor: getExtractor({ LLM_PROVIDER: 'fake' }) });
    await expect(run).rejects.toThrow(InputError);
    await expect(run).rejects.toThrow(NOT_A_REQUEST_ERROR);
    expect(NOT_A_REQUEST_ERROR).toBe("This doesn't look like a client request. Paste the client's message.");
  });
});
