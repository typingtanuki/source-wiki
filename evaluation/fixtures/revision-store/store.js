#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

class ConflictError extends Error {
  constructor(expected, actual) {
    super(`revision conflict: expected ${expected}, actual ${actual}`);
    this.name = 'ConflictError';
  }
}

class RevisionStore {
  constructor(directory) {
    this.directory = directory;
    this.statePath = path.join(directory, 'state.json');
    this.eventsPath = path.join(directory, 'events');
    fs.mkdirSync(directory, { recursive: true });
  }

  read() {
    if (!fs.existsSync(this.statePath)) {
      return { revision: 0, values: {}, outbox: [] };
    }
    return JSON.parse(fs.readFileSync(this.statePath, 'utf8'));
  }

  // Transactions are intended for a single process at a time.
  transaction(change) {
    const state = this.read();
    const result = change(state);
    const temporary = `${this.statePath}.${process.pid}.tmp`;
    try {
      fs.writeFileSync(temporary, JSON.stringify(state, null, 2) + '\n');
      fs.renameSync(temporary, this.statePath);
    } finally {
      if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
    }
    return result;
  }

  update(expectedRevision, changes) {
    const revision = this.transaction((state) => {
      if (state.revision !== expectedRevision) {
        throw new ConflictError(expectedRevision, state.revision);
      }
      for (const change of changes) {
        if (change.value === null) {
          if (!Object.hasOwn(state.values, change.key)) {
            throw new Error(`cannot delete missing key: ${change.key}`);
          }
          delete state.values[change.key];
        } else {
          state.values[change.key] = change.value;
        }
      }
      state.revision += 1;
      state.outbox.push({ revision: state.revision, changes });
      return state.revision;
    });
    this.recover();
    return revision;
  }

  recover() {
    const pending = this.read().outbox;
    fs.mkdirSync(this.eventsPath, { recursive: true });
    for (const event of pending) {
      const eventPath = path.join(this.eventsPath, `${event.revision}.json`);
      try {
        fs.writeFileSync(eventPath, JSON.stringify(event, null, 2) + '\n', { flag: 'wx' });
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
      }
      this.transaction((state) => {
        state.outbox = state.outbox.filter((entry) => entry.revision !== event.revision);
      });
    }
  }
}

function main(args) {
  const [directory, command, ...rest] = args;
  if (!directory || !command) throw new Error('usage: node store.js DIRECTORY read|update|recover [arguments]');
  const store = new RevisionStore(directory);
  if (command === 'read' && rest.length === 0) {
    console.log(JSON.stringify(store.read(), null, 2));
  } else if (command === 'update' && rest.length === 2) {
    const expected = Number(rest[0]);
    const changes = JSON.parse(rest[1]);
    if (!Number.isSafeInteger(expected) || expected < 0 || !Array.isArray(changes) ||
        changes.some((change) => !change || typeof change.key !== 'string' ||
          !(typeof change.value === 'string' || change.value === null))) {
      throw new Error('update requires a nonnegative revision and an array of {key, value}; value must be a string or null');
    }
    console.log(store.update(expected, changes));
  } else if (command === 'recover' && rest.length === 0) {
    store.recover();
  } else {
    throw new Error('invalid command or arguments');
  }
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(`${error.name}: ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { ConflictError, RevisionStore };
