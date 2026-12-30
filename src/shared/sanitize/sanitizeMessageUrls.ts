import { sanitizeText, type SanitizeResult } from '@url-sanitize/core';
import { sanitize } from '@url-sanitize/merged';

export type SanitizeMessageUrlsResult = {
  text: string;
  changed: boolean;
};

const urlWasTracked = (result: SanitizeResult): boolean => {
  if (result.kind === 'redirected') {
    return true;
  }
  if (result.kind !== 'cleaned') {
    return false;
  }
  return result.strippedParams.length > 0 || result.matchedRules.length > 0;
};

/**
 * Clean tracking params and unwrap redirect wrappers in Discord message text.
 * WHATWG-only normalization (empty matched rules) is ignored so a message is
 * rewritten only when a tracking rule actually fired.
 */
export function sanitizeMessageUrls(text: string): SanitizeMessageUrlsResult {
  const result = sanitizeText(text, sanitize);
  const changed = result.urls.some(urlWasTracked);
  return {
    text: changed ? result.text : text,
    changed,
  };
}
