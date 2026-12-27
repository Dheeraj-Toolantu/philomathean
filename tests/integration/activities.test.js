import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { activityFileError, addPlay, addScore, buildActivityPage, MESSAGE_SOURCE, newProgress, readMessage, readState, SANDBOX } from '../../src/activities/bridge.js'
import { isPdf, joinBytes, MAX_PAPER_BYTES, paperFileError, partIds, splitBytes } from '../../src/activities/fileParts.js'

// Runs the script the player adds to an activity and collects what it sends to the player.
const runBridge = (state) => {
  const page = buildActivityPage('<!doctype html><html><head></head><body></body></html>', state)
  const sent = []
  const window = { parent: { postMessage: (message) => sent.push(message) }, setTimeout: (action) => { action(); return 0 }, clearTimeout() {}, addEventListener() {} }
  window.window = window
  vm.runInNewContext(page.match(/<script>([\s\S]*?)<\/script>/)[1], window)
  return { window, sent }
}

test('files are split into parts and joined back unchanged', () => {
  const bytes = Uint8Array.from({ length: 1001 }, (_, index) => index % 251)
  const parts = splitBytes(bytes, 100)
  assert.equal(parts.length, 11)
  assert.deepEqual(joinBytes(parts), bytes)
  assert.deepEqual(partIds('abc', 2), ['abc-0', 'abc-1'])
  assert.ok(splitBytes(new Uint8Array(MAX_PAPER_BYTES)).length <= 40) // the limit in firestore.rules
})

test('only real PDFs are accepted as test papers', () => {
  const encode = (text) => new TextEncoder().encode(text)
  assert.equal(paperFileError(encode('%PDF-1.7 …')), '')
  assert.match(paperFileError(encode('PK word document')), /PDF/)
  assert.match(paperFileError(null), /Choose/)
  assert.equal(isPdf(encode('<!doctype html><p>Game</p>')), false)
})

test('the bridge runs before any script of the activity, whatever the page looks like', () => {
  for (const html of [
    '<!DOCTYPE html>\n<html lang="en">\n<head>\n<script>game()</script></head></html>',
    '<!-- made with Claude --><!doctype html><header>Hi</header><script>game()</script>',
    '<html><body><script>game()</script></body></html>',
    '<div>Hi</div><script>game()</script>',
  ]) {
    const page = buildActivityPage(html)
    assert.ok(page.indexOf(MESSAGE_SOURCE) < page.indexOf('game()'), html)
    assert.match(page, /^\s*(<!--.*?-->)?\s*<!doctype html>/i)
  }
  assert.ok(buildActivityPage('<!doctype html><header>Hi</header>').endsWith('</script><header>Hi</header>'))
})

test('saved progress cannot break out of the script', () => {
  const state = { local: { name: '</script><script>alert(1)</script>$&' }, artifact: {} }
  const page = buildActivityPage('<p>x</p>', state)
  assert.equal(page.match(/<\/script>/g).length, 1)
  assert.equal(runBridge(state).window.localStorage.getItem('name'), state.local.name)
})

test('activities get working localStorage and window.storage, and changes are sent to the player', async () => {
  const { window, sent } = runBridge({ local: { level: '3' }, artifact: { xp: '40' } })
  assert.equal(window.localStorage.getItem('level'), '3')
  assert.equal(window.localStorage.level, '3')
  assert.equal(window.localStorage.getItem('missing'), null)
  window.localStorage.setItem('level', 4)
  window.localStorage.stars = 9
  assert.equal(window.localStorage.length, 2)
  assert.deepEqual([...Object.keys(window.localStorage)], ['level', 'stars'])
  assert.equal(window.localStorage.key(1), 'stars')
  assert.equal((await window.storage.get('xp')).value, '40')
  assert.equal(await window.storage.get('missing'), null)
  await window.storage.set('badge', 'gold')
  assert.deepEqual([...(await window.storage.list('b')).keys], ['badge'])
  assert.deepEqual(readMessage(sent.at(-1)), { type: 'state', state: { local: { level: '4', stars: '9' }, artifact: { xp: '40', badge: 'gold' } } })
  window.localStorage.clear()
  assert.equal(window.localStorage.length, 0)
  const before = sent.length
  window.sessionStorage.setItem('tab', '1')
  assert.equal(window.sessionStorage.getItem('tab'), '1')
  assert.equal(sent.length, before)
})

test('activities can report scores', () => {
  const { window, sent } = runBridge()
  window.Philomathean.score(8, 10)
  window.Philomathean.score(65)
  window.Philomathean.complete()
  assert.deepEqual(sent.map(readMessage), [{ type: 'score', percent: 80 }, { type: 'score', percent: 65 }, { type: 'complete' }])
})

test('messages that are not from an activity, or make no sense, are ignored', () => {
  for (const data of [null, 'hi', { type: 'score', score: 1, outOf: 1 }, { source: MESSAGE_SOURCE, type: 'score', score: NaN, outOf: 10 }, { source: MESSAGE_SOURCE, type: 'score', score: 1, outOf: 0 }, { source: MESSAGE_SOURCE, type: 'other' }]) assert.equal(readMessage(data), null)
  assert.equal(readMessage({ source: MESSAGE_SOURCE, type: 'score', score: 50, outOf: 10 }).percent, 100)
  assert.deepEqual(readMessage({ source: MESSAGE_SOURCE, type: 'state', state: { local: { a: '1', b: 2 }, artifact: [] } }).state, { local: { a: '1' }, artifact: {} })
  assert.deepEqual(readState('not json'), { local: {}, artifact: {} })
})

test('progress keeps the best score', () => {
  let progress = addPlay(newProgress())
  progress = addScore(addScore(progress, 80), 60)
  assert.deepEqual(progress, { plays: 1, lastScore: 60, bestScore: 80, completed: true })
})

test('activities never share the website’s origin', () => assert.ok(!SANDBOX.includes('allow-same-origin')))

test('teachers get a clear message when a file cannot be played', () => {
  assert.equal(activityFileError('<!doctype html><html><body>Game</body></html>'), '')
  assert.equal(activityFileError('<title>Shape Lab</title><canvas id="c"></canvas>'), '')
  assert.match(activityFileError("import React, { useState } from 'react'\nexport default function Game() { return <div>Hi</div> }"), /React/)
  assert.match(activityFileError('https://claude.ai/public/artifacts/abc'), /link/)
  assert.match(activityFileError('hello'), /PDF/)
  assert.match(activityFileError(' '), /Choose/)
})
