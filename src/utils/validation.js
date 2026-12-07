import fs from 'node:fs';
import path from 'node:path';

export class ValidationError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'ValidationError';
    this.statusCode = statusCode;
  }
}

const WINDOWS_SYSTEM_ROOTS = [
  'c:\\windows',
  'c:\\program files',
  'c:\\program files (x86)'
];

const POSIX_SYSTEM_ROOTS = ['/proc', '/sys', '/dev', '/etc', '/bin', '/sbin', '/usr/bin', '/usr/sbin'];

/**
 * Checks whether targetPath is strictly within parentDir (or equal to it).
 */
export function isPathInside(parentDir, targetPath) {
  const resolvedParent = path.resolve(parentDir);
  const resolvedTarget = path.resolve(targetPath);
  const normalizedParent = process.platform === 'win32' ? resolvedParent.toLowerCase() : resolvedParent;
  const normalizedTarget = process.platform === 'win32' ? resolvedTarget.toLowerCase() : resolvedTarget;
  if (normalizedTarget === normalizedParent) return true;
  const prefix = normalizedParent.endsWith(path.sep) ? normalizedParent : normalizedParent + path.sep;
  return normalizedTarget.startsWith(prefix);
}

/**
 * Validates and resolves a directory path for scanning.
 */
export function validateScanDirectory(rawPath, allowedRoots = []) {
  if (typeof rawPath !== 'string' || !rawPath.trim()) {
    throw new ValidationError('Directory path is required.');
  }
  if (rawPath.includes('\0')) {
    throw new ValidationError('Invalid null byte in directory path.');
  }

  const resolved = path.resolve(rawPath.trim());
  const normalized = process.platform === 'win32' ? resolved.toLowerCase() : resolved;

  // Reject scanning OS critical directories to avoid unbounded traversal or permission storms.
  const blockedRoots = process.platform === 'win32' ? WINDOWS_SYSTEM_ROOTS : POSIX_SYSTEM_ROOTS;
  for (const blocked of blockedRoots) {
    if (normalized === blocked || normalized.startsWith(blocked + path.sep)) {
      throw new ValidationError(`Scanning protected system directory "${resolved}" is not permitted.`, 403);
    }
  }

  if (Array.isArray(allowedRoots) && allowedRoots.length > 0) {
    const allowed = allowedRoots.some((root) => isPathInside(root, resolved));
    if (!allowed) {
      throw new ValidationError('Requested path is outside STRATA_ALLOWED_ROOTS.', 403);
    }
  }

  let stat;
  try {
    stat = fs.statSync(resolved);
  } catch {
    throw new ValidationError(`Directory does not exist: ${resolved}`, 404);
  }

  if (!stat.isDirectory()) {
    throw new ValidationError(`Target path is not a directory: ${resolved}`);
  }

  return resolved;
}

/**
 * Safely resolves a workspace-relative file path so traversal attempts (`../`) are blocked.
 */
export function resolveWorkspaceFile(workspaceRoot, relPath) {
  if (typeof relPath !== 'string' || !relPath.trim() || relPath.includes('\0')) {
    throw new ValidationError('Invalid module relative path.');
  }
  const normalizedRel = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const resolvedRoot = path.resolve(workspaceRoot);
  const resolvedFile = path.resolve(resolvedRoot, normalizedRel);
  if (!isPathInside(resolvedRoot, resolvedFile) || resolvedFile === resolvedRoot) {
    throw new ValidationError('Path traversal outside workspace root is forbidden.', 403);
  }
  return resolvedFile;
}

export function validateStringField(value, fieldName, { min = 1, max = 200, required = true } = {}) {
  if (value === undefined || value === null || value === '') {
    if (!required) return null;
    throw new ValidationError(`${fieldName} is required.`);
  }
  if (typeof value !== 'string') {
    throw new ValidationError(`${fieldName} must be a string.`);
  }
  const trimmed = value.trim();
  if (required && trimmed.length < min) {
    throw new ValidationError(`${fieldName} must be at least ${min} characters.`);
  }
  if (trimmed.length > max) {
    throw new ValidationError(`${fieldName} exceeds maximum length of ${max}.`);
  }
  return trimmed;
}

export function validatePositiveInt(raw, fieldName) {
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) {
    throw new ValidationError(`${fieldName} must be a positive integer.`);
  }
  return num;
}

const VALID_FINDING_STATUSES = new Set(['open', 'acknowledged', 'resolved']);

export function validateFindingStatus(status) {
  if (typeof status !== 'string' || !VALID_FINDING_STATUSES.has(status)) {
    throw new ValidationError('Status must be one of: open, acknowledged, resolved.');
  }
  return status;
}

/**
 * Reads and parses a JSON request body with strict byte-size enforcement.
 */
export async function parseJsonBody(req, maxBytes = 1024 * 1024) {
  const chunks = [];
  let total = 0;

  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      throw new ValidationError('Request payload exceeds maximum allowed size.', 413);
    }
    chunks.push(chunk);
  }

  if (chunks.length === 0) return {};
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};

  try {
    const parsed = JSON.parse(raw);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new ValidationError('Request body must be a JSON object.');
    }
    return parsed;
  } catch (err) {
    if (err instanceof ValidationError) throw err;
    throw new ValidationError('Malformed JSON payload.');
  }
}
