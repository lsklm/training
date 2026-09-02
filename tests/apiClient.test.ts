import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildApiUrl,
  fetchApi,
  normalizeApiBaseUrl,
  setCsrfToken,
} from '../src/apiClient.js'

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

test('API client sends CSRF tokens only on state-changing requests', async () => {
  const requests: RequestInit[] = []
  globalThis.fetch = async (_input, init) => {
    requests.push(init ?? {})
    return new Response(null, { status: 204 })
  }
  setCsrfToken('', 'csrf-token')

  await fetchApi('/api/entries', '')
  await fetchApi('/api/entries', '', { method: 'PUT' })

  assert.equal(
    new Headers(requests[0].headers).get('X-Training-Log-CSRF-Token'),
    null,
  )
  assert.equal(
    new Headers(requests[1].headers).get('X-Training-Log-CSRF-Token'),
    'csrf-token',
  )

  setCsrfToken('', '')
})
