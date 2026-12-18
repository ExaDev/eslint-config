import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '..');
const DOCS_DIRECTORY = path.join(ROOT, 'docs');

interface MarkdownLink {
  readonly source: string;
  readonly target: string;
}

function documents(): string[] {
  const pages = readdirSync(DOCS_DIRECTORY)
    .filter((name) => name.endsWith('.md'))
    .map((name) => path.join(DOCS_DIRECTORY, name));

  return [path.join(ROOT, 'README.md'), ...pages];
}

// The lines of a Markdown document outside fenced code blocks, so an example written inside one is not mistaken for a heading or a link.
function outsideFences(text: string): string[] {
  let fenced = false;
  const lines: string[] = [];
  for (const line of text.split('\n')) {
    if (line.startsWith('```')) {
      fenced = !fenced;
    } else if (!fenced) {
      lines.push(line);
    }
  }

  return lines;
}

function headingsOf(text: string): string[] {
  return outsideFences(text).flatMap((line) => {
    const match = /^#{1,6} (.+)$/u.exec(line);

    return match?.[1] === undefined ? [] : [match[1]];
  });
}

// GitHub's anchor for a heading: the rendered text, lower-cased, with everything but word characters, spaces and hyphens removed and spaces turned into hyphens.
function anchorsOf(text: string): Set<string> {
  const seen = new Map<string, number>();
  const anchors = new Set<string>();
  for (const heading of headingsOf(text)) {
    const rendered = heading.replaceAll(/\[([^\]]*)\]\([^)]*\)/gu, '$1').replaceAll('`', '');
    const base = rendered.toLowerCase().replaceAll(/[^\w\- ]/gu, '').replaceAll(' ', '-');
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    anchors.add(count === 0 ? base : `${base}-${String(count)}`);
  }

  return anchors;
}

function linksOf(file: string, text: string): MarkdownLink[] {
  const links: MarkdownLink[] = [];
  for (const line of outsideFences(text)) {
    for (const match of line.replaceAll(/`[^`]*`/gu, '').matchAll(/\]\(([^)\s]+)\)/gu)) {
      const target = match[1];
      if (target !== undefined && !/^(?:https?|mailto):/u.test(target)) {
        links.push({ source: path.relative(ROOT, file), target });
      }
    }
  }

  return links;
}

function resolveLink(file: string, target: string): { readonly file: string; readonly anchor: string | undefined } {
  const [pathPart = '', anchor] = target.split('#');

  return { file: pathPart === '' ? file : path.resolve(path.dirname(file), pathPart), anchor };
}

describe('documentation links', () => {
  const files = documents();
  const texts = new Map(files.map((file) => [file, readFileSync(file, 'utf8')]));
  const pages = [...texts];

  it('finds the README and every page under docs', () => {
    expect(files.length).toBeGreaterThan(1);
    expect(files[0]).toBe(path.join(ROOT, 'README.md'));
  });

  it('numbers a repeated heading the way GitHub does', () => {
    expect([...anchorsOf('# A\n\n## A\n\n## `A`\n')]).toStrictEqual(['a', 'a-1', 'a-2']);
  });

  it('removes link markup and punctuation from an anchor, and keeps hyphens', () => {
    expect([...anchorsOf('## The [lighter](x.md) option: the `plugin` named export\n')]).toStrictEqual(['the-lighter-option-the-plugin-named-export']);
  });

  it('ignores a link written inside a code block or a code span', () => {
    expect(linksOf(path.join(ROOT, 'README.md'), '```md\n[a](missing.md)\n```\n\n`[b](missing.md)`\n')).toStrictEqual([]);
  });

  it('has a relative link that reaches an existing file and an existing heading', () => {
    const broken: string[] = [];
    let checked = 0;
    for (const [file, text] of pages) {
      for (const link of linksOf(file, text)) {
        checked += 1;
        const { file: targetFile, anchor } = resolveLink(file, link.target);
        if (!existsSync(targetFile)) {
          broken.push(`${link.source}: ${link.target} names a file that does not exist`);
        } else if (anchor !== undefined && !anchorsOf(readFileSync(targetFile, 'utf8')).has(anchor)) {
          broken.push(`${link.source}: ${link.target} names a heading that does not exist`);
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
    expect(broken).toStrictEqual([]);
  });
});
