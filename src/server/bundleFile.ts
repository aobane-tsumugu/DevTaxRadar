import { createHash } from 'node:crypto'
import { closeSync, constants, fstatSync, lstatSync, openSync, readSync, writeSync } from 'node:fs'

export function openRegularBundleFile(path: string): number {
  const invalidFile = () =>
    new Error('バックアップにはリンクでない通常のファイルを指定してください。')
  const entry = lstatSync(path)
  if (!entry.isFile() || entry.nlink > 1) throw invalidFile()
  const descriptor = openSync(
    path,
    constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0),
  )
  try {
    const opened = fstatSync(descriptor)
    if (
      !opened.isFile() ||
      opened.nlink > 1 ||
      opened.dev !== entry.dev ||
      opened.ino !== entry.ino
    )
      throw invalidFile()
    return descriptor
  } catch (error) {
    closeSync(descriptor)
    throw error
  }
}

/** Hash a bundle file with bounded memory, including the final partial block. */
export function describeBundleFile(
  path: string,
  copy?: { destination: string; expectedBytes: number },
): { bytes: number; sha256: string } {
  const descriptor = openRegularBundleFile(path)
  let output: number | undefined
  try {
    const before = fstatSync(descriptor)
    if (copy && before.size !== copy.expectedBytes)
      throw new Error('バックアップのサイズまたはhashが一致しません。')
    if (copy) output = openSync(copy.destination, 'wx', 0o600)
    const digest = createHash('sha256')
    const buffer = Buffer.allocUnsafe(64 * 1024)
    let bytes = 0
    for (;;) {
      const count = readSync(descriptor, buffer, 0, buffer.length, null)
      if (count === 0) break
      if (bytes + count > before.size)
        throw new Error('検証中にバックアップ内容が変更されました。処理をやり直してください。')
      digest.update(buffer.subarray(0, count))
      if (output !== undefined && writeSync(output, buffer, 0, count) !== count)
        throw new Error('バックアップのコピーを完了できませんでした。')
      bytes += count
    }
    const after = fstatSync(descriptor)
    if (
      bytes !== before.size ||
      after.size !== before.size ||
      after.mtimeMs !== before.mtimeMs ||
      after.ctimeMs !== before.ctimeMs
    )
      throw new Error('検証中にバックアップ内容が変更されました。処理をやり直してください。')
    return { bytes, sha256: digest.digest('hex') }
  } finally {
    closeSync(descriptor)
    if (output !== undefined) closeSync(output)
  }
}
