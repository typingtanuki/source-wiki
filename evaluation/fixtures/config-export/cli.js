'use strict';

const { exportReport } = require('./export');

async function main(args) {
  if (args.length !== 2) throw new Error('Usage: node cli.js <config.json> <records.json>');
  const result = await exportReport(args[0], args[1]);
  console.log(`Exported ${result.count} records to ${result.output}`);
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { main };
