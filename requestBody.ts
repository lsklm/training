import type { IncomingMessage } from 'node:http'

export class PayloadTooLargeError extends Error {
  constructor() {
    super('Payload too large.')
    this.name = 'PayloadTooLargeError'
  }
}

const resumeRequest = (request: IncomingMessage) => {
  const resumableRequest = request as IncomingMessage & {
    resume?: () => IncomingMessage
  }
  resumableRequest.resume?.()
}

export const readLimitedRequestBody = (
  request: IncomingMessage,
  maxBytes: number,
) =>
  new Promise<string>((resolveBody, reject) => {
    const contentLengthHeader = request.headers['content-length']
    const contentLengthValue = Array.isArray(contentLengthHeader)
      ? contentLengthHeader[0]
      : contentLengthHeader
    const contentLength = Number(contentLengthValue)

    if (
      contentLengthValue !== undefined &&
      Number.isFinite(contentLength) &&
      contentLength > maxBytes
    ) {
      resumeRequest(request)
      reject(new PayloadTooLargeError())
      return
    }

    const chunks: Buffer[] = []
    let byteLength = 0
    let settled = false

    request.on('data', (chunk: Buffer | string) => {
      if (settled) {
        return
      }

      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      byteLength += buffer.byteLength

      if (byteLength > maxBytes) {
        settled = true
        chunks.length = 0
        reject(new PayloadTooLargeError())
        resumeRequest(request)
        return
      }

      chunks.push(buffer)
    })

    request.on('end', () => {
      if (!settled) {
        settled = true
        resolveBody(Buffer.concat(chunks).toString())
      }
    })
    request.on('error', (error) => {
      if (!settled) {
        settled = true
        reject(error)
      }
    })
  })
