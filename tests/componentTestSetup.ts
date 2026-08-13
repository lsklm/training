import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'http://localhost/',
})

Object.defineProperty(globalThis, 'window', {
  configurable: true,
  value: dom.window,
})
Object.defineProperty(globalThis, 'document', {
  configurable: true,
  value: dom.window.document,
})
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: dom.window.navigator,
})

globalThis.HTMLElement = dom.window.HTMLElement
globalThis.HTMLAnchorElement = dom.window.HTMLAnchorElement
globalThis.HTMLInputElement = dom.window.HTMLInputElement
globalThis.SVGElement = dom.window.SVGElement
globalThis.Node = dom.window.Node
globalThis.Event = dom.window.Event
globalThis.MouseEvent = dom.window.MouseEvent
globalThis.KeyboardEvent = dom.window.KeyboardEvent
globalThis.File = dom.window.File
globalThis.Blob = dom.window.Blob
globalThis.MutationObserver = dom.window.MutationObserver
globalThis.localStorage = dom.window.localStorage

window.matchMedia = () => ({
  addEventListener: () => undefined,
  addListener: () => undefined,
  dispatchEvent: () => false,
  matches: false,
  media: '',
  onchange: null,
  removeEventListener: () => undefined,
  removeListener: () => undefined,
})

window.HTMLElement.prototype.scrollIntoView = () => undefined
window.requestAnimationFrame = (callback) => window.setTimeout(callback, 0)
window.cancelAnimationFrame = (handle) => window.clearTimeout(handle)
