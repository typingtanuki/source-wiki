'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

const defaults = Object.freeze({
  output: 'export/report.json',
  format: 'json',
  includeArchived: false,
  overwrite: false,
});

async function loadConfig(file) {
  const raw = JSON.parse(await fs.readFile(file, 'utf8'));
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Configuration must be an object');
  }
  for (const key of Object.keys(raw)) {
    if (!Object.hasOwn(defaults, key)) throw new Error(`Unsupported option: ${key}`);
  }
  const config = { ...defaults, ...raw };
  if (typeof config.output !== 'string' || config.output.length === 0) {
    throw new Error('output must be a non-empty string');
  }
  if (!['json', 'csv'].includes(config.format)) throw new Error('format must be json or csv');
  for (const key of ['includeArchived', 'overwrite']) {
    if (typeof config[key] !== 'boolean') throw new Error(`${key} must be a boolean`);
  }
  // Resolve paths relative to the configuration file, not the caller's directory.
  config.output = path.resolve(path.dirname(path.resolve(file)), config.output);
  return config;
}

module.exports = { defaults, loadConfig };
