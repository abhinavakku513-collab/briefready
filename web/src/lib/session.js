// Keep the current session in this browser tab (Round 3 P5, check 4), so a refresh does not lose the work. Uses
// sessionStorage: it is per tab, is never sent to the server, and the browser deletes it when the tab closes.
// Every read and write is wrapped: when storage is blocked, full or holds junk, the app simply works without it.
//
// Restored items still go through displayItems() in App, which re-checks every quote against the request text, so
// edited storage cannot make the page show words as the client's that the client did not write.

import { PROJECT_TYPES } from '../../../lib/checklists.js';
import { FLAG_TYPES } from '../../../lib/driftReport.js';

export const SESSION_KEY = 'briefready.session';
const VERSION = 1;

/** window.sessionStorage, or null when there is none or reading it throws (blocked storage, sandboxed frames). */
function defaultStorage() {
  try {
    return globalThis.window?.sessionStorage ?? null;
  } catch {
    return null;
  }
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStringList = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string');

function validResult(r) {
  return isObject(r) && typeof r.requestText === 'string' && Array.isArray(r.items) && r.items.every(isObject)
    && PROJECT_TYPES.includes(r.projectType);
}

function validDraft(d) {
  return isObject(d) && Array.isArray(d.rows) && d.rows.every(isObject) && Array.isArray(d.questions)
    && d.questions.every(isObject) && Number.isInteger(d.added);
}

/** The last scope drift check (task P4): the message it ran on and its result. Quotes are re-checked in App. */
function readDrift(d) {
  if (!isObject(d) || typeof d.laterMessage !== 'string' || !isObject(d.result)) return null;
  const { flags, warnings, message } = d.result;
  const okFlags = Array.isArray(flags) && flags.every((f) => isObject(f) && FLAG_TYPES.includes(f.type) && typeof f.quote === 'string');
  if (!okFlags || !isStringList(warnings) || !(message === null || typeof message === 'string')) return null;
  return { laterMessage: d.laterMessage, result: { flags, warnings, message } };
}

/** The analysis part, or null when any piece is missing or the wrong shape. A bad drift result only drops itself. */
function readAnalysis(a) {
  if (!isObject(a) || !validResult(a.result) || !validDraft(a.draft) || !isStringList(a.replies)) return null;
  return { result: a.result, draft: a.draft, replies: a.replies, drift: readDrift(a.drift) };
}

/**
 * @typedef {{text: string, replyText: string, laterText: string,
 *   analysis: {result: object, draft: object, replies: string[], drift: {laterMessage: string, result: object} | null} | null}} Session
 */

/** @returns {Session|null} what was saved in this tab, or null (nothing saved, storage blocked, or unusable data) */
export function loadSession(storage = defaultStorage()) {
  try {
    const raw = storage?.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!isObject(s) || s.v !== VERSION) return null;
    return {
      text: typeof s.text === 'string' ? s.text : '',
      replyText: typeof s.replyText === 'string' ? s.replyText : '',
      laterText: typeof s.laterText === 'string' ? s.laterText : '',
      analysis: readAnalysis(s.analysis),
    };
  } catch {
    return null;
  }
}

/** @param {Session} state  @returns {boolean} false when it could not be saved (the app carries on) */
export function saveSession({ text, replyText, laterText = '', analysis }, storage = defaultStorage()) {
  try {
    if (!storage) return false;
    storage.setItem(SESSION_KEY, JSON.stringify({ v: VERSION, text, replyText, laterText, analysis }));
    return true;
  } catch {
    return false;
  }
}

/** @returns {boolean} */
export function clearSession(storage = defaultStorage()) {
  try {
    if (!storage) return false;
    storage.removeItem(SESSION_KEY);
    return true;
  } catch {
    return false;
  }
}
