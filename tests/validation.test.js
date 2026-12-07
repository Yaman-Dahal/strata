import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {
  ValidationError,
  resolveWorkspaceFile,
  validateFindingStatus,
  validatePositiveInt,
  validateScanDirectory
} from '../src/utils/validation.js';

test('resolveWorkspaceFile blocks directory traversal outside workspace root', () => {
  const root = path.resolve('./samples/sentinel-payments');
  const valid = resolveWorkspaceFile(root, 'src/index.js');
  assert.ok(valid.endsWith(path.join('src', 'index.js')));

  assert.throws(() => resolveWorkspaceFile(root, '../../package.json'), ValidationError);
  assert.throws(() => resolveWorkspaceFile(root, '../nexus-php-core/index.php'), ValidationError);
  assert.throws(() => resolveWorkspaceFile(root, 'src/\0evil.js'), ValidationError);
});

test('validateScanDirectory rejects missing directories, null bytes, and enforces allowlist', () => {
  assert.throws(() => validateScanDirectory(''), ValidationError);
  assert.throws(() => validateScanDirectory('C:\\nonexistent_strata_dir_12345'), ValidationError);
  assert.throws(() => validateScanDirectory('./samples\0'), ValidationError);

  const samplePath = path.resolve('./samples/sentinel-payments');
  const allowedRoot = path.resolve('./samples');
  const forbiddenRoot = path.resolve('./src');

  assert.equal(validateScanDirectory(samplePath, [allowedRoot]), samplePath);
  assert.throws(() => validateScanDirectory(samplePath, [forbiddenRoot]), ValidationError);
});

test('primitive validators reject invalid inputs', () => {
  assert.equal(validatePositiveInt('42', 'id'), 42);
  assert.throws(() => validatePositiveInt('0', 'id'), ValidationError);
  assert.throws(() => validatePositiveInt('-3', 'id'), ValidationError);
  assert.throws(() => validatePositiveInt('abc', 'id'), ValidationError);

  assert.equal(validateFindingStatus('acknowledged'), 'acknowledged');
  assert.throws(() => validateFindingStatus('ignored'), ValidationError);
});
