import test from 'node:test';
import assert from 'node:assert/strict';

import { parseCommand } from '../src/domain/commands.js';

test('English commands', () => {
  assert.deepEqual(parseCommand('water'), { type: 'water' });
  assert.deepEqual(parseCommand('open health'), { type: 'open', tab: 'health' });
  assert.deepEqual(parseCommand('go to work'), { type: 'open', tab: 'work' });

  const task = parseCommand('mark wake up done');
  assert.equal(task.type, 'task');
  assert.equal(task.name, 'wake up');
  assert.equal(task.status, 'YES');

  assert.equal(parseCommand('wake up no').status, 'NO');
  assert.equal(parseCommand('wake up partial').status, 'PARTIAL');
  assert.equal(parseCommand('wake up clear').status, '');

  assert.deepEqual(parseCommand('note buy milk'), { type: 'note', text: 'buy milk' });
});

test('Tamil and Tanglish commands', () => {
  assert.deepEqual(parseCommand('தண்ணீர் குடி'), { type: 'water' });
  assert.deepEqual(parseCommand('உணவு திற'), { type: 'open', tab: 'food' });

  const task = parseCommand('பணி முடிந்தது');
  assert.equal(task.type, 'task');
  assert.equal(task.status, 'YES');
});

test('reminder phrases fall through to the reminder parser', () => {
  assert.equal(parseCommand('6 maniku veetuku pora kari vanganum nyabaga paduthu').type, 'unknown');
  assert.equal(parseCommand('').type, 'unknown');
});
