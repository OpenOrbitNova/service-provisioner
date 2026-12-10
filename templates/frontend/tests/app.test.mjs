import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('index.html includes application title and root mount element', () => {
  const html = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
  assert.match(html, /<title>__CONTAINER_NAME__<\/title>/);
  assert.match(html, /<div id="root"><\/div>/);
});
