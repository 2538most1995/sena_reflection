import assert from 'node:assert/strict'
import test from 'node:test'
import { imageBatches } from '../../resources/js/components/teaching-workspace/image-batches.ts'

test('draft uploads preserve order, original files and the request size limit', () => {
  const mb = 1024 * 1024
  const files = [1, 3, 0.5, 0.5, 5, 0.1].map(size => ({ size: size * mb }))
  const batches = imageBatches(files)
  assert.deepEqual(batches.map(group => group.length), [4, 1, 1])
  batches.flat().forEach((file, index) => assert.equal(file, files[index]))
  assert.deepEqual(imageBatches([]), [])
  assert.deepEqual(imageBatches(Array(5).fill(files[5])).map(group => group.length), [4, 1])
})
