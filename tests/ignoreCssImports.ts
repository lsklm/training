import { registerHooks } from 'node:module'

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.endsWith('.css')) {
      return {
        shortCircuit: true,
        url: 'data:text/javascript,export default {}',
      }
    }

    return nextResolve(specifier, context)
  },
})
