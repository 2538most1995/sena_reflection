// Keep each request within the existing single-image budget, without re-encoding originals.
export function imageBatches(files: File[]): File[][] {
  const batches: File[][] = []
  let bytes = 0
  for (const file of files) {
    if (!batches.length || bytes + file.size > 5 * 1024 * 1024 || batches[batches.length - 1].length === 4) {
      batches.push([])
      bytes = 0
    }
    batches[batches.length - 1].push(file)
    bytes += file.size
  }
  return batches
}
