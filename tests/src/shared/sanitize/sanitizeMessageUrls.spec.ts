import { sanitizeMessageUrls } from '../../../../src/shared/sanitize/sanitizeMessageUrls.js';

describe('sanitizeMessageUrls', () => {
  it('strips tracking query params', () => {
    expect(
      sanitizeMessageUrls(
        'see https://example.com/article?utm_source=newsletter&id=123.',
      ),
    ).toEqual({
      text: 'see https://example.com/article?id=123.',
      changed: true,
    });
  });

  it('unwraps tracking redirects', () => {
    expect(
      sanitizeMessageUrls(
        'https://www.google.com/url?q=https%3A%2F%2Fexample.org',
      ),
    ).toEqual({
      text: 'https://example.org/',
      changed: true,
    });
  });

  it('leaves clean URLs unchanged', () => {
    expect(sanitizeMessageUrls('https://example.com/')).toEqual({
      text: 'https://example.com/',
      changed: false,
    });
  });

  it('ignores WHATWG-only URL normalization', () => {
    expect(sanitizeMessageUrls('HTTPS://A.COM')).toEqual({
      text: 'HTTPS://A.COM',
      changed: false,
    });
  });

  it('leaves messages without URLs unchanged', () => {
    expect(sanitizeMessageUrls('bonjour')).toEqual({
      text: 'bonjour',
      changed: false,
    });
  });
});
