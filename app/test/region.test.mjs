import test from 'node:test'
import assert from 'node:assert/strict'
import { cropBounds, overlaps, usableBox } from '../src/region/bounds.ts'

test('clip a region to its rotated page without extending the crop to the full page', () => {
  assert.deepEqual(cropBounds({type:'rect',rect:[-.1,.5,.6,.8]}), [0,.5,.5,.5])
  assert.equal(cropBounds({type:'ellipse',rect:[.5,.4,0,.2]}), null)
  assert.equal(cropBounds({type:'ink',points:[]}), null)
  const line = cropBounds({type:'arrow',from:[0,0],to:[.5,0]})
  assert.ok(line[3] > 0 && line[0] === 0)
  assert.ok(overlaps(line,[.3,0,.1,.01]))
  assert.ok(!overlaps(line,[.3,.5,.1,.01]))
})

test('temporary boxes reject clicks and narrow slivers at the current display scale', () => {
  assert.equal(usableBox(null, 900, 900), false)
  assert.equal(usableBox([0,0,.5,.01], 400, 600), false)
  assert.equal(usableBox([0,0,.5,.01], 800, 1200), true)
})
