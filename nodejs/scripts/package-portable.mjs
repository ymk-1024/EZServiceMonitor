import { execFileSync } from 'node:child_process';
import { chmod, copyFile, cp, mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const target = process.argv[2];
if (!['win32', 'linux'].includes(target) || target !== process.platform) {
    throw new Error('Build the package on the target OS and architecture.');
}
const windows = target === 'win32';

const root = fileURLToPath(new URL('../', import.meta.url));
const modules = join(root, 'node_modules');
const dependencies = execFileSync(process.execPath, [
    process.env.npm_execpath, 'ls', '--omit=dev', '--all', '--parseable',
], { cwd: root, encoding: 'utf8' }).trim().split(/\r?\n/);
const packages = new Set();
for (const dependency of dependencies) {
    const path = relative(root, dependency);
    if (!path) continue;
    const parts = relative(modules, dependency).split(sep);
    if (parts[0] === '..' || isAbsolute(relative(modules, dependency))) {
        throw new Error(`Dependency outside node_modules: ${dependency}`);
    }
    packages.add(join('node_modules', ...parts.slice(0, parts[0].startsWith('@') ? 2 : 1)));
}

const license = await fetch(`https://raw.githubusercontent.com/nodejs/node/${process.version}/LICENSE`, {
    signal: AbortSignal.timeout(15000),
});
if (!license.ok) throw new Error(`Could not download the Node.js license (HTTP ${license.status}).`);
const licenseText = await license.text();

const dist = join(root, 'dist');
await mkdir(dist, { recursive: true });
const output = await mkdtemp(join(dist, `EZServiceMonitor-${windows ? 'win' : 'linux'}-${process.arch}-`));

for (const path of ['server.mjs', 'package.json', '.env.example', 'src', 'migrations', join('dist', 'ui'), ...packages]) {
    await cp(join(root, path), join(output, path), { recursive: true, dereference: true });
}

const runtime = join(output, 'runtime');
await mkdir(runtime);
const executable = join(runtime, windows ? 'node.exe' : 'node');
await copyFile(process.execPath, executable);
await writeFile(join(runtime, 'LICENSE'), licenseText);
if (windows) {
    await writeFile(join(output, 'start.cmd'), [
        '@echo off',
        'setlocal',
        'pushd "%~dp0" || exit /b 1',
        '"%~dp0runtime\\node.exe" "%~dp0server.mjs"',
        'set "ezExitCode=%errorlevel%"',
        'popd',
        'exit /b %ezExitCode%',
        '',
    ].join('\r\n'));
} else {
    await chmod(executable, 0o755);
    await writeFile(join(output, 'start.sh'), [
        '#!/bin/sh',
        'set -eu',
        'CDPATH= cd -- "$(dirname -- "$0")"',
        'exec ./runtime/node ./server.mjs',
        '',
    ].join('\n'), { mode: 0o755 });
}
console.log(output);
