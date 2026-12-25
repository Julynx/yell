/**
 * Tests for the Chrome Web Store package builder.
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { unzipSync } = require('fflate');
const { collectPackageFiles, createPackage } = require('../scripts/package-extension.cjs');

test('package contains only runtime extension files with manifest at the root', () => {
  const files = collectPackageFiles();

  for (const requiredFile of [
    'manifest.json',
    'rules/strip-bang.json',
    'popup/popup.html',
    'popup/popup.css',
    'icons/icon16.png',
    'icons/icon32.png',
    'icons/icon48.png',
    'icons/icon128.png',
    'src/content.js',
    'src/controller.js',
    'src/engines/brave.js',
  ]) {
    assert.ok(files.includes(requiredFile), requiredFile);
  }

  for (const file of files) {
    assert.ok(!file.startsWith('tests/'), file);
    assert.ok(!file.startsWith('docs/'), file);
    assert.ok(!file.startsWith('store/'), file);
    assert.ok(!file.startsWith('_metadata/'), file);
    assert.ok(!file.startsWith('scripts/'), file);
    assert.ok(!file.startsWith('node_modules/'), file);
    assert.notEqual(file, 'icons/icon.svg');
  }
});

test('package builder creates a verifiable zip with the current manifest version', () => {
  const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'yell-package-'));
  const outputPath = path.join(temporaryDirectory, 'yell-test.zip');

  try {
    const manifest = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, '..', 'manifest.json'), 'utf8'),
    );
    const result = createPackage({ outputPath });
    const archive = unzipSync(fs.readFileSync(outputPath));

    assert.equal(result.version, manifest.version);
    assert.ok(result.bytes > 0);
    assert.equal(result.outputPath, outputPath);
    assert.deepEqual(Object.keys(archive).sort(), collectPackageFiles());
    assert.ok(archive['manifest.json']);
    assert.ok(!archive['docs/ARCHITECTURE.md']);
  } finally {
    fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  }
});
