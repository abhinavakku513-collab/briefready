// Claude extractor (ARCHITECTURE §2): one forced call to the `record_brief_items` tool, plus at most
// one retry that continues the same conversation. Returns the raw tool input; lib/schema.js validates it.
//
// No `temperature` is sent: the Messages API in SDK v1.20 has no such parameter.
// Forced tool_choice works on the pinned model (claude-haiku-5-5). Claude Opus 5.5, Sonnet 5.5 and
// Fable 5.1+ reject a forced tool_choice with a 400, so switching to those needs tool_choice auto.

import Anthropic from '@anthropic-ai/sdk';
import { MODEL_TOOL } from '../schema.js';
import { buildSystemPrompt, buildUserMessage, buildRetryMessage } from './prompt.js';
import { ProviderError } from './errors.js';

const MAX_TOKENS = 2000;
// Fail fast: no SDK retries and a 20 s timeout per call. A failed or slow call becomes a ProviderError
// right away so the API's offline fallback can take over. Worst case is two calls (extract + retry) of
// 20 s each = 40 s, under the 60 s host limit. With the SDK default (2 retries, longer timeout) one call
// alone could outlast that limit.
export const TIMEOUT_MS = 20_000;
export const MAX_RETRIES = 0;
const TOOL_CHOICE = { type: 'tool', name: MODEL_TOOL.name, disable_parallel_tool_use: true };

/** Describe an SDK error by class and HTTP status only, never by its message (which could echo input). */
function toProviderError(err) {
  if (err instanceof ProviderError) return err;
  if (err instanceof Anthropic.APIConnectionTimeoutError) return new ProviderError('The model service timed out.');
  if (err instanceof Anthropic.APIConnectionError) return new ProviderError('Could not reach the model service.');
  if (err instanceof Anthropic.APIError && err.status) {
    const type = typeof err.type === 'string' ? err.type : null;
    return new ProviderError(`The model service returned HTTP ${err.status}${type ? ` (${type})` : ''}.`, { status: err.status, type });
  }
  return new ProviderError('The model service call failed.');
}

/** The real SDK client, with the fail-fast options above. */
export function createClient(apiKey) {
  return new Anthropic({ apiKey, timeout: TIMEOUT_MS, maxRetries: MAX_RETRIES });
}

/**
 * @param {{apiKey?: string, model: string, client?: {messages: {create: Function}}}} opts
 *        `client` is injectable for tests; by default a real SDK client is built from `apiKey`.
 */
export function createAnthropicExtractor({ apiKey, model, client } = {}) {
  const sdk = client ?? createClient(apiKey);
  const usage = { input_tokens: 0, output_tokens: 0 };

  // The last exchange (request + assistant reply), kept so retry() can continue that conversation.
  // Safe to keep on the instance because the API builds a NEW extractor per request
  // (getExtractor() is called inside the handler), so two requests never share this state.
  let last = null;

  async function call(system, messages) {
    let res;
    try {
      res = await sdk.messages.create(
        { model, max_tokens: MAX_TOKENS, system, tools: [MODEL_TOOL], tool_choice: TOOL_CHOICE, messages },
        { timeout: TIMEOUT_MS },
      );
    } catch (err) {
      throw toProviderError(err);
    }
    usage.input_tokens += res?.usage?.input_tokens ?? 0;
    usage.output_tokens += res?.usage?.output_tokens ?? 0;
    const block = (res?.content ?? []).find((b) => b.type === 'tool_use' && b.name === MODEL_TOOL.name);
    if (!block) throw new ProviderError(`The model did not call ${MODEL_TOOL.name} (stop reason: ${res?.stop_reason ?? 'unknown'}).`);
    last = { system, messages, content: res.content, toolUseId: block.id };
    return block.input;
  }

  return {
    name: 'anthropic',
    model,
    usedFallback: false,
    get usage() {
      return { ...usage };
    },

    extract({ text, checklist }) {
      return call(buildSystemPrompt(checklist), [{ role: 'user', content: buildUserMessage(text) }]);
    },

    retry({ text, checklist, failures }) {
      const retryText = buildRetryMessage(failures);
      if (!last) {
        // No earlier exchange on this instance: ask once, in a fresh single-turn conversation.
        return call(buildSystemPrompt(checklist), [
          { role: 'user', content: [{ type: 'text', text: buildUserMessage(text) }, { type: 'text', text: retryText }] },
        ]);
      }
      const { system, messages, content, toolUseId } = last;
      return call(system, [
        ...messages,
        { role: 'assistant', content },
        {
          role: 'user',
          content: [
            { type: 'tool_result', tool_use_id: toolUseId, is_error: true, content: 'Some quotes failed verification.' },
            { type: 'text', text: retryText },
          ],
        },
      ]);
    },
  };
}
