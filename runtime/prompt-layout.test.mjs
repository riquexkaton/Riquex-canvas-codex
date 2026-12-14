import {test} from 'node:test'
import assert from 'node:assert/strict'
import {hasFloatingComposer} from './prompt-layout.mjs'

test('split and expanded views can both report fullscreen', () => {
  const context = {displayMode:'fullscreen'}
  for (const [outer, side, expanded] of [[1366,800,1110],[2560,1470,2300],[3440,2300,3150]]) {
    for (const width of [side, expanded, side]) {
      assert.equal(hasFloatingComposer(context,width,outer),width===expanded)
    }
  }
})
test('unrecognized hosts and missing dimensions leave the chat available', () => {
  for(const displayMode of ['inline','pip',undefined]) {
    assert.equal(hasFloatingComposer({displayMode},1200,1200),false)
  }
  assert.equal(hasFloatingComposer({displayMode:'fullscreen'},1200,0),false)
})
