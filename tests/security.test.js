import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeModuleSource } from '../src/engine/lexer.js';
import { scanModuleSecurity } from '../src/engine/security.js';
import { shannonEntropy } from '../src/engine/metrics.js';

test('shannonEntropy measures randomness accurately', () => {
  assert.equal(shannonEntropy(''), 0);
  assert.equal(shannonEntropy('aaaaaa'), 0);
  assert.ok(shannonEntropy('aB9$xK2!pQ7#mZ4@') > 3.5);
});

test('scanModuleSecurity detects high-entropy secrets, SQLi, XSS, and skips placeholders', () => {
  const code = `
    const API_KEY = "example_placeholder_key_value";
    const PAYMENT_SECRET = "wsec_9f3a8c1e7b2d6053a1f94c7e";
    const sql = \`SELECT * FROM users WHERE id = \${userId}\`;
    element.innerHTML = userInput;
  `;

  const parsed = analyzeModuleSource('src/risky.js', code);
  const findings = scanModuleSecurity('src/risky.js', parsed.language, code, parsed.sanitized);

  const ruleIds = new Set(findings.map((f) => f.ruleId));
  assert.ok(ruleIds.has('SAST-SEC-002'));
  assert.ok(ruleIds.has('SAST-SQLI-004'));
  assert.ok(ruleIds.has('SAST-XSS-003'));
  assert.equal(findings.some((f) => f.codeExcerpt.includes('example_placeholder')), false);
});
