import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'acorn';
import { ancestor, simple } from 'acorn-walk';

const LINE_LIMIT = 100;
const BRANCH_LIMIT = 50;
const LIST_LIMIT = 20;
const STATUS_FILE = 'docs/codex/stav.md';

function javascriptFiles(root, directory) {
  const files = [];
  for (const entry of readdirSync(join(root, directory), { withFileTypes: true })) {
    const file = `${directory}/${entry.name}`;
    if (entry.isDirectory()) files.push(...javascriptFiles(root, file));
    else if (entry.isFile() && /\.[cm]?js$/u.test(entry.name)) files.push(file);
  }
  return files.sort();
}

function lineCount(source) {
  if (!source) return 0;
  const lines = source.split(/\r\n|[\n\r\u2028\u2029]/u);
  return lines.length - Number(lines.at(-1) === '');
}

function memberName(node) {
  if (node?.type !== 'MemberExpression') return undefined;
  return node.computed ? node.property.value : node.property.name;
}

function isMember(node, object, property) {
  return node?.object?.type === 'Identifier' && node.object.name === object && memberName(node) === property;
}

function functionName(node, ancestors) {
  const parent = ancestors.at(-2);
  if (parent?.type === 'VariableDeclarator') return parent.id.name;
  if (parent?.type === 'AssignmentExpression') return parent.left.name ?? memberName(parent.left);
  if (parent?.key && parent.value === node) {
    const name = parent.key.name ?? parent.key.value;
    const owner = ancestors.at(-3)?.type === 'ClassBody' ? ancestors.at(-4)?.id?.name : null;
    return owner && name !== undefined ? `${owner}.${name}` : name;
  }
  return node.id?.name;
}

function escapesHtml(node, name) {
  if (name === 'escapeHtml') return true;
  if (name !== 'plain' && name !== 'text') return false;
  // Ve výchozí revizi mají tři kopie jiné názvy, ale nahrazují stejné znaky.
  const entities = new Set();
  simple(node.body, { Literal: (literal) => entities.add(literal.value) });
  return ['&amp;', '&lt;', '&gt;'].every((entity) => entities.has(entity));
}

function scan(file, source, isGameCode) {
  let tree;
  try {
    tree = parse(source, {
      ecmaVersion: 'latest',
      sourceType: file.endsWith('.cjs') ? 'commonjs' : 'module',
      locations: true,
    });
  } catch (error) {
    throw new Error(`${file}: ${error.message}`, { cause: error });
  }

  let randomCalls = 0,
    replacesRandom = false,
    mocksMatchMedia = false;
  const definitions = { clamp: 0, clamp01: 0, escapeHtml: 0 };
  const functions = [],
    branches = new WeakMap();
  const countBranch = (node, _state, ancestors) => {
    if (node.type === 'SwitchCase' && node.test === null) return;
    // Stejně jako v auditu patří větve vnořené obsluhy i do rozsahu vnější funkce.
    for (const entry of ancestors) {
      if (
        entry.type === 'FunctionDeclaration' ||
        entry.type === 'FunctionExpression' ||
        entry.type === 'ArrowFunctionExpression'
      ) {
        branches.set(entry, (branches.get(entry) ?? 0) + 1);
      }
    }
  };

  ancestor(tree, {
    ...(isGameCode && {
      IfStatement: countBranch,
      ForStatement: countBranch,
      ForInStatement: countBranch,
      ForOfStatement: countBranch,
      WhileStatement: countBranch,
      DoWhileStatement: countBranch,
      ConditionalExpression: countBranch,
      LogicalExpression: countBranch,
      CatchClause: countBranch,
      SwitchCase: countBranch,
      Function(node, _state, ancestors) {
        const name = functionName(node, ancestors);
        if (name === 'clamp' || name === 'clamp01') definitions[name]++;
        if (escapesHtml(node, name)) definitions.escapeHtml++;
        functions.push({
          file,
          name: name ?? '<anonymní>',
          line: node.loc.start.line,
          lines: node.loc.end.line - node.loc.start.line + 1,
          branches: branches.get(node) ?? 0,
        });
      },
      VariableDeclarator(node) {
        const name = node.id.name;
        if ((name === 'clamp' || name === 'clamp01') && memberName(node.init) === name) definitions[name]++;
      },
      CallExpression(node) {
        if (isMember(node.callee, 'Math', 'random')) randomCalls++;
      },
    }),
    AssignmentExpression(node) {
      if (node.operator !== '=') return;
      replacesRandom ||= isMember(node.left, 'Math', 'random');
      mocksMatchMedia ||= isMember(node.left, 'globalThis', 'matchMedia');
    },
  });

  return { functions, definitions, randomCalls, replacesRandom, mocksMatchMedia };
}

export function codeMetrics(root) {
  const largestFiles = [],
    functions = [];
  const definitions = { clamp: 0, clamp01: 0, escapeHtml: 0 };
  const randomReplacementFiles = [],
    matchMediaTestFiles = [];
  let randomCalls = 0;

  for (const file of javascriptFiles(root, 'src')) {
    const source = readFileSync(join(root, file), 'utf8');
    const result = scan(file, source, true);
    largestFiles.push({ file, lines: lineCount(source) });
    functions.push(...result.functions);
    for (const name of Object.keys(definitions)) definitions[name] += result.definitions[name];
    randomCalls += result.randomCalls;
  }
  for (const directory of ['tests', 'tools']) {
    for (const file of javascriptFiles(root, directory)) {
      const result = scan(file, readFileSync(join(root, file), 'utf8'), false);
      if (result.replacesRandom) randomReplacementFiles.push(file);
      if (result.mocksMatchMedia && /^tests\/[^/]+\.test\.js$/u.test(file)) matchMediaTestFiles.push(file);
    }
  }

  return {
    boot: functions.find((fn) => fn.file === 'src/main.js' && fn.name === 'boot') ?? null,
    largestFiles: largestFiles.sort((a, b) => b.lines - a.lines).slice(0, LIST_LIMIT),
    functionsOver100Lines: functions.filter((fn) => fn.lines > LINE_LIMIT).length,
    functionsOver50Branches: functions.filter((fn) => fn.branches > BRANCH_LIMIT).length,
    longestFunctions: [...functions].sort((a, b) => b.lines - a.lines).slice(0, LIST_LIMIT),
    mostBranches: functions.sort((a, b) => b.branches - a.branches).slice(0, LIST_LIMIT),
    definitions,
    randomCalls,
    randomReplacementFiles,
    matchMediaTestFiles,
    statusFileBytes: statSync(join(root, STATUS_FILE)).size,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [root = process.cwd()] = process.argv.slice(2);
  if (root === '--help' || process.argv.length > 3) {
    console.log('Použití: node tools/code_metrics.mjs [kořen měřené pracovní kopie]');
    if (process.argv.length > 3) process.exitCode = 1;
  } else {
    console.log(JSON.stringify(codeMetrics(root), null, 2));
  }
}
