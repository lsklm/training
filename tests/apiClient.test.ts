import test from 'node:test'
import assert from 'node:assert/strict'
import { buildApiUrl, normalizeApiBaseUrl } from '../src/apiClient.js'

test('normalizes configured API base URLs', () => {
  assert.equal(normalizeApiBaseUrl(''), '')
  assert.equal(
    normalizeApiBaseUrl('https://training.kuvaja.ee/api/'),
    'https://training.kuvaja.ee',
  )
  assert.equal(
    buildApiUrl('/api/entries', 'https://training.kuvaja.ee'),
    'https://training.kuvaja.ee/api/entries',
  )
})

test('rejects non-http API base URLs', () => {
  assert.throws(
    () => normalizeApiBaseUrl('ftp://training.kuvaja.ee'),
    /http:\/\/ or https:\/\//,
  )
})
