import test from 'node:test';
import assert from 'node:assert/strict';
import { VERSION } from '../src/index.js';
test('la versión del formato de operaciones es un entero', () => assert.ok(Number.isInteger(VERSION)));
