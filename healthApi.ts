import type { IncomingMessage, ServerResponse } from 'node:http'

export const createHealthApi =
  () => async (request: IncomingMessage, response: ServerResponse) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.statusCode = 405
      response.setHeader('Content-Type', 'application/json')
      response.end(JSON.stringify({ error: 'Method not allowed.' }))
      return
    }

    response.statusCode = 200
    response.setHeader('Content-Type', 'application/json')

    if (request.method === 'HEAD') {
      response.end()
      return
    }

    response.end(JSON.stringify({ status: 'ok' }))
  }
