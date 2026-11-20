const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const projectRoot = path.resolve(__dirname, '..');
const sqliteDir = path.join(projectRoot, 'node_modules', 'sqlite3');

const candidatePaths = () => {
  const variants = [
    path.join(sqliteDir, 'build', 'Release', 'node_sqlite3.node'),
    path.join(sqliteDir, 'build', 'Debug', 'node_sqlite3.node')
  ];

  if (process.versions.modules) {
    variants.push(
      path.join(
        sqliteDir,
        'lib',
        'binding',
        `node-v${process.versions.modules}-${process.platform}-${process.arch}`,
        'node_sqlite3.node'
      )
    );
  }

  if (process.versions.napi) {
    variants.push(
      path.join(
        sqliteDir,
        'lib',
        'binding',
        `napi-v${process.versions.napi}-${process.platform}-${process.arch}`,
        'node_sqlite3.node'
      )
    );
  }

  return variants;
};

const hasBinding = () => candidatePaths().some((bindingPath) => fs.existsSync(bindingPath));

if (!fs.existsSync(sqliteDir)) {
  console.warn('sqlite3 dependency not installed yet, skipping binding check.');
  process.exit(0);
}

if (hasBinding()) {
  console.log('sqlite3 native binding already present.');
  process.exit(0);
}

console.log('sqlite3 native binding not found. Downloading the correct prebuilt package...');

let prebuildBin;
try {
  prebuildBin = require.resolve('prebuild-install/bin.js', { paths: [sqliteDir] });
} catch (err) {
  console.error('Unable to locate prebuild-install. Make sure dependencies were installed correctly.');
  process.exit(1);
}

const result = spawnSync(process.execPath, [prebuildBin, '-r', 'napi'], {
  cwd: sqliteDir,
  stdio: 'inherit'
});

if (result.status !== 0) {
  console.error('Failed to download sqlite3 prebuilt binary. Install build tools and run `npm rebuild sqlite3` manually.');
  process.exit(result.status || 1);
}

if (!hasBinding()) {
  console.error('sqlite3 binding is still missing even after running prebuild-install.');
  process.exit(1);
}

console.log('sqlite3 native binding ready.');
