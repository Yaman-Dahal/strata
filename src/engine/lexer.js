import path from 'node:path';

const EXTENSION_LANGUAGE = {
  '.js': 'JavaScript',
  '.mjs': 'JavaScript',
  '.cjs': 'JavaScript',
  '.jsx': 'JavaScript',
  '.ts': 'TypeScript',
  '.mts': 'TypeScript',
  '.tsx': 'TypeScript',
  '.php': 'PHP',
  '.phtml': 'PHP',
  '.py': 'Python',
  '.css': 'CSS',
  '.scss': 'CSS',
  '.html': 'HTML',
  '.htm': 'HTML',
  '.sql': 'SQL',
  '.json': 'JSON'
};

export const SUPPORTED_EXTENSIONS = new Set(Object.keys(EXTENSION_LANGUAGE));

export function detectLanguage(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return EXTENSION_LANGUAGE[ext] ?? 'Other';
}

/**
 * Strips comments and replaces string literal interiors with spaces while preserving line numbers.
 * This ensures branch counting and symbol extraction are not fooled by comments or string literals.
 */
export function sanitizeSourceForAnalysis(source, language) {
  const chars = Array.from(source);
  const out = new Array(chars.length);
  const len = chars.length;
  const isPython = language === 'Python';
  const isPhp = language === 'PHP';
  const isCss = language === 'CSS';
  const isHtml = language === 'HTML';

  let i = 0;
  while (i < len) {
    const ch = chars[i];
    const next = chars[i + 1] ?? '';

    // Preserve newlines verbatim so line numbers remain exact
    if (ch === '\n' || ch === '\r') {
      out[i] = ch;
      i += 1;
      continue;
    }

    // HTML comments <!-- ... -->
    if (isHtml && ch === '<' && source.slice(i, i + 4) === '<!--') {
      const end = source.indexOf('-->', i + 4);
      const stop = end === -1 ? len : end + 3;
      for (let k = i; k < stop; k += 1) {
        out[k] = chars[k] === '\n' ? '\n' : ' ';
      }
      i = stop;
      continue;
    }

    // Line comments: // (JS/TS/PHP) or # (Python/PHP)
    if ((!isPython && !isCss && !isHtml && ch === '/' && next === '/') || ((isPython || isPhp) && ch === '#')) {
      while (i < len && chars[i] !== '\n') {
        out[i] = ' ';
        i += 1;
      }
      continue;
    }

    // Block comments: /* ... */
    if (!isPython && !isHtml && ch === '/' && next === '*') {
      out[i] = ' ';
      out[i + 1] = ' ';
      i += 2;
      while (i < len) {
        if (chars[i] === '*' && chars[i + 1] === '/') {
          out[i] = ' ';
          out[i + 1] = ' ';
          i += 2;
          break;
        }
        out[i] = chars[i] === '\n' ? '\n' : ' ';
        i += 1;
      }
      continue;
    }

    // Triple-quoted strings in Python
    if (isPython && ((ch === '"' && next === '"' && chars[i + 2] === '"') || (ch === "'" && next === "'" && chars[i + 2] === "'"))) {
      const quote = ch;
      out[i] = quote;
      out[i + 1] = ' ';
      out[i + 2] = ' ';
      i += 3;
      while (i < len) {
        if (chars[i] === '\\' && i + 1 < len) {
          out[i] = ' ';
          out[i + 1] = chars[i + 1] === '\n' ? '\n' : ' ';
          i += 2;
          continue;
        }
        if (chars[i] === quote && chars[i + 1] === quote && chars[i + 2] === quote) {
          out[i] = ' ';
          out[i + 1] = ' ';
          out[i + 2] = quote;
          i += 3;
          break;
        }
        out[i] = chars[i] === '\n' ? '\n' : ' ';
        i += 1;
      }
      continue;
    }

    // Single, double, or template literals
    if (ch === '"' || ch === "'" || (!isPython && !isPhp && ch === '`')) {
      const quote = ch;
      out[i] = quote;
      i += 1;
      while (i < len) {
        if (chars[i] === '\\' && i + 1 < len) {
          out[i] = ' ';
          out[i + 1] = chars[i + 1] === '\n' ? '\n' : ' ';
          i += 2;
          continue;
        }
        if (chars[i] === quote) {
          out[i] = quote;
          i += 1;
          break;
        }
        out[i] = chars[i] === '\n' ? '\n' : ' ';
        i += 1;
      }
      continue;
    }

    out[i] = ch;
    i += 1;
  }

  return out.join('');
}

