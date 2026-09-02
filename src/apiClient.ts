export const apiBaseUrlStorageKey = 'training-log:api-base-url'
const csrfTokens = new Map<string, string>()

const getApiKey = (apiBaseUrl: string) => apiBaseUrl || 'same-origin'

export const setCsrfToken = (apiBaseUrl: string, csrfToken: string) => {
  const apiKey = getApiKey(apiBaseUrl)

  if (csrfToken) {
    csrfTokens.set(apiKey, csrfToken)
  } else {
    csrfTokens.delete(apiKey)
  }
}

export const normalizeApiBaseUrl = (value: string) => {
  const trimmedValue = value.trim()

  if (!trimmedValue) {
    return ''
  }

  const url = new URL(trimmedValue)

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('API address must start with http:// or https://.')
  }

  url.hash = ''
  url.search = ''
  url.pathname = url.pathname.replace(/\/+$/, '').replace(/\/api$/, '')

  return url.toString().replace(/\/$/, '')
}

export const getStoredApiBaseUrl = () => {
  try {
    return normalizeApiBaseUrl(
      window.localStorage.getItem(apiBaseUrlStorageKey) ?? '',
    )
  } catch {
    return ''
  }
}

export const buildApiUrl = (path: string, apiBaseUrl: string) =>
  apiBaseUrl ? `${apiBaseUrl}${path}` : path

export const fetchApi = (
  path: string,
  apiBaseUrl: string,
  init?: RequestInit,
) => {
  const headers = new Headers(init?.headers)
  const method = init?.method?.toUpperCase() ?? 'GET'
  const csrfToken = csrfTokens.get(getApiKey(apiBaseUrl))

  if (
    csrfToken &&
    (method === 'POST' || method === 'PUT' || method === 'DELETE')
  ) {
    headers.set('X-Training-Log-CSRF-Token', csrfToken)
  }

  return fetch(buildApiUrl(path, apiBaseUrl), {
    credentials: 'include',
    ...init,
    headers,
  })
}
