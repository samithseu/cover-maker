import { CSP_DIRECTIVES, REFERRER_POLICY } from '../../config/site';
import { collectTags } from '../../lib/html';
import type { DistCheckContext } from './context';

export function runCspChecks(context: DistCheckContext): void {
  if (context.indexHtml === null) {
    return;
  }
  const html = context.indexHtml;
  const metas = collectTags(html, 'meta');
  const cspMetas = metas.filter(
    (meta) => (meta.attrs['http-equiv'] ?? '').toLowerCase() === 'content-security-policy',
  );
  if (cspMetas.length === 0) {
    context.fail('Missing Content-Security-Policy meta tag in dist/index.html');
  } else if (cspMetas.length > 1) {
    context.fail(
      `Duplicate Content-Security-Policy meta tags in dist/index.html (found ${cspMetas.length})`,
    );
  }
  const cspContent = cspMetas[0]?.attrs.content;
  if (cspMetas.length > 0 && !cspContent) {
    context.fail('Content-Security-Policy meta tag is missing content');
  }
  if (cspContent) {
    const expected = new Map<string, readonly string[]>(
      CSP_DIRECTIVES.map(([name, tokens]) => [name, tokens]),
    );
    const seen = new Map<string, string[]>();
    const duplicates = new Set<string>();
    for (const rawDirective of cspContent.split(';')) {
      const parts = rawDirective.trim().split(/\s+/).filter(Boolean);
      const name = parts.shift();
      if (!name) {
        continue;
      }
      if (seen.has(name)) {
        duplicates.add(name);
      }
      seen.set(name, parts);
    }
    for (const name of duplicates) {
      context.fail(`Duplicate CSP directive: ${name}`);
    }
    for (const [name, expectedTokens] of expected) {
      const actual = seen.get(name);
      if (!actual) {
        context.fail(`CSP missing directive: ${name}`);
        continue;
      }
      const expectedSorted = [...expectedTokens].sort().join(' ');
      const actualSorted = [...actual].sort().join(' ');
      if (actualSorted !== expectedSorted) {
        context.fail(
          `CSP directive ${name} mismatch: expected [${expectedSorted}], got [${actualSorted}]`,
        );
      }
      for (const token of actual) {
        if (token.includes('*') || /^https?:/i.test(token)) {
          context.fail(`CSP directive ${name} has overly broad token: ${token}`);
        }
        if (token === "'unsafe-eval'" || token === "'unsafe-inline'") {
          context.fail(`CSP directive ${name} includes forbidden token: ${token}`);
        }
      }
    }
    for (const name of seen.keys()) {
      if (!expected.has(name)) {
        context.fail(`Unexpected CSP directive: ${name}`);
      }
    }
  }

  const referrerMetas = metas.filter((meta) => meta.attrs.name === 'referrer');
  if (referrerMetas.length === 0) {
    context.fail('Missing strict referrer meta tag');
  } else if (referrerMetas.length > 1) {
    context.fail('Duplicate referrer meta tags in dist/index.html');
  } else if (referrerMetas[0]?.attrs.content !== REFERRER_POLICY) {
    context.fail('Missing strict referrer meta tag');
  }
}
