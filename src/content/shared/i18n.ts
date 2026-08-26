import enMessages from "../../../public/_locales/en/messages.json";

type I18nApi = {
  getMessage(key: string, substitutions?: string | string[]): string;
};

type MessageMap = Record<string, { message: string }>;

function api(): I18nApi | undefined {
  const g = globalThis as {
    browser?: { i18n?: I18nApi };
    chrome?: { i18n?: I18nApi };
  };
  return g.browser?.i18n ?? g.chrome?.i18n;
}

function applySubstitutions(message: string, substitutions?: string | string[]): string {
  const values = Array.isArray(substitutions)
    ? substitutions
    : substitutions == null
      ? []
      : [substitutions];
  return message.replace(/\$(\d+)/g, (match, index: string) => {
    const value = values[Number(index) - 1];
    return value == null ? match : value;
  });
}

export function t(key: string, substitutions?: string | string[]): string {
  try {
    const message = api()?.getMessage(key, substitutions);
    if (message) return message;
  } catch {
    /* fall back to bundled English messages */
  }
  const fallback = (enMessages as MessageMap)[key]?.message ?? key;
  return applySubstitutions(fallback, substitutions);
}
