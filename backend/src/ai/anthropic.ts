/** Where Claude is called. Override with ANTHROPIC_BASE_URL to use a proxy or a local test double. */
export const anthropicMessagesUrl = () => `${(process.env.ANTHROPIC_BASE_URL ?? 'https://api.anthropic.com').replace(/\/$/, '')}/v1/messages`;
