import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { renderRobotsTxt, renderSitemapXml } from '../../build/productionMeta';
import type { DistCheckContext } from './context';

export async function runSeoFileChecks(context: DistCheckContext): Promise<void> {
  const robotsPath = path.join(context.distDir, 'robots.txt');
  if (!existsSync(robotsPath)) {
    context.fail('Missing dist/robots.txt');
  } else {
    const robots = await readFile(robotsPath, 'utf8');
    const lines = robots.split('\n');
    if (!lines.includes('User-agent: *')) {
      context.fail('robots.txt must allow crawling with User-agent: *');
    }
    if (!lines.includes('Allow: /')) {
      context.fail('robots.txt must include Allow: /');
    }
    const sitemapLine = `Sitemap: ${context.siteUrl}sitemap.xml`;
    if (!lines.includes(sitemapLine)) {
      context.fail(`robots.txt must reference ${sitemapLine}`);
    }
    if (robots !== renderRobotsTxt(context.siteUrl)) {
      context.fail('robots.txt does not match the expected line structure');
    }
  }

  const sitemapPath = path.join(context.distDir, 'sitemap.xml');
  if (!existsSync(sitemapPath)) {
    context.fail('Missing dist/sitemap.xml');
  } else {
    const sitemap = await readFile(sitemapPath, 'utf8');
    const escapedSite = context.siteUrl.replaceAll('&', '&amp;');
    if (!sitemap.trimStart().startsWith('<?xml version="1.0" encoding="UTF-8"?>')) {
      context.fail('sitemap.xml must start with an XML declaration');
    }
    if (
      !sitemap.includes('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">') ||
      !sitemap.trimEnd().endsWith('</urlset>')
    ) {
      context.fail('sitemap.xml must contain a valid urlset structure');
    }
    const openUrls = sitemap.match(/<url>/g)?.length ?? 0;
    const closeUrls = sitemap.match(/<\/url>/g)?.length ?? 0;
    if (openUrls === 0 || openUrls !== closeUrls) {
      context.fail('sitemap.xml must contain balanced <url> entries');
    }
    if (!sitemap.includes(`<loc>${escapedSite}</loc>`)) {
      context.fail('sitemap.xml must contain the canonical URL');
    }
    if (sitemap !== renderSitemapXml(context.siteUrl)) {
      context.fail('sitemap.xml does not match the expected XML structure');
    }
  }
}
