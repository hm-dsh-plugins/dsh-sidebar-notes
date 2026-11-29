/**
 * Loads the built browser bundle outside a browser and runs its `apply()`
 * against a stub context.
 *
 * A throw inside `apply` (or inside any `ctx.effect` it installs) makes cordis
 * roll the whole plugin back: the tab type disappears and every open notes tab
 * degrades to "no viewer for this content". This script catches that class of
 * mistake without needing a browser or a running Host.
 */
const loaded = []
globalThis.window = { __ModuleLoader__: { load: (definition) => loaded.push(definition) } }

const react = {
  createElement: (type, props, ...children) => ({ type, props, children }),
  cloneElement: (element) => element,
  useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
  useEffect: () => {},
  useLayoutEffect: () => {},
  useRef: (initial) => ({ current: typeof initial === 'function' ? initial() : initial }),
  useCallback: (fn) => fn,
  useMemo: (fn) => fn(),
  useId: () => 'id',
  useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
  Fragment: Symbol('Fragment'),
}
const jsx = react.createElement
const jsxRuntime = { jsx, jsxs: jsx, jsxDEV: jsx, Fragment: react.Fragment }

// The panel portals to the body; the stub renders the node where it is asked
// for it, which is all this smoke checks.
const reactDom = { createPortal: (node) => node }

globalThis.document = {
  body: null,
  documentElement: { nodeType: 1 },
  head: { append() {} },
  getElementById: () => null,
  createElement: () => ({ id: '', textContent: '' }),
  querySelectorAll: () => [],
}
globalThis.MutationObserver = class {
  observe() {}
  disconnect() {}
}

await import('../lib/client.js')

const definition = loaded[0]
if (definition === undefined) throw new Error('the bundle registered no module definition')

const module = definition.factory((name) => {
  if (name === 'react') return react
  if (name === 'react/jsx-runtime' || name === 'react/jsx-dev-runtime') return jsxRuntime
  if (name === 'react-dom') return reactDom
  throw new Error(`unexpected platform module: ${name}`)
})

const disposers = []
const registered = []
const ctx = {
  effect: (fn) => { disposers.push(fn()) },
  locale: { bind: () => (key) => key, register: () => () => {} },
  sidebarRightTabs: {
    register: ({ id }) => { registered.push(`tab:${id}`); return () => {} },
  },
  // The header entry navigates through this face; only its shape matters here.
  sidebarRight: { openTab: () => {} },
  slots: {
    inject: (_name, callback) => { callback(); return () => {} },
    // A tab body registers under `key`; a list seat entry under `id`.
    register: ({ name, key, id }) => { registered.push(`slot:${name}:${key ?? id}`); return () => {} },
  },
}

module.apply(ctx)

for (const dispose of disposers) if (typeof dispose === 'function') dispose()

// The wiring the sidebar depends on: the page type, its body, its chip title,
// the prompt composer's stash button, the Session header entry, the Session
// row's dot, the count line in that row's hover card, and the Workspace badge
// sheet. A missing one is silent in the browser, which is why it is asserted here.
const expected = [
  'tab:dsh-sidebar-notes',
  'slot:sidebar.right.pane.tab:dsh-sidebar-notes',
  'slot:conversation.input.left:dsh-notes-stash',
  'slot:sidebar.right.pane.tab.title:dsh-sidebar-notes',
  'slot:conversation.session.header.utilities:dsh-notes-header',
  'slot:sidebar.session.row.leading:dsh-notes-dot',
  'slot:sidebar.session.row.hover:dsh-notes-hover',
]
if (registered.join() !== expected.join()) {
  throw new Error(`unexpected registrations: ${JSON.stringify(registered)}`)
}

console.log(`apply OK — ${definition.id}, ${registered.length} registrations, teardown OK`)
