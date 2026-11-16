'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { loadConfig } = require('./config');

function render(records, format) {
  if (format === 'json') return `${JSON.stringify(records, null, 2)}\n`;
  const cell = (value) => `"${String(value).replaceAll('"', '""')}"`;
  return `id,name\n${records.map((record) => `${cell(record.id)},${cell(record.name)}\n`).join('')}`;
}

async function exportReport(configFile, inputFile) {
  const config = await loadConfig(configFile);
  const records = JSON.parse(await fs.readFile(inputFile, 'utf8'));
  if (!Array.isArray(records)) throw new Error('Input must be an array');
  const selected = config.includeArchived ? records : records.filter((record) => !record.archived);
  const contents = render(selected, config.format);
  await fs.mkdir(path.dirname(config.output), { recursive: true });
  await fs.writeFile(config.output, contents, { flag: config.overwrite ? 'w' : 'wx' });
  return { output: config.output, count: selected.length };
}

module.exports = { render, exportReport };
