export const apiBaseUrlStorageKey = 'training-log:api-base-url'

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
) =>
  fetch(buildApiUrl(path, apiBaseUrl), {
    credentials: 'include',
    ...init,
  })
