import { fetchWithTimeout } from "@/lib/connectors/types";

const ALLOWED_TAG_RE = /^<\/?(b|i|code)>$/i;
const TOKEN_RE = /<\/?[a-zA-Z][^<>]*>|<|>|&(?:lt|gt|amp|quot|#\d{1,7}|#x[0-9a-fA-F]{1,6});|&/g;

function escapeHtml(str: string): string {
  return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Конвертирует базовый Markdown AI-отчёта в чистую разметку с <b>, <i>, <code> */
export function markdownToTelegramHtml(md: string): string {
  const lines = String(md || "").split(/\r?\n/);
  const converted = lines.map((line) => {
    const trimmed = line.trim();
    if (/^#{1,6}\s+/.test(trimmed)) {
      const heading = trimmed.replace(/^#{1,6}\s+/, "");
      return `<b>${heading}</b>`;
    }
    if (/^[-*]\s+/.test(trimmed)) {
      return `• ${trimmed.slice(2)}`;
    }
    return line;
  });

  let joined = converted.join("\n");
  // Код в обратных кавычках
  joined = joined.replace(/`([^`\n]+)`/g, (_m, code) => `<code>${code}</code>`);
  // Жирный текст **...**
  joined = joined.replace(/\*\*([^*\n]+)\*\*/g, (_m, bold) => `<b>${bold}</b>`);
  // Курсив *...* (не трогая маркеры)
  joined = joined.replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, (_m, pre, em) => `${pre}<i>${em}</i>`);
  return joined;
}

/** Балансирует незакрытые теги b/i/code, чтобы Telegram не вернул 400 Bad Request */
function balanceAllowedTags(html: string): string {
  const stack: string[] = [];
  const tagRe = /<\/?(b|i|code)>/gi;
  let out = "";
  let last = 0;
  let match: RegExpExecArray | null;

  while ((match = tagRe.exec(html))) {
    const full = match[0].toLowerCase();
    const name = match[1].toLowerCase();
    out += html.slice(last, match.index);
    if (full.startsWith("</")) {
      const idx = stack.lastIndexOf(name);
      if (idx !== -1) {
        while (stack.length > idx) {
          const openTag = stack.pop()!;
          out += `</${openTag}>`;
        }
      }
      // Лишний закрывающий тег просто опускаем
    } else {
      stack.push(name);
      out += `<${name}>`;
    }
    last = match.index + match[0].length;
  }

  out += html.slice(last);
  while (stack.length > 0) {
    const openTag = stack.pop()!;
    out += `</${openTag}>`;
  }
  return out;
}

/** Оставляет строго только <b>, <i>, <code>; все остальные <, >, & экранируются */
export function sanitizeTelegramHtml(input: string): string {
  const text = String(input || "");
  let out = "";
  let last = 0;
  let match: RegExpExecArray | null;
  TOKEN_RE.lastIndex = 0;

  while ((match = TOKEN_RE.exec(text))) {
    const token = match[0];
    out += text.slice(last, match.index);
    if (token === "<") out += "&lt;";
    else if (token === ">") out += "&gt;";
    else if (token === "&") out += "&amp;";
    else if (token.startsWith("<")) {
      out += ALLOWED_TAG_RE.test(token) ? token.toLowerCase() : escapeHtml(token);
    } else {
      out += token;
    }
    last = match.index + token.length;
  }

  out += text.slice(last);
  return balanceAllowedTags(out);
}

/** Превращает HTML в чистый plain text для fallback-отправки */
export function toPlainText(html: string): string {
  return String(html || "")
    .replace(/<\/?(b|i|code)>/gi, "")
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
}

/** Режет длинное сообщение по границам абзацев/строк/пробелов на куски <= maxLen */
export function splitTelegramChunks(sanitizedHtml: string, maxLen = 4000): string[] {
  const clean = String(sanitizedHtml || "").trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [balanceAllowedTags(clean)];

  const safeLimit = Math.max(200, maxLen - 24); // запас под закрытие тегов при балансировке
  const chunks: string[] = [];
  let remaining = clean;

  while (remaining.length > safeLimit) {
    const slice = remaining.slice(0, safeLimit);
    let splitAt = slice.lastIndexOf("\n\n");
    if (splitAt < safeLimit * 0.4) splitAt = slice.lastIndexOf("\n");
    if (splitAt < safeLimit * 0.4) splitAt = slice.lastIndexOf(" ");
    if (splitAt < 1) splitAt = safeLimit;

    // Не разрываем прямо внутри тега или HTML-сущности
    const lastLt = slice.lastIndexOf("<", splitAt);
    const lastGt = slice.lastIndexOf(">", splitAt);
    if (lastLt > lastGt && lastLt > 0) {
      splitAt = lastLt;
    }

    const part = remaining.slice(0, splitAt).trim();
    if (part) chunks.push(balanceAllowedTags(part));
    remaining = remaining.slice(splitAt).trim();
  }

  if (remaining) {
    chunks.push(balanceAllowedTags(remaining));
  }
  return chunks;
}

async function postTelegramMessage(
  token: string,
  chatId: string,
  text: string,
  parseMode: "HTML" | null,
): Promise<Response> {
  const payload: Record<string, unknown> = {
    chat_id: chatId,
    text,
    disable_web_page_preview: true,
  };
  if (parseMode) payload.parse_mode = parseMode;

  return fetchWithTimeout(
    `https://api.telegram.org/bot${token}/sendMessage`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    10_000,
  );
}

export async function sendTelegramDigest(rawMarkdownOrHtml: string): Promise<{
  ok: boolean;
  chunksSent: number;
  usedPlainFallback: boolean;
  error?: string;
}> {
  const token = String(process.env.TELEGRAM_BOT_TOKEN || "").trim();
  const chatId = String(process.env.TELEGRAM_CHAT_ID || "").trim();

  if (!token || !chatId) {
    return {
      ok: false,
      chunksSent: 0,
      usedPlainFallback: false,
      error: "TELEGRAM_BOT_TOKEN или TELEGRAM_CHAT_ID не настроены",
    };
  }

  const html = sanitizeTelegramHtml(markdownToTelegramHtml(rawMarkdownOrHtml));
  const chunks = splitTelegramChunks(html, 4000);
  let chunksSent = 0;
  let usedPlainFallback = false;

  for (const chunk of chunks) {
    let res = await postTelegramMessage(token, chatId, chunk, "HTML");
    if (res.status === 400) {
      usedPlainFallback = true;
      const plain = toPlainText(chunk).slice(0, 4000);
      res = await postTelegramMessage(token, chatId, plain, null);
    }
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return {
        ok: false,
        chunksSent,
        usedPlainFallback,
        error: `Telegram HTTP ${res.status}${errText ? `: ${errText.slice(0, 180)}` : ""}`,
      };
    }
    chunksSent++;
  }

  return { ok: true, chunksSent, usedPlainFallback };
}
