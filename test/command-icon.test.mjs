import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runNewCommand } from '../dist/commands/new-command.js';
import { validatePackages } from '../dist/index.js';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));

function withScaffold(mutateCommands, files = {}) {
  const fixture = mkdtempSync(join(root, '.command-icon-'));
  const result = runNewCommand('icon-task', {}, fixture);
  assert.equal(result.code, 0);
  const packagePath = join(fixture, 'icon-task');
  const commandsPath = join(packagePath, 'frontend', 'commands.json');
  const commands = JSON.parse(readFileSync(commandsPath, 'utf8'));
  mutateCommands(commands);
  writeFileSync(commandsPath, JSON.stringify(commands));
  for (const [relative, content] of Object.entries(files)) {
    const target = join(packagePath, relative);
    mkdirSync(join(target, '..'), { recursive: true });
    writeFileSync(target, content);
  }
  return { fixture, packagePath };
}

test('a command icon that points at an existing image validates', () => {
  const { fixture, packagePath } = withScaffold(
    (commands) => { commands.commands[0].icon = 'frontend/icons/what-is-this.avif'; },
    { 'frontend/icons/what-is-this.avif': 'avif-bytes' },
  );
  try {
    const result = validatePackages(packagePath);
    assert.equal(result.valid, true, result.errors.map((error) => error.message).join('\n'));
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});

test('a command icon whose file is missing is reported with the command id', () => {
  const { fixture, packagePath } = withScaffold((commands) => { commands.commands[0].icon = 'frontend/icons/missing.avif'; });
  try {
    const result = validatePackages(packagePath);
    assert.equal(result.valid, false);
    const error = result.errors.find((item) => /does not exist/.test(item.message));
    assert.ok(error, result.errors.map((item) => item.message).join('\n'));
    assert.match(error.field, /commands\[.+\]\.icon/);
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});

test('a command icon outside frontend/icons or with a wrong extension is rejected', () => {
  for (const icon of ['../manifest.json', 'frontend/icons/x.gif', 'frontend/other/x.avif', '/etc/passwd']) {
    const { fixture, packagePath } = withScaffold((commands) => { commands.commands[0].icon = icon; });
    try {
      const result = validatePackages(packagePath);
      assert.equal(result.valid, false, `expected ${icon} to be rejected`);
    } finally {
      rmSync(fixture, { recursive: true, force: true });
    }
  }
});

test('a command icon over 256 KB is rejected', () => {
  const { fixture, packagePath } = withScaffold(
    (commands) => { commands.commands[0].icon = 'frontend/icons/big.png'; },
    { 'frontend/icons/big.png': Buffer.alloc(256 * 1024 + 1) },
  );
  try {
    const result = validatePackages(packagePath);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((error) => /larger than/.test(error.message)));
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});
