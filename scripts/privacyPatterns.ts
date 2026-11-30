export const privateArtifact =
  /(?:^|\/)(?:\.env(?:[./]|$)|\.npmrc$|\.netrc$|identifier-salt$|_worker\.js(?:\/|$))|\.(?:db(?:-wal|-shm|-journal)?|sqlite3?|log|pem|key|pfx|p12|zip|tgz|gz|7z)$/i

export function containsCredential(content: string): boolean {
  return (
    /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/.test(content) ||
    /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{35,}|sk-(?:proj-|ant-)?[A-Za-z0-9_-]{25,}|xox[baprs]-[A-Za-z0-9-]{20,}|(?:AKIA|ASIA)[A-Z0-9]{16})\b/.test(
      content,
    ) ||
    /\b(?:CLOUDFLARE_API_TOKEN|NPM_TOKEN|GITHUB_TOKEN|OPENAI_API_KEY|ANTHROPIC_API_KEY)["']?\s*[:=]\s*["']?[A-Za-z0-9_-]{24,}/i.test(
      content,
    )
  )
}
