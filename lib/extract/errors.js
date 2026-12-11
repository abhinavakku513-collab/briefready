// A model-provider failure (network, timeout, HTTP error, no tool call). The API maps it to 502.
// The message never contains request text (CLAUDE.md rule 6), and the original SDK error is not
// kept as `cause`, so logging a ProviderError cannot leak the request either.

export class ProviderError extends Error {
  /** @param {string} message  @param {{status?: number|null, type?: string|null}} [info] */
  constructor(message, { status = null, type = null } = {}) {
    super(message);
    this.name = 'ProviderError';
    this.status = status;
    this.type = type;
  }
}
