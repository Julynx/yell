/**
 * Manifest and packaging checks.
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const projectRoot = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(projectRoot, 'manifest.json'), 'utf8'));

test('manifest is a minimal MV3 extension with only pre-request rewrite access', () => {
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.name, 'Yell');
  assert.deepEqual(manifest.permissions, ['declarativeNetRequestWithHostAccess']);
  assert.equal(manifest.background, undefined);
  assert.equal(manifest.storage, undefined);
  assert.deepEqual(manifest.host_permissions, manifest.content_scripts[0].matches);
  assert.deepEqual(manifest.declarative_net_request, {
    rule_resources: [
      {
        id: 'strip_bang',
        enabled: true,
        path: 'rules/strip-bang.json',
      },
    ],
  });
});

test('manifest content scripts cover Google, DuckDuckGo, and Brave only', () => {
  assert.equal(manifest.content_scripts.length, 1);
  const contentScript = manifest.content_scripts[0];
  assert.equal(contentScript.run_at, 'document_start');
  assert.equal(contentScript.all_frames, false);

  const matches = contentScript.matches;
  assert.ok(matches.includes('https://*.google.com/search*'));
  assert.ok(matches.includes('https://*.google.de/search*'));
  assert.ok(matches.includes('https://duckduckgo.com/*'));
  assert.ok(matches.includes('https://html.duckduckgo.com/*'));
  assert.ok(matches.includes('https://lite.duckduckgo.com/*'));
  assert.ok(matches.includes('https://search.brave.com/search*'));

  for (const match of matches) {
    assert.notEqual(match, '<all_urls>');
    assert.ok(!match.includes('*://*/*'), match);
    assert.ok(match.startsWith('https://'), match);
  }
  assert.ok(!matches.some((match) => match.includes('bing.com')));
  assert.ok(!matches.some((match) => match.includes('yahoo.com')));
});

test('every referenced script, stylesheet, and icon exists', () => {
  const contentScript = manifest.content_scripts[0];
  for (const script of contentScript.js) {
    assert.ok(fs.existsSync(path.join(projectRoot, script)), script);
  }
  for (const icon of Object.values(manifest.icons)) {
    assert.ok(fs.existsSync(path.join(projectRoot, icon)), icon);
  }
  for (const icon of Object.values(manifest.action.default_icon)) {
    assert.ok(fs.existsSync(path.join(projectRoot, icon)), icon);
  }
  for (const resource of manifest.declarative_net_request.rule_resources) {
    assert.ok(fs.existsSync(path.join(projectRoot, resource.path)), resource.path);
  }

  const popupPath = manifest.action.default_popup;
  const popupDirectory = path.dirname(path.join(projectRoot, popupPath));
  const popupHtml = fs.readFileSync(path.join(projectRoot, popupPath), 'utf8');
  assert.ok(fs.existsSync(path.join(popupDirectory, 'popup.css')));
  assert.ok(fs.existsSync(path.join(popupDirectory, '..', 'icons', 'icon48.png')));
  assert.ok(!/<script\b/i.test(popupHtml), 'popup should not need inline scripts');
  assert.ok(!/\sstyle="/i.test(popupHtml), 'popup should load styles from popup.css');
});

test('classic content scripts load in dependency order and expose a namespace', () => {
  const scripts = manifest.content_scripts[0].js;
  const queryIndex = scripts.indexOf('src/query.js');
  const controllerIndex = scripts.indexOf('src/controller.js');
  const contentIndex = scripts.indexOf('src/content.js');
  assert.ok(queryIndex >= 0);
  assert.ok(controllerIndex > queryIndex);
  assert.ok(contentIndex === scripts.length - 1);

  for (const script of scripts) {
    const source = fs.readFileSync(path.join(projectRoot, script), 'utf8');
    assert.ok(source.includes('module.exports'), `${script} supports CommonJS tests`);
    assert.ok(source.includes('globalThis'), `${script} attaches to globalThis in Chrome`);
  }
});
