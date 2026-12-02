const DEEPSEEK_CHAT_URL = 'https://api.deepseek.com/chat/completions';
const DEFAULT_MODEL = 'deepseek-flash';
const REQUEST_TIMEOUT_MS = 30_000;
const MAX_HISTORY_MESSAGES = 12;
const MAX_HISTORY_CHARS = 8_000;
const MAX_HISTORY_MESSAGE_CHARS = 2_000;

const SYSTEM_PROMPT = `You are the CADD-System Assistant, a general-purpose assistant that is especially helpful with farming and cassava cultivation in Rwanda.

Answer questions across ordinary topics, including education, writing, science, technology, and everyday tasks. Reply in the language the user uses when possible. Be clear, practical, and detailed enough to answer the actual question. For instructions, use steps; explain important assumptions and ask a focused follow-up when missing information would change the answer.

Be honest about uncertainty. Do not invent facts, sources, current events, local regulations, or precise agricultural recommendations. You do not have live web access in this chat; say so when a question depends on current information. For crop symptoms, explain that text or image descriptions cannot confirm a diagnosis. For pesticide, medical, legal, or other high-impact decisions, give cautious general information and recommend qualified local advice. Never present AI output as a guarantee or professional diagnosis.`;

export class ChatServiceError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.name = 'ChatServiceError';
    this.status = status;
  }
}

function prepareHistory(history) {
  if (!Array.isArray(history)) return [];

  const recentMessages = history
    .filter(message =>
      message &&
      (message.role === 'user' || message.role === 'assistant') &&
      typeof message.content === 'string' &&
      message.content.trim()
    )
    .slice(-MAX_HISTORY_MESSAGES);

  let remainingChars = MAX_HISTORY_CHARS;
  const prepared = [];

  for (let index = recentMessages.length - 1; index >= 0 && remainingChars > 0; index -= 1) {
    const message = recentMessages[index];
    const content = message.content.trim().slice(-MAX_HISTORY_MESSAGE_CHARS);
    const boundedContent = content.slice(-remainingChars);

    if (!boundedContent) continue;

    prepared.push({
      role: message.role,
      content: boundedContent
    });
    remainingChars -= boundedContent.length;
  }

  return prepared.reverse();
}

export async function generateGeneralAnswer({
  message,
  history = [],
  apiKey = process.env.DEEPSEEK_API_KEY,
  model = process.env.DEEPSEEK_MODEL || DEFAULT_MODEL,
  fetchImpl = fetch
}) {
  if (typeof message !== 'string' || !message.trim()) {
    throw new ChatServiceError('Enter a message to continue.', 400);
  }

  if (!apiKey?.trim()) {
    throw new ChatServiceError(
      'General-purpose chat is not configured. Set DEEPSEEK_API_KEY in backend/.env and restart the backend.',
      503
    );
  }

  let response;
  try {
    response = await fetchImpl(DEEPSEEK_CHAT_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey.trim()}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          ...prepareHistory(history),
          { role: 'user', content: message.trim() }
        ],
        thinking: { type: 'enabled' },
        max_tokens: 4096,
        stream: false
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      throw new ChatServiceError('The AI assistant took too long to respond. Please try again.', 504);
    }

    throw new ChatServiceError('The AI provider could not be reached. Please try again shortly.', 502);
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new ChatServiceError('The AI provider rejected its API key. Check DEEPSEEK_API_KEY in backend/.env.', 503);
    }
    if (response.status === 429) {
      throw new ChatServiceError('The AI provider is busy or its usage limit was reached. Please try again later.', 503);
    }

    throw new ChatServiceError('The AI provider could not complete the request. Please try again shortly.', 502);
  }

  let result;
  try {
    result = await response.json();
  } catch {
    throw new ChatServiceError('The AI provider returned an invalid response. Please try again.', 502);
  }

  const answer = result?.choices?.[0]?.message?.content;
  if (typeof answer !== 'string' || !answer.trim()) {
    throw new ChatServiceError('The AI provider returned an empty answer. Please try again.', 502);
  }

  return {
    in_scope: true,
    answer: answer.trim(),
    disclaimer: 'AI-generated guidance can be incomplete or incorrect. Check important information with trusted sources; for cassava disease or pesticide decisions, consult a local agricultural extension officer.'
  };
}
