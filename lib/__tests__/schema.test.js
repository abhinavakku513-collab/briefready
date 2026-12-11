import { describe, it, expect } from 'vitest';
import { parseModelOutput, SchemaError, STATUSES, MODEL_TOOL, ModelItem, ModelOutput } from '../schema.js';
import { WEBSITE_CHECKLIST } from '../checklists.js';

const IDS = WEBSITE_CHECKLIST.map((c) => c.id);
const item = (id, status, quote, extra = {}) => ({ id, status, quote, reason: 'r', vague_terms: [], ...extra });
const full = () => IDS.map((id) => item(id, 'missing', null));

describe('constants and zod schemas', () => {
  it('exports the four fixed statuses', () => {
    expect(STATUSES).toEqual(['confirmed', 'unclear', 'missing', 'unverified']);
  });
  it('ModelItem defaults vague_terms to []', () => {
    const r = ModelItem.parse({ id: 'x', status: 'missing', quote: null, reason: 'r' });
    expect(r.vague_terms).toEqual([]);
  });
  it('ModelItem rejects a reason over 300 characters', () => {
    expect(ModelItem.safeParse(item('x', 'missing', null, { reason: 'a'.repeat(301) })).success).toBe(false);
    expect(ModelItem.safeParse(item('x', 'missing', null, { reason: 'a'.repeat(300) })).success).toBe(true);
  });
  it('ModelOutput requires an items array', () => {
    expect(ModelOutput.safeParse({ items: [] }).success).toBe(true);
    expect(ModelOutput.safeParse({}).success).toBe(false);
  });
});

describe('parseModelOutput', () => {
  it('accepts valid output and returns it in checklist order', () => {
    const raw = { items: [...full()].reverse() };
    raw.items[0] = item('approver', 'unclear', 'the boss', { vague_terms: ['boss'] });
    const out = parseModelOutput(raw, WEBSITE_CHECKLIST);
    expect(out.map((i) => i.id)).toEqual(IDS);
    expect(out.find((i) => i.id === 'approver')).toEqual(item('approver', 'unclear', 'the boss', { vague_terms: ['boss'] }));
  });
  it('drops ids that are not in the checklist', () => {
    const raw = { items: [...full(), item('favourite_colour', 'confirmed', 'blue')] };
    const out = parseModelOutput(raw, WEBSITE_CHECKLIST);
    expect(out).toHaveLength(IDS.length);
    expect(out.some((i) => i.id === 'favourite_colour')).toBe(false);
  });
  it('keeps the first entry for a duplicate id', () => {
    const raw = { items: [item('budget', 'confirmed', '$300'), ...full()] };
    const out = parseModelOutput(raw, WEBSITE_CHECKLIST);
    expect(out.filter((i) => i.id === 'budget')).toHaveLength(1);
    expect(out.find((i) => i.id === 'budget').status).toBe('confirmed');
  });
  it('fills checklist ids the model left out as missing', () => {
    const out = parseModelOutput({ items: [item('deliverable', 'confirmed', 'website')] }, WEBSITE_CHECKLIST);
    expect(out).toHaveLength(IDS.length);
    expect(out[0].status).toBe('confirmed');
    expect(out[1]).toEqual({ id: 'pages', status: 'missing', quote: null, reason: 'Not mentioned in the request.', vague_terms: [] });
  });
  it('forces quote to null on missing items', () => {
    const out = parseModelOutput({ items: [item('budget', 'missing', 'cheap')] }, WEBSITE_CHECKLIST);
    expect(out.find((i) => i.id === 'budget').quote).toBeNull();
  });
  it("rejects status 'unverified' from the model (entry dropped, item becomes missing)", () => {
    const out = parseModelOutput({ items: [item('budget', 'unverified', '$300')] }, WEBSITE_CHECKLIST);
    const budget = out.find((i) => i.id === 'budget');
    expect(budget.status).toBe('missing');
    expect(budget.quote).toBeNull();
  });
  it('uses a later valid entry when the first entry for an id is invalid', () => {
    const raw = { items: [item('budget', 'unverified', 'x'), item('budget', 'confirmed', '$300')] };
    expect(parseModelOutput(raw, WEBSITE_CHECKLIST).find((i) => i.id === 'budget').status).toBe('confirmed');
  });
  it('accepts a JSON string', () => {
    const out = parseModelOutput(JSON.stringify({ items: full() }), WEBSITE_CHECKLIST);
    expect(out).toHaveLength(IDS.length);
  });
  it('throws SchemaError when raw is not valid at all', () => {
    for (const raw of [null, undefined, 42, 'not json', '[]', [], {}, { items: 'nope' }, { items: null }]) {
      expect(() => parseModelOutput(raw, WEBSITE_CHECKLIST)).toThrow(SchemaError);
    }
  });
  it('SchemaError is an Error with a name', () => {
    try {
      parseModelOutput(null, WEBSITE_CHECKLIST);
    } catch (e) {
      expect(e).toBeInstanceOf(Error);
      expect(e.name).toBe('SchemaError');
    }
  });
});

describe('MODEL_TOOL', () => {
  const itemSchema = MODEL_TOOL.input_schema.properties.items.items;
  it('is the record_brief_items tool with strict schema', () => {
    expect(MODEL_TOOL.name).toBe('record_brief_items');
    expect(MODEL_TOOL.strict).toBe(true);
    expect(MODEL_TOOL.input_schema.type).toBe('object');
    expect(MODEL_TOOL.input_schema.required).toEqual(['items']);
    expect(MODEL_TOOL.input_schema.additionalProperties).toBe(false);
  });
  it('mirrors ModelItem: all fields required, no extras', () => {
    expect(Object.keys(itemSchema.properties).sort()).toEqual(['id', 'quote', 'reason', 'status', 'vague_terms']);
    expect([...itemSchema.required].sort()).toEqual(['id', 'quote', 'reason', 'status', 'vague_terms']);
    expect(itemSchema.additionalProperties).toBe(false);
  });
  it("has a status enum without 'unverified' and a nullable quote", () => {
    expect(itemSchema.properties.status.enum).toEqual(['confirmed', 'unclear', 'missing']);
    expect(itemSchema.properties.quote.type).toEqual(['string', 'null']);
    expect(itemSchema.properties.vague_terms).toEqual(expect.objectContaining({ type: 'array', items: { type: 'string' } }));
  });
});