function lineNumberAt(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function extractJsTsDetails(rawSource, sanitized) {
  const imports = [];
  const symbols = [];
  const seenImports = new Set();

  const addImport = (specifier, kind, index) => {
    const clean = specifier.trim();
    if (!clean) return;
    const line = lineNumberAt(rawSource, index);
    const key = `${kind}:${clean}:${line}`;
    if (seenImports.has(key)) return;
    seenImports.add(key);
    imports.push({ targetRaw: clean, kind, lineNumber: line });
  };

  // Use rawSource only at positions that are NOT inside comments in sanitized text
  const patterns = [
    { re: /\b(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g, kind: 'esm-import' },
    { re: /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g, kind: 'dynamic-import' },
    { re: /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g, kind: 'cjs-require' }
  ];

  for (const { re, kind } of patterns) {
    let match;
    while ((match = re.exec(rawSource)) !== null) {
      // Confirm the keyword itself wasn't inside a comment or outer string
      if (sanitized[match.index] === ' ') continue;
      addImport(match[1], kind, match.index);
    }
  }

  const symbolPatterns = [
    { re: /\b(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g, type: 'function' },
    { re: /\b(?:export\s+)?class\s+([A-Za-z_$][A-Za-z0-9_$]*)\b/g, type: 'class' },
    { re: /\b(?:export\s+)?(?:const|let)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][A-Za-z0-9_$]*)\s*=>/g, type: 'arrow-fn' }
  ];

  const seenSymbols = new Set();
  for (const { re, type } of symbolPatterns) {
    let match;
    while ((match = re.exec(sanitized)) !== null) {
      const name = match[1];
      const line = lineNumberAt(rawSource, match.index);
      const key = `${type}:${name}:${line}`;
      if (!seenSymbols.has(key)) {
        seenSymbols.add(key);
        symbols.push({ name, type, line });
      }
    }
  }

  return { imports, symbols };
}

function extractPhpDetails(rawSource, sanitized) {
  const imports = [];
  const symbols = [];
  const seen = new Set();

  const includeRe = /\b(require_once|require|include_once|include)\s*(?:\(\s*)?['"]([^'"]+)['"]\s*\)?/g;
  let match;
  while ((match = includeRe.exec(rawSource)) !== null) {
    if (sanitized[match.index] === ' ') continue;
    const line = lineNumberAt(rawSource, match.index);
    const key = `${match[1]}:${match[2]}:${line}`;
    if (!seen.has(key)) {
      seen.add(key);
      imports.push({ targetRaw: match[2], kind: match[1], lineNumber: line });
    }
  }

  const useRe = /\buse\s+([A-Za-z_\\][A-Za-z0-9_\\]*)\s*;/g;
  while ((match = useRe.exec(sanitized)) !== null) {
    const line = lineNumberAt(rawSource, match.index);
    const targetRaw = match[1].replace(/\\/g, '/');
    const key = `php-use:${targetRaw}:${line}`;
    if (!seen.has(key)) {
      seen.add(key);
      imports.push({ targetRaw, kind: 'php-use', lineNumber: line });
    }
  }

  const fnRe = /\bfunction\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;
  while ((match = fnRe.exec(sanitized)) !== null) {
    symbols.push({ name: match[1], type: 'function', line: lineNumberAt(rawSource, match.index) });
  }

  const classRe = /\b(?:class|interface|trait)\s+([A-Za-z_][A-Za-z0-9_]*)\b/g;
  while ((match = classRe.exec(sanitized)) !== null) {
    symbols.push({ name: match[1], type: 'class', line: lineNumberAt(rawSource, match.index) });
  }

  return { imports, symbols };
}

function extractPythonDetails(rawSource, sanitized) {
  const imports = [];
  const symbols = [];
  const seen = new Set();

  const fromRe = /^\s*from\s+([.A-Za-z0-9_]+)\s+import\s+/gm;
  let match;
  while ((match = fromRe.exec(sanitized)) !== null) {
    const line = lineNumberAt(rawSource, match.index);
    const key = `py-from:${match[1]}:${line}`;
    if (!seen.has(key)) {
      seen.add(key);
      imports.push({ targetRaw: match[1], kind: 'py-from', lineNumber: line });
    }
  }

  const impRe = /^\s*import\s+([A-Za-z0-9_.,\s]+)/gm;
  while ((match = impRe.exec(sanitized)) !== null) {
    const line = lineNumberAt(rawSource, match.index);
    for (const part of match[1].split(',')) {
      const mod = part.trim().split(/\s+as\s+/)[0]?.trim();
      if (!mod) continue;
      const key = `py-import:${mod}:${line}`;
      if (!seen.has(key)) {
        seen.add(key);
        imports.push({ targetRaw: mod, kind: 'py-import', lineNumber: line });
      }
    }
  }

  const defRe = /^\s*(?:async\s+)?def\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/gm;
  while ((match = defRe.exec(sanitized)) !== null) {
    symbols.push({ name: match[1], type: 'function', line: lineNumberAt(rawSource, match.index) });
  }

  const classRe = /^\s*class\s+([A-Za-z_][A-Za-z0-9_]*)\b/gm;
  while ((match = classRe.exec(sanitized)) !== null) {
    symbols.push({ name: match[1], type: 'class', line: lineNumberAt(rawSource, match.index) });
  }

  return { imports, symbols };
}

function extractWebAssetDetails(rawSource, sanitized, language) {
  const imports = [];
  if (language === 'CSS') {
    const re = /@import\s+(?:url\(\s*)?['"]([^'"]+)['"]\s*\)?/g;
    let match;
    while ((match = re.exec(rawSource)) !== null) {
      if (sanitized[match.index] === ' ') continue;
      imports.push({ targetRaw: match[1], kind: 'css-import', lineNumber: lineNumberAt(rawSource, match.index) });
    }
  } else if (language === 'HTML') {
    const re = /<(?:script|link)\b[^>]*(?:src|href)\s*=\s*['"]([^'"]+)['"]/gi;
    let match;
    while ((match = re.exec(rawSource)) !== null) {
      if (sanitized[match.index] === ' ') continue;
      imports.push({ targetRaw: match[1], kind: 'html-asset', lineNumber: lineNumberAt(rawSource, match.index) });
    }
  }
  return { imports, symbols: [] };
}

/**
 * Computes line counts, cyclomatic complexity, and max nesting depth from sanitized source.
 */
export function computeStructuralMetrics(rawSource, sanitized, language) {
  const rawLines = rawSource.split(/\r?\n/);
  const sanitizedLines = sanitized.split(/\r?\n/);
  const loc = rawLines.length;
  let sloc = 0;
  for (const line of sanitizedLines) {
    if (line.trim().length > 0) sloc += 1;
  }

  // McCabe cyclomatic complexity approximation over decision points
  let complexity = 1;
  const branchRe = /\b(if|else\s+if|elif|for|while|case|catch|except)\b|\?\?|&&|\|\||\?(?=[^:]*:)/g;
  const matches = sanitized.match(branchRe);
  if (matches) {
    complexity += matches.length;
  }

  let maxNesting = 0;
  if (language === 'Python') {
    for (const line of sanitizedLines) {
      if (!line.trim()) continue;
      const indent = line.match(/^(\s*)/)[1].replace(/\t/g, '    ').length;
      const depth = Math.floor(indent / 4);
      if (depth > maxNesting) maxNesting = depth;
    }
  } else {
    let depth = 0;
    for (let i = 0; i < sanitized.length; i += 1) {
      const ch = sanitized[i];
      if (ch === '{') {
        depth += 1;
        if (depth > maxNesting) maxNesting = depth;
      } else if (ch === '}') {
        depth = Math.max(0, depth - 1);
      }
    }
  }

  return { loc, sloc, complexity, maxNesting };
}

export function analyzeModuleSource(relPath, rawSource) {
  const language = detectLanguage(relPath);
  const sanitized = sanitizeSourceForAnalysis(rawSource, language);

  let details = { imports: [], symbols: [] };
  if (language === 'JavaScript' || language === 'TypeScript') {
    details = extractJsTsDetails(rawSource, sanitized);
  } else if (language === 'PHP') {
    details = extractPhpDetails(rawSource, sanitized);
  } else if (language === 'Python') {
    details = extractPythonDetails(rawSource, sanitized);
  } else if (language === 'CSS' || language === 'HTML') {
    details = extractWebAssetDetails(rawSource, sanitized, language);
  }

  const metrics = computeStructuralMetrics(rawSource, sanitized, language);
  const previewLines = rawSource.split(/\r?\n/).slice(0, 60).join('\n');

  return {
    language,
    imports: details.imports,
    symbols: details.symbols.slice(0, 40),
    functionCount: details.symbols.filter((s) => s.type !== 'class').length,
    ...metrics,
    sanitized,
    snippetPreview: previewLines
  };
}
