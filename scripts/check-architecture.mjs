#!/usr/bin/env node

/**
 * PinchTube's lightweight architecture boundary checker.
 *
 * It deliberately uses the TypeScript parser rather than a regexp import scan:
 * type-only imports, exports, and literal dynamic imports all participate in the
 * graph. It is not a replacement for TypeScript module resolution or review.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoots = [path.join(root, 'server/src'), path.join(root, 'web/src')];
const supportedExtensions = ['.ts', '.tsx'];
const legacyPaths = [
  'server/src/db.ts', 'server/src/lib/playlists.ts', 'server/src/lib/videos.ts',
  'server/src/library/scanner.ts', 'server/src/media/transcoder.ts', 'server/src/settings.ts',
  'web/src/main.tsx', 'web/src/lib/api.ts',
];
const legacyDirectories = ['web/src/components', 'web/src/pages', 'web/src/lib', 'web/src/player'];
const errors = [];

let ts;
for (const candidate of [
  path.join(root, 'server/node_modules/typescript/lib/typescript.js'),
  path.join(root, 'web/node_modules/typescript/lib/typescript.js'),
]) {
  try {
    const imported = await import(pathToFileURL(candidate).href);
    ts = imported.default ?? imported;
    break;
  } catch (error) {
    if (error?.code !== 'ERR_MODULE_NOT_FOUND') throw error;
  }
}
if (!ts) {
  console.error('Architecture check cannot load TypeScript. Install the existing server development dependencies first (for example: npm --prefix server install).');
  process.exitCode = 2;
  process.exit();
}

const slash = (file) => path.relative(root, file).split(path.sep).join('/');
const isProductionSource = (file) => supportedExtensions.includes(path.extname(file)) && !/\.(?:test|integration\.test)\.[tj]sx?$/.test(file);
function filesBelow(directory) {
  const result = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const item = path.join(directory, entry.name);
    if (entry.isDirectory()) result.push(...filesBelow(item));
    else if (entry.isFile() && isProductionSource(item)) result.push(item);
  }
  return result;
}
function report(file, rule, detail) {
  errors.push(`${slash(file)}: ${rule} — ${detail}`);
}
function resolveRelative(from, specifier) {
  if (!specifier.startsWith('.')) return null;
  if (path.extname(specifier) === '.css') return null; // CSS has its own ordered entrypoint.
  const base = path.resolve(path.dirname(from), specifier);
  const extension = path.extname(base);
  const candidates = extension === '.js'
    ? [base.slice(0, -3) + '.ts', base.slice(0, -3) + '.tsx']
    : extension ? [base] : supportedExtensions.map((suffix) => base + suffix);
  candidates.push(...supportedExtensions.map((suffix) => path.join(base, `index${suffix}`)));
  return candidates.find((candidate) => fs.existsSync(candidate)) ?? null;
}
function stringLiteral(node) {
  return node && ts.isStringLiteralLike(node) ? node.text : null;
}
function importsOf(file) {
  const text = fs.readFileSync(file, 'utf8');
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const specifiers = [];
  const directFetches = [];
  const visit = (node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      const value = stringLiteral(node.moduleSpecifier);
      if (value) specifiers.push(value);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const value = stringLiteral(node.arguments[0]);
      if (value) specifiers.push(value);
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'fetch') {
      directFetches.push(node.getStart(source));
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { specifiers, directFetches };
}
function backendLayer(file) {
  const name = slash(file);
  if (name.startsWith('server/src/routes/')) return 'route';
  if (name.startsWith('server/src/modules/')) {
    if (/\.repository\.ts$/.test(name) || name.endsWith('/scanner/scan-persistence.ts')) return 'repository';
    if (/\.service\.ts$/.test(name)) return 'service';
    return 'domain-support';
  }
  if (name.startsWith('server/src/db/')) return 'database';
  if (name.startsWith('server/src/app/') || name === 'server/src/index.ts') return 'composition';
  return 'infrastructure';
}
function frontendArea(file) {
  const name = slash(file);
  const match = /^web\/src\/(app|shared|features)(?:\/([^/]+))?\//.exec(name);
  if (!match) return null;
  return match[1] === 'features' ? `feature:${match[2]}` : match[1];
}
function forbiddenBackendImport(from, to) {
  const fromLayer = backendLayer(from);
  const toLayer = backendLayer(to);
  if (fromLayer === 'route' && toLayer === 'database') return 'routes must not import database infrastructure directly';
  if (fromLayer === 'repository' && (toLayer === 'route' || toLayer === 'service')) return 'repositories must not depend on routes or services';
  if ((fromLayer === 'service' || fromLayer === 'domain-support') && toLayer === 'route') return 'domain modules must not depend on HTTP routes';
  if ((fromLayer === 'service' || fromLayer === 'repository' || fromLayer === 'domain-support') && toLayer === 'composition') return 'domain modules must not depend on the composition root';
  if (fromLayer === 'database' && (toLayer === 'route' || toLayer === 'service' || toLayer === 'repository')) return 'database infrastructure must not depend on application layers';
  return null;
}
function forbiddenFrontendImport(from, to) {
  const fromArea = frontendArea(from);
  const toArea = frontendArea(to);
  if (!fromArea || !toArea) return null;
  if (fromArea === 'shared' && (toArea === 'app' || toArea.startsWith('feature:'))) return 'shared code must not depend on app or feature implementations';
  if (fromArea.startsWith('feature:') && toArea === 'app') return 'features must not depend on app composition';
  return null;
}

for (const relative of legacyPaths) {
  if (fs.existsSync(path.join(root, relative))) report(path.join(root, relative), 'legacy module returned', 'remove it instead of recreating a compatibility facade');
}
for (const relative of legacyDirectories) {
  if (fs.existsSync(path.join(root, relative))) report(path.join(root, relative), 'legacy directory returned', 'place code in app, features, or shared');
}

const files = sourceRoots.flatMap(filesBelow);
const sourceSet = new Set(files);
const graph = new Map(files.map((file) => [file, []]));
for (const file of files) {
  const { specifiers, directFetches } = importsOf(file);
  const relative = slash(file);
  if (directFetches.length && relative.startsWith('web/src/') && ![
    'web/src/shared/api/client.ts',
    'web/src/features/downloads/offline.ts',
  ].includes(relative)) {
    report(file, 'bypassed API client', 'use shared/api/client.ts for JSON API requests');
  }
  for (const specifier of specifiers) {
    const target = resolveRelative(file, specifier);
    if (specifier.startsWith('.') && !target) {
      report(file, 'unresolved internal import', specifier);
      continue;
    }
    if (!target || !sourceSet.has(target)) continue;
    graph.get(file).push(target);
    const backendViolation = forbiddenBackendImport(file, target);
    const frontendViolation = forbiddenFrontendImport(file, target);
    if (backendViolation) report(file, backendViolation, `${specifier} -> ${slash(target)}`);
    if (frontendViolation) report(file, frontendViolation, `${specifier} -> ${slash(target)}`);
    if (slash(file) === 'web/src/shared/api/types.ts' && [
      'web/src/shared/api/client.ts',
      'web/src/shared/api/errors.ts',
    ].includes(slash(target))) {
      report(file, 'API types must not be a transport facade', `${specifier} -> ${slash(target)}`);
    }
  }
}

const state = new Map();
const stack = [];
function visit(file) {
  state.set(file, 'visiting');
  stack.push(file);
  for (const target of graph.get(file)) {
    if (state.get(target) === 'visiting') {
      const cycle = [...stack.slice(stack.indexOf(target)), target].map(slash).join(' -> ');
      report(file, 'circular dependency', cycle);
    } else if (!state.has(target)) visit(target);
  }
  stack.pop();
  state.set(file, 'done');
}
for (const file of files) if (!state.has(file)) visit(file);

if (errors.length) {
  console.error(`Architecture check failed with ${errors.length} violation(s):`);
  for (const error of errors) console.error(`- ${error}`);
  process.exitCode = 1;
} else {
  console.log(`Architecture check passed: ${files.length} production TypeScript/TSX modules, ${[...graph.values()].flat().length} internal dependency edges, no cycles.`);
}
