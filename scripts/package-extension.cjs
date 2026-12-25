/**
 * Builds the Chrome Web Store upload archive from the unpacked extension files.
 *
 * The zip contains manifest.json at its root and excludes development files,
 * store metadata, and Chrome's generated _metadata folder.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { zipSync, unzipSync } = require('fflate');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const REQUIRED_ROOT_FILES = Object.freeze([
  'manifest.json',
  'rules/strip-bang.json',
  'popup/popup.html',
  'popup/popup.css',
  'icons/icon16.png',
  'icons/icon32.png',
  'icons/icon48.png',
  'icons/icon128.png',
]);
const SOURCE_DIRECTORIES = Object.freeze(['src']);

/**
 * Recursively lists files under a directory using forward-slash relative paths.
 *
 * @param {string} projectRoot Extension root.
 * @param {string} relativeDirectory Directory relative to the root.
 * @returns {string[]}
 */
function listFilesRecursively(projectRoot, relativeDirectory) {
  const absoluteDirectory = path.join(projectRoot, relativeDirectory);
  const entries = fs.readdirSync(absoluteDirectory, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const relativePath = path.posix.join(relativeDirectory, entry.name);
    if (entry.isDirectory()) {
      files.push(...listFilesRecursively(projectRoot, relativePath));
    } else if (entry.isFile()) {
      files.push(relativePath);
    }
  }

  return files;
}

/**
 * Collects every file that belongs in the store archive.
 *
 * @param {string} [projectRoot] Extension root.
 * @returns {string[]} Sorted relative paths.
 */
function collectPackageFiles(projectRoot = PROJECT_ROOT) {
  const files = new Set(REQUIRED_ROOT_FILES);

  for (const directory of SOURCE_DIRECTORIES) {
    for (const file of listFilesRecursively(projectRoot, directory)) {
      files.add(file);
    }
  }

  for (const file of files) {
    const absolutePath = path.join(projectRoot, file);
    if (!fs.existsSync(absolutePath)) {
      throw new Error(`Missing package file: ${file}`);
    }
  }

  return [...files].sort();
}

/**
 * Reads all package files into memory.
 *
 * @param {string} projectRoot Extension root.
 * @param {string[]} files Relative file paths.
 * @returns {Record<string, Uint8Array>}
 */
function readPackageEntries(projectRoot, files) {
  const archiveEntries = {};
  for (const file of files) {
    archiveEntries[file] = fs.readFileSync(path.join(projectRoot, file));
  }
  return archiveEntries;
}

/**
 * Builds the store zip and verifies its contents.
 *
 * @param {object} [options] Build options.
 * @param {string} [options.projectRoot] Extension root.
 * @param {string} [options.outputPath] Zip destination. Defaults to store/yell-<version>.zip.
 * @returns {{ outputPath: string, files: string[], version: string, bytes: number }}
 */
function createPackage(options = {}) {
  const projectRoot = options.projectRoot || PROJECT_ROOT;
  const manifest = JSON.parse(fs.readFileSync(path.join(projectRoot, 'manifest.json'), 'utf8'));
  if (!/^\d+\.\d+\.\d+$/.test(manifest.version)) {
    throw new Error(`Invalid manifest version: ${manifest.version}`);
  }

  const outputPath =
    options.outputPath || path.join(projectRoot, 'store', `yell-${manifest.version}.zip`);
  const files = collectPackageFiles(projectRoot);
  const archiveEntries = readPackageEntries(projectRoot, files);
  const zipped = zipSync(archiveEntries, { level: 9 });
  const unpacked = unzipSync(zipped);

  if (!unpacked['manifest.json']) {
    throw new Error('Packaged archive is missing manifest.json at its root.');
  }
  for (const file of files) {
    if (!unpacked[file]) {
      throw new Error(`Packaged archive failed verification for: ${file}`);
    }
  }

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, zipped);

  return {
    outputPath,
    files,
    version: manifest.version,
    bytes: zipped.length,
  };
}

if (require.main === module) {
  try {
    const result = createPackage();
    console.log(
      `Built ${path.relative(PROJECT_ROOT, result.outputPath)} (${result.bytes} bytes, ${result.files.length} files, version ${result.version})`,
    );
  } catch (error) {
    console.error('Package build failed:', error);
    process.exitCode = 1;
  }
}

module.exports = {
  collectPackageFiles,
  createPackage,
};
