import { containsUnexpectedUuid } from './publicVendorIdentifiers.js'
import { containsCredential, privateArtifact } from './privacyPatterns.js'
import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { extname, join, relative } from 'node:path'

const root = process.cwd()
const ignoredDirectories = new Set([
  '.git',
  'coverage',
  'node_modules',
  '.local',
  '.wrangler',
  'artifacts',
  // Agent session logs and task reports (briefs, reports, review diffs).
  // Entirely gitignored and never touched by `npm run build`, so nothing
  // here can reach a shipped artifact. Report files legitimately quote
  // absolute repo paths (that's the documentation convention), which would
  // otherwise trip the exactHome check below with no privacy benefit.
  '.superpowers',
])
const textExtensions = new Set([
  '.css',
  '.html',
  '.js',
  '.json',
  '.jsonl',
  '.csv',
  '.md',
  '.mjs',
  '.ts',
  '.tsx',
  '.txt',
  '.yaml',
  '.yml',
])
const exactHome = homedir().replaceAll('\\', '/').toLowerCase()
const privateNames = (process.env.DEVTAX_PRIVATE_NAMES ?? '')
  .split(',')
  .map((value) => value.trim().toLowerCase())
  .filter(Boolean)
const findings: string[] = []

function visit(path: string): void {
  const file = relative(root, path).replaceAll('\\', '/')
  const releaseSurface = /^(?:dist|public|fixtures)(?:\/|$)/.test(file)
  const stats = lstatSync(path)
  if (
    stats.isSymbolicLink() ||
    (!stats.isDirectory() && !stats.isFile()) ||
    (releaseSurface && stats.isFile() && stats.nlink > 1)
  ) {
    if (releaseSurface)
      findings.push('A release surface contains a filesystem link or special file.')
    return
  }
  if (
    releaseSurface &&
    (privateArtifact.test(file) ||
      /^((dist|public)\/.*|fixtures\/(?!claude\/synthetic-history\.jsonl$|codex\/2026\/04\/synthetic-session\.jsonl$).*)\.jsonl$/i.test(
        file,
      ) ||
      /(?:^|\/)(?:local-usage|raw-usage|unsanitized-[^/]+)\.json$/i.test(file))
  ) {
    findings.push('A release surface contains a forbidden private artifact.')
    return
  }
  if (stats.isDirectory()) {
    const name = path.split(/[\\/]/).at(-1)
    if (!releaseSurface && name && ignoredDirectories.has(name)) {
      return
    }
    for (const child of readdirSync(path)) {
      visit(join(path, child))
    }
    return
  }

  if (!textExtensions.has(extname(path).toLowerCase())) {
    return
  }

  const raw = readFileSync(path, 'utf8')
  if (containsCredential(raw)) findings.push('Scanned text contains a credential or private key.')
  const content = raw.replaceAll('\\', '/').replaceAll(/\/+/g, '/').toLowerCase()
  if (content.includes(exactHome)) {
    findings.push(`${file}: contains the current user's home path`)
  }

  for (const privateName of privateNames) {
    if (content.includes(privateName)) {
      findings.push(`${file}: contains a configured private project name`)
    }
  }

  if (releaseSurface && /"(prompt|response|sourcecode|absolutepath)"\s*:/.test(content)) {
    findings.push(`${file}: contains a forbidden raw-content field`)
  }

  if (releaseSurface && containsUnexpectedUuid(content, file)) {
    findings.push(`${file}: contains a UUID-like identifier`)
  }

  if (releaseSurface && /(?:[a-z]:\/users\/[^./\s]+|\/(?:home|users)\/[^./\s]+)\//i.test(content)) {
    findings.push(`${file}: contains an absolute user-home path`)
  }

  // session_references isolates raw identifiers (design doc 4.2/11): its
  // column names must never surface in a shipped/exported artifact, since
  // their presence would signal the underlying values leaked alongside them.
  if (releaseSurface && /(native_session_id|source_path|content_hash)/.test(content)) {
    findings.push(`${file}: contains a session_references column name`)
  }
}

visit(root)

if (findings.length > 0) {
  console.error(findings.join('\n'))
  process.exitCode = 1
} else {
  console.log('Privacy check passed.')
}
