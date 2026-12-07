import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeModuleSource, sanitizeSourceForAnalysis } from '../src/engine/lexer.js';

test('sanitizeSourceForAnalysis strips comments and strings while preserving line count', () => {
  const src = [
    '// import { fake } from "./nope.js";',
    'const msg = "if (a && b) { while(true) {} }";',
    'export function realFn(x) {',
    '  if (x > 10) return x;',
    '  return 0;',
    '}'
  ].join('\n');

  const sanitized = sanitizeSourceForAnalysis(src, 'JavaScript');
  assert.equal(sanitized.split('\n').length, src.split('\n').length);
  assert.ok(!sanitized.includes('nope.js'));
  assert.ok(!sanitized.includes('while(true)'));

  const analysis = analyzeModuleSource('src/demo.js', src);
  assert.equal(analysis.imports.length, 0);
  assert.equal(analysis.complexity, 2); // base 1 + single real `if`
  assert.equal(analysis.symbols.length, 1);
  assert.equal(analysis.symbols[0].name, 'realFn');
});

test('analyzeModuleSource extracts ESM, CJS, PHP, and Python dependencies', () => {
  const js = `
    import { db } from './db.js';
    const helper = require('../utils/helper');
    export async function runJob() { return db; }
  `;
  const jsRes = analyzeModuleSource('jobs/worker.js', js);
  assert.deepEqual(
    jsRes.imports.map((i) => i.targetRaw),
    ['./db.js', '../utils/helper']
  );

  const php = `<?php
    require_once '../config/database.php';
    use App\\Services\\AuthService;
    class InvoiceController {
      public function index() {}
    }
  `;
  const phpRes = analyzeModuleSource('controllers/invoice.php', php);
  assert.equal(phpRes.language, 'PHP');
  assert.ok(phpRes.imports.some((i) => i.targetRaw === '../config/database.php'));
  assert.ok(phpRes.imports.some((i) => i.targetRaw === 'App/Services/AuthService'));
  assert.ok(phpRes.symbols.some((s) => s.name === 'InvoiceController' && s.type === 'class'));

  const py = `
from .models import User
import os, services.billing as billing

def process(x):
    if x > 0:
        return True
    return False
  `;
  const pyRes = analyzeModuleSource('app/tasks.py', py);
  assert.equal(pyRes.language, 'Python');
  assert.ok(pyRes.imports.some((i) => i.targetRaw === '.models'));
  assert.ok(pyRes.imports.some((i) => i.targetRaw === 'services.billing'));
  assert.equal(pyRes.complexity, 2);
});
