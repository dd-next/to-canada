// Keep current LMIA summaries aligned with the committed metadata, without network calls.
// Historical import and migration evidence outside the markers remains hand-written.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const metadataPath = 'public/data/lmia/metadata.json';
const startMarker = '<!-- lmia:summary:start -->';
const endMarker = '<!-- lmia:summary:end -->';
const months = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];
const number = (value) => value.toLocaleString('en-US');

function requireValue(condition, message) {
  if (!condition) throw new Error(`${metadataPath}: ${message}`);
}

function count(value, field) {
  requireValue(Number.isSafeInteger(value) && value >= 0, `${field} must be a nonnegative safe integer`);
}

function date(value, field) {
  requireValue(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value), `${field} must be an ISO date`);
  const parsed = new Date(`${value}T00:00:00Z`);
  requireValue(Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value,
    `${field} must be a valid calendar date`);
  return `${parsed.getUTCDate()} ${months[parsed.getUTCMonth()]} ${parsed.getUTCFullYear()}`;
}

function timestamp(value, field) {
  if (value === null) return '`null` (not recorded)';
  requireValue(typeof value === 'string'
    && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)
    && Number.isFinite(Date.parse(value)), `${field} must be an ISO timestamp or null`);
  date(value.slice(0, 10), field);
  return `\`${value}\``;
}

function summaries(metadata) {
  requireValue(metadata && typeof metadata === 'object' && metadata.schemaVersion === 1,
    'expected schemaVersion 1');
  requireValue(['ok', 'partial', 'failed'].includes(metadata.status), 'invalid status');
  const coverage = metadata.coverage;
  requireValue(coverage && typeof coverage === 'object', 'missing coverage');
  count(coverage.rowCount, 'coverage.rowCount');
  count(coverage.periodCount, 'coverage.periodCount');
  requireValue(Array.isArray(coverage.gaps), 'coverage.gaps must be an array');
  requireValue(Array.isArray(metadata.resources), 'resources must be an array');
  requireValue(metadata.errors === undefined || Array.isArray(metadata.errors), 'errors must be an array when present');
  requireValue(metadata.error === undefined || typeof metadata.error === 'string', 'error must be a string when present');

  const catalogue = metadata.catalogue;
  requireValue(catalogue == null || (typeof catalogue === 'object' && !Array.isArray(catalogue)),
    'catalogue must be an object when present');
  const catalogueCount = catalogue?.resourceCount;
  if (catalogueCount != null) count(catalogueCount, 'catalogue.resourceCount');
  const checkedAt = timestamp(metadata.lastSuccessfulCheckAt, 'lastSuccessfulCheckAt');
  const updatedAt = timestamp(metadata.lastSuccessfulUpdateAt, 'lastSuccessfulUpdateAt');

  let summary;
  if (coverage.periodCount === 0) {
    requireValue(coverage.rowCount === 0 && coverage.start === null && coverage.end === null
      && metadata.status === 'failed', 'empty coverage must have zero rows, null dates and failed status');
    summary = ['The committed snapshot contains **0 published records** across',
      '**0 reporting periods**; no reporting coverage is available.'];
  } else {
    const start = date(coverage.start, 'coverage.start');
    const end = date(coverage.end, 'coverage.end');
    requireValue(coverage.start <= coverage.end, 'coverage dates are reversed');
    summary = [`The committed snapshot contains **${number(coverage.rowCount)} published records** across`,
      `**${number(coverage.periodCount)} non-overlapping reporting period${coverage.periodCount === 1 ? '' : 's'}**, covering **${start}–${end}**.`];
  }

  const readme = [...summary];
  if (metadata.status !== 'ok') {
    readme.push(`Source-check status: \`${metadata.status}\`; see the LMIA documentation for details.`);
  }
  const sourceErrors = metadata.errors === undefined ? 'not recorded' : `**${number(metadata.errors.length)}**`;
  const catalogueResources = catalogueCount == null ? 'not recorded.' : `**${number(catalogueCount)}**, including alternatives.`;
  const detail = [...summary, '',
    `- Dataset status (\`status\`): \`${metadata.status}\`.`,
    `- Reported coverage gaps (\`coverage.gaps\`): **${number(coverage.gaps.length)}**; recorded source errors (\`errors\`): ${sourceErrors}.`,
    `- Selected resources (\`resources.length\`): **${number(metadata.resources.length)}**; catalogue resources (\`catalogue.resourceCount\`): ${catalogueResources}`,
    `- Last successful source check (\`lastSuccessfulCheckAt\`): ${checkedAt}.`,
    `- Last content update (\`lastSuccessfulUpdateAt\`): ${updatedAt}.`];
  if (metadata.error) detail.push('- Refresh failure (`error`): recorded; see the metadata for details.');
  return [{ path: 'README.md', indent: '  ', lines: readme },
    { path: 'docs/LMIA.md', indent: '', lines: detail }];
}

function updateBlock({ path, indent, lines }) {
  const filename = join(root, path);
  const original = readFileSync(filename, 'utf8');
  const markerCount = (marker) => [...original.matchAll(new RegExp(`^[\\t ]*${marker}[\\t ]*\\r?$`, 'gm'))].length;
  if (markerCount(startMarker) !== 1 || markerCount(endMarker) !== 1) {
    throw new Error(`${path}: expected exactly one LMIA summary marker pair`);
  }
  const start = new RegExp(`^${indent}${startMarker}(?=\\r?$)`, 'm').exec(original);
  const end = new RegExp(`^${indent}${endMarker}(?=\\r?$)`, 'm').exec(original);
  if (!start || !end || start.index >= end.index) {
    throw new Error(`${path}: LMIA markers must be ordered, on separate lines, with the expected indentation`);
  }
  const newline = original.includes('\r\n') ? '\r\n' : '\n';
  const block = [indent + startMarker, ...lines.map((line) => line ? indent + line : ''), indent + endMarker].join(newline);
  const updated = original.slice(0, start.index) + block + original.slice(end.index + end[0].length);
  return { path, filename, original, updated };
}

try {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== '--write')) {
    throw new Error('Usage: node scripts/check-lmia-docs.mjs [--write]');
  }
  const metadata = JSON.parse(readFileSync(join(root, metadataPath), 'utf8'));
  // Validate metadata and both documents before writing either file.
  const documents = summaries(metadata).map(updateBlock);
  const changed = documents.filter(({ original, updated }) => original !== updated);
  if (args[0] === '--write') {
    for (const document of changed) {
      writeFileSync(document.filename, document.updated, 'utf8');
      console.log(`Updated ${document.path} LMIA summary.`);
    }
    if (!changed.length) console.log('LMIA documentation already matches the committed metadata.');
  } else if (changed.length) {
    for (const document of changed) console.error(`${document.path}: LMIA summary differs from ${metadataPath}.`);
    console.error('Run npm run lmia:docs:update, then review the documentation diff.');
    process.exitCode = 1;
  } else {
    console.log('LMIA documentation matches the committed metadata (README.md and docs/LMIA.md).');
  }
} catch (error) {
  console.error(`LMIA documentation check failed: ${error.message}`);
  process.exitCode = 1;
}
