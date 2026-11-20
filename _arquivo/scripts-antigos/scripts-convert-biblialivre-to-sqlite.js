// convert-biblialivre-to-sqlite.js
const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

/* Configurações principais */
const PROJECT_ROOT = path.resolve(__dirname);
const INPUT_JSON = path.join(PROJECT_ROOT, 'biblialivre.json');
const OUTPUT_DIR = path.join(PROJECT_ROOT, 'database');
const OUTPUT_DB = path.join(OUTPUT_DIR, 'biblia.sqlite');

/* ... restante do script exatamente como antes ... */