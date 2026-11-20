// Substitui o módulo "electron" nos testes (node --test corre fora do Electron).
// Só o que os módulos de dados usam: caminhos da aplicação.
const Module = require('module');
const path = require('path');
const os = require('os');

const ROOT = path.join(__dirname, '..', '..');
const stub = {
  app: {
    isPackaged: false,
    getAppPath: () => ROOT,
    getPath: (name) => path.join(os.tmpdir(), `quickverse-test-${name}`),
    getVersion: () => '0.0.0-test'
  }
};

const load = Module._load;
Module._load = function patched(request, ...rest) {
  if (request === 'electron') return stub;
  return load.call(this, request, ...rest);
};

module.exports = { ROOT };
