import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import ProjectTypePicker, { reasonText } from './ProjectTypePicker.jsx';

const detection = {
  detected: 'mobile_app',
  overridden: false,
  reasons: [
    { keyword: 'play store', quote: 'Play Store', span: { start: 10, end: 20 } },
    { keyword: 'android', quote: 'Android', span: { start: 0, end: 7 } },
  ],
};

describe('ProjectTypePicker', () => {
  const html = renderToStaticMarkup(<ProjectTypePicker projectType="mobile_app" detection={detection} onChange={() => {}} />);

  it('says what was detected, with a plain label', () => {
    expect(html).toContain('Detected: Mobile app');
  });

  it('shows the reasons as quoted client words', () => {
    expect(html).toContain('because of “Play Store” and “Android”');
  });

  it('has a labelled dropdown with the five plain labels and the current type selected', () => {
    expect(html).toMatch(/<label[^>]*for="project-type"/);
    expect(html).toMatch(/<select[^>]*id="project-type"/);
    for (const label of ['Website', 'Mobile app', 'Logo and branding', 'Restaurant or small business', 'General']) {
      expect(html).toContain(`>${label}</option>`);
    }
    expect(html).toMatch(/<option value="mobile_app" selected="">Mobile app<\/option>/);
  });

  it('says when the user changed the type', () => {
    const out = renderToStaticMarkup(
      <ProjectTypePicker projectType="branding" detection={{ ...detection, overridden: true }} onChange={() => {}} />,
    );
    expect(out).toContain('Detected: Mobile app');
    expect(out).toContain('You changed it to Logo and branding.');
    expect(out).toMatch(/<option value="branding" selected="">/);
  });

  it('explains a generic fallback in a plain sentence', () => {
    const out = renderToStaticMarkup(
      <ProjectTypePicker projectType="generic" detection={{ detected: 'generic', overridden: false, reasons: [] }} onChange={() => {}} />,
    );
    expect(out).toContain('Detected: General');
    expect(out).toContain('No project type stood out, so the general checklist is used.');
  });

  it('can be disabled while a request runs', () => {
    const out = renderToStaticMarkup(<ProjectTypePicker projectType="website" detection={detection} onChange={() => {}} disabled />);
    expect(out).toMatch(/<select[^>]*disabled=""/);
  });

  it('reasonText joins one, two or three quotes', () => {
    const r = (...q) => q.map((quote) => ({ quote }));
    expect(reasonText(r('app'))).toBe('because of “app”');
    expect(reasonText(r('app', 'iOS'))).toBe('because of “app” and “iOS”');
    expect(reasonText(r('app', 'iOS', 'APK'))).toBe('because of “app”, “iOS” and “APK”');
    expect(reasonText([])).toBe('');
  });
});
