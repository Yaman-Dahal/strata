import crypto from 'node:crypto';
import { shannonEntropy } from './metrics.js';

const RULES = [
  {
    ruleId: 'SAST-EVAL-001',
    severity: 'high',
    category: 'Code Injection',
    title: 'Dynamic code evaluation sink',
    description: 'Dynamic evaluation via eval() or new Function() can allow arbitrary code execution if reached by untrusted input.',
    languages: ['JavaScript', 'TypeScript', 'PHP', 'Python'],
    pattern: /\b(eval|exec)\s*\(|new\s+Function\s*\(/g
  },
  {
    ruleId: 'SAST-CMD-002',
    severity: 'critical',
    category: 'Command Injection',
    title: 'Shell command execution sink',
    description: 'Direct shell invocation (shell_exec, execSync, os.system, subprocess shell=True) risks OS command injection.',
    languages: ['JavaScript', 'TypeScript', 'PHP', 'Python'],
    pattern: /\b(shell_exec|passthru|proc_open|execSync|os\.system)\s*\(|subprocess\.\w+\([^)]*shell\s*=\s*True/g
  },
  {
    ruleId: 'SAST-XSS-003',
    severity: 'high',
    category: 'Cross-Site Scripting',
    title: 'Unsafe DOM HTML injection sink',
    description: 'Assigning raw strings to innerHTML, outerHTML, document.write, or dangerouslySetInnerHTML bypasses DOM encoding.',
    languages: ['JavaScript', 'TypeScript', 'HTML'],
    pattern: /\b(innerHTML|outerHTML)\s*=|\bdocument\.write\s*\(|\bdangerouslySetInnerHTML\b/g
  },
  {
    ruleId: 'SAST-SQLI-004',
    severity: 'critical',
    category: 'SQL Injection',
    title: 'Interpolated SQL query construction',
    description: 'Building SQL statements with template interpolation or string concatenation risks SQL injection. Use prepared statements.',
    languages: ['JavaScript', 'TypeScript', 'PHP', 'Python'],
    pattern: /(?:SELECT|INSERT|UPDATE|DELETE)\b[^;\n]*(?:\$\{[^}]+\}|\.\s*\$[A-Za-z_]\w*|\+\s*[A-Za-z_$][\w$]*)/gi
  },
  {
    ruleId: 'SAST-CRYPTO-005',
    severity: 'medium',
    category: 'Weak Cryptography',
    title: 'Legacy hash or non-CSPRNG usage',
    description: 'MD5/SHA-1 hashes and Math.random() are unsuitable for password hashing, signatures, or security tokens.',
    languages: ['JavaScript', 'TypeScript', 'PHP', 'Python'],
    pattern: /\b(?:md5|sha1)\s*\(|createHash\s*\(\s*['"](?:md5|sha1)['"]\s*\)/gi
  },
  {
    ruleId: 'SAST-TLS-006',
    severity: 'high',
    category: 'Transport Security',
    title: 'TLS certificate verification disabled',
    description: 'Disabling TLS verification exposes traffic to man-in-the-middle interception.',
    languages: ['JavaScript', 'TypeScript', 'PHP', 'Python'],
    pattern: /rejectUnauthorized\s*:\s*false|CURLOPT_SSL_VERIFYPEER\s*,\s*(?:false|0)|verify\s*=\s*False/g
  }
];

const SECRET_ASSIGN_RE = /\b([A-Za-z_]*(?:SECRET|TOKEN|API_KEY|APIKEY|PASSWORD|PASSWD|PRIVATE_KEY|AUTH_KEY)[A-Za-z0-9_]*)\s*[:=]\s*['"]([A-Za-z0-9_\-+/=]{14,})['"]/gi;
const KNOWN_TOKEN_RE = /\b(ghp_[A-Za-z0-9]{20,}|sk_live_[A-Za-z0-9]{16,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z\-_]{30,})\b/g;

function makeFingerprint(relPath, ruleId, lineText) {
  return crypto
    .createHash('sha1')
    .update(`${relPath}::${ruleId}::${lineText.trim()}`)
    .digest('hex')
    .slice(0, 16);
}

function isPlaceholderSecret(val) {
  const lower = val.toLowerCase();
  return (
    lower.includes('example') ||
    lower.includes('placeholder') ||
    lower.includes('your_') ||
    lower.includes('changeme') ||
    lower.includes('dummy') ||
    /^x+$/.test(lower)
  );
}

/**
 * Runs deterministic static security rules and entropy-based secret scanning on a source file.
 */
export function scanModuleSecurity(relPath, language, rawSource, sanitizedSource) {
  const findings = [];
  const rawLines = rawSource.split(/\r?\n/);
  const sanitizedLines = sanitizedSource.split(/\r?\n/);
  const seen = new Set();

  const pushFinding = (finding) => {
    const key = `${finding.ruleId}:${finding.lineNumber}`;
    if (seen.has(key)) return;
    seen.add(key);
    findings.push(finding);
  };

  for (let idx = 0; idx < rawLines.length; idx += 1) {
    const lineNumber = idx + 1;
    const rawLine = rawLines[idx];
    const cleanLine = sanitizedLines[idx] ?? '';
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // 1. Known credential prefixes & high-entropy secret assignments (checked on rawLine)
    KNOWN_TOKEN_RE.lastIndex = 0;
    let tokMatch;
    while ((tokMatch = KNOWN_TOKEN_RE.exec(rawLine)) !== null) {
      if (isPlaceholderSecret(tokMatch[1])) continue;
      pushFinding({
        relPath,
        ruleId: 'SAST-SEC-001',
        severity: 'critical',
        category: 'Hardcoded Secret',
        title: 'Recognized API credential pattern',
        description: 'Detected a high-confidence provider token literal in source code. Move credentials to environment variables.',
        lineNumber,
        codeExcerpt: trimmed.slice(0, 140),
        fingerprint: makeFingerprint(relPath, 'SAST-SEC-001', trimmed)
      });
    }

    SECRET_ASSIGN_RE.lastIndex = 0;
    let secMatch;
    while ((secMatch = SECRET_ASSIGN_RE.exec(rawLine)) !== null) {
      const candidate = secMatch[2];
      if (isPlaceholderSecret(candidate)) continue;
      const entropy = shannonEntropy(candidate);
      if (entropy >= 3.1) {
        pushFinding({
          relPath,
          ruleId: 'SAST-SEC-002',
          severity: 'high',
          category: 'Hardcoded Secret',
          title: `High-entropy credential literal (${entropy.toFixed(2)} bits/char)`,
          description: `Identifier "${secMatch[1]}" appears to hold an embedded secret literal rather than a runtime config reference.`,
          lineNumber,
          codeExcerpt: trimmed.slice(0, 140),
          fingerprint: makeFingerprint(relPath, 'SAST-SEC-002', `${secMatch[1]}:${entropy.toFixed(1)}`)
        });
      }
    }

    // 2. Language-aware static sink rules (SQLi uses rawLine since query templates live inside strings; others use cleanLine)
    for (const rule of RULES) {
      if (!rule.languages.includes(language)) continue;
      const targetText = rule.ruleId === 'SAST-SQLI-004' ? rawLine : cleanLine;
      rule.pattern.lastIndex = 0;
      if (rule.pattern.test(targetText)) {
        pushFinding({
          relPath,
          ruleId: rule.ruleId,
          severity: rule.severity,
          category: rule.category,
          title: rule.title,
          description: rule.description,
          lineNumber,
          codeExcerpt: trimmed.slice(0, 140),
          fingerprint: makeFingerprint(relPath, rule.ruleId, trimmed)
        });
      }
    }
  }

  return findings;
}
