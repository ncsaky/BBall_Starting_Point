// The game's main script is split into page files: app.js (the shared core) and app-*.js, loaded in that order by
// index.html. Tests that read "the app source" get every file joined in load order, so moving a function from one
// file to another never breaks a test. Usage: const app = require('./app_source.cjs')();
const fs = require('node:fs');
const path = require('node:path');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
let cached;

function appFiles() {
  const index = fs.readFileSync(path.join(gui, 'index.html'), 'utf8');
  return [...index.matchAll(/<script src="\/(app(?:-[a-z0-9-]+)?\.js)\?v=[^"]*"/g)].map((match) => match[1]);
}

function appSource() {
  if (cached === undefined) cached = appFiles().map((name) => fs.readFileSync(path.join(gui, name), 'utf8')).join('');
  return cached;
}

module.exports = appSource;
module.exports.appFiles = appFiles;
