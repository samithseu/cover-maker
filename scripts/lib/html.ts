export interface HtmlTag {
  readonly name: string;
  readonly attrs: Readonly<Record<string, string>>;
  readonly attrNames: readonly string[];
  readonly raw: string;
  readonly start: number;
  readonly end: number;
}

export interface HtmlElement {
  readonly tag: HtmlTag;
  readonly body: string;
  readonly closed: boolean;
  readonly closeStart: number;
  readonly closeEnd: number;
}

export interface ParsedAttributes {
  attrs: Record<string, string>;
  names: string[];
}

export function parseAttributes(rawAttributes: string): ParsedAttributes {
  const attrs: Record<string, string> = {};
  const names: string[] = [];
  let index = 0;
  while (index < rawAttributes.length) {
    while (index < rawAttributes.length && /\s|\//.test(rawAttributes[index] ?? '')) {
      index += 1;
    }
    if (index >= rawAttributes.length) {
      break;
    }
    const nameStart = index;
    while (index < rawAttributes.length && !/[\s=/>]/.test(rawAttributes[index] ?? '')) {
      index += 1;
    }
    if (index === nameStart) {
      index += 1;
      continue;
    }
    const name = rawAttributes.slice(nameStart, index).toLowerCase();
    while (index < rawAttributes.length && /\s/.test(rawAttributes[index] ?? '')) {
      index += 1;
    }
    let value = '';
    if (rawAttributes[index] === '=') {
      index += 1;
      while (index < rawAttributes.length && /\s/.test(rawAttributes[index] ?? '')) {
        index += 1;
      }
      const quote = rawAttributes[index];
      if (quote === '"' || quote === "'") {
        index += 1;
        const valueStart = index;
        while (index < rawAttributes.length && rawAttributes[index] !== quote) {
          index += 1;
        }
        value = rawAttributes.slice(valueStart, index);
        if (rawAttributes[index] === quote) {
          index += 1;
        }
      } else {
        const valueStart = index;
        while (index < rawAttributes.length && !/[\s>]/.test(rawAttributes[index] ?? '')) {
          index += 1;
        }
        value = rawAttributes.slice(valueStart, index);
      }
    }
    if (!(name in attrs)) {
      names.push(name);
      attrs[name] = value;
    }
  }
  return { attrs, names };
}

function findTagEnd(html: string, start: number): number {
  let quote: string | null = null;
  for (let index = start; index < html.length; index += 1) {
    const character = html[index];
    if (quote) {
      if (character === quote) {
        quote = null;
      }
    } else if (character === '"' || character === "'") {
      quote = character;
    } else if (character === '>') {
      return index + 1;
    }
  }
  return -1;
}

export function collectTags(html: string, tagName?: string): HtmlTag[] {
  const tags: HtmlTag[] = [];
  const wanted = tagName?.toLowerCase();
  let index = 0;
  while (index < html.length) {
    const open = html.indexOf('<', index);
    if (open === -1) {
      break;
    }
    if (html.startsWith('<!--', open)) {
      const close = html.indexOf('-->', open + 4);
      index = close === -1 ? html.length : close + 3;
      continue;
    }
    if (html.startsWith('<!', open) || html.startsWith('<?', open)) {
      const end = findTagEnd(html, open + 2);
      index = end === -1 ? html.length : end;
      continue;
    }
    if (html[open + 1] === '/') {
      const end = findTagEnd(html, open + 2);
      index = end === -1 ? html.length : end;
      continue;
    }
    const match = /^[a-zA-Z][a-zA-Z0-9:-]*/.exec(html.slice(open + 1));
    if (!match) {
      index = open + 1;
      continue;
    }
    const end = findTagEnd(html, open + 1);
    if (end === -1) {
      break;
    }
    const raw = html.slice(open, end);
    const name = match[0].toLowerCase();
    const rawAttributes = raw.slice(name.length + 1, raw.endsWith('/>') ? -2 : -1);
    const parsed = parseAttributes(rawAttributes);
    if (!wanted || name === wanted) {
      tags.push({
        name,
        attrs: parsed.attrs,
        attrNames: parsed.names,
        raw,
        start: open,
        end,
      });
    }
    const isRawText = name === 'script' || name === 'style';
    if (isRawText && !raw.endsWith('/>')) {
      const closingPattern = new RegExp(`<\\/${name}\\s*>`, 'gi');
      closingPattern.lastIndex = end;
      const closeMatch = closingPattern.exec(html);
      index = closeMatch ? closeMatch.index + closeMatch[0].length : html.length;
    } else {
      index = end;
    }
  }
  return tags;
}

export function collectElements(html: string, tagName: string): HtmlElement[] {
  const name = tagName.toLowerCase();
  const closingPattern = new RegExp(`<\\/${name}\\s*>`, 'gi');
  return collectTags(html, name).map((tag) => {
    if (tag.raw.endsWith('/>')) {
      return { tag, body: '', closed: true, closeStart: tag.end, closeEnd: tag.end };
    }
    closingPattern.lastIndex = tag.end;
    const closeMatch = closingPattern.exec(html);
    if (!closeMatch) {
      return {
        tag,
        body: html.slice(tag.end),
        closed: false,
        closeStart: html.length,
        closeEnd: html.length,
      };
    }
    return {
      tag,
      body: html.slice(tag.end, closeMatch.index),
      closed: true,
      closeStart: closeMatch.index,
      closeEnd: closeMatch.index + closeMatch[0].length,
    };
  });
}

export function metaContent(
  metas: readonly HtmlTag[],
  key: 'name' | 'property',
  value: string,
): string | undefined {
  return metas.find((meta) => meta.attrs[key] === value)?.attrs.content;
}
