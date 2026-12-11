#!/usr/bin/env node
// Checks every prisma.io docs link in the repository's Markdown files.
// A link fails when its final status (after redirects) is not 200.
// With --no-redirects, a link that redirects also fails.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const strict = process.argv.includes('--no-redirects');
const LINK = /https:\/\/(?:www|docs)\.prisma\.io\/[^\s)<>"'`\]]*/g;

function markdownFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    if (name === '.git' || name === 'node_modules') continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...markdownFiles(path));
    else if (name.endsWith('.md')) out.push(path);
  }
  return out;
}

const links = new Map();
for (const file of markdownFiles('.')) {
  for (const match of readFileSync(file, 'utf8').matchAll(LINK)) {
    const url = match[0].replace(/[.,;:]+$/, '').split('#')[0];
    if (!links.has(url)) links.set(url, new Set());
    links.get(url).add(file);
  }
}

async function check(url) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const direct = await fetch(url, { method: 'GET', redirect: 'manual' });
      const final = direct.status === 200 ? direct : await fetch(url, { method: 'GET', redirect: 'follow' });
      if (final.status >= 500 && attempt < 3) continue;
      return { direct: direct.status, final: final.status, finalUrl: final.url || url };
    } catch (error) {
      if (attempt === 3) return { direct: 0, final: 0, finalUrl: String(error) };
    }
    await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
  }
}

const failures = [];
const urls = [...links.keys()].sort();
for (let i = 0; i < urls.length; i += 8) {
  const batch = urls.slice(i, i + 8);
  const results = await Promise.all(batch.map(check));
  batch.forEach((url, j) => {
    const r = results[j];
    const redirected = r.direct !== 200;
    if (r.final !== 200 || (strict && redirected)) {
      failures.push(`${url} -> ${r.direct}${redirected ? ` -> ${r.final} ${r.finalUrl}` : ''} (in ${[...links.get(url)].join(', ')})`);
    }
  });
}

console.log(`Checked ${urls.length} prisma.io docs links${strict ? ' (redirects fail)' : ''}`);
if (failures.length > 0) {
  console.log('\nBroken links:');
  failures.forEach((line) => console.log(`  - ${line}`));
  process.exit(1);
}
console.log('All links resolve to 200');
