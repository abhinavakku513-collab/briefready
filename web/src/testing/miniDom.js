// TEST ONLY. The smallest fake DOM that React can render into and click on, so component tests can run effects and
// event handlers without adding jsdom. It has no layout, no CSS and no HTML parsing. Call installMiniDom() BEFORE
// importing react-dom/client, because React looks for a DOM when it loads.

class MiniNode {
  constructor(nodeType, nodeName, ownerDocument) {
    Object.assign(this, { nodeType, nodeName, ownerDocument, childNodes: [], parentNode: null, listeners: [] });
  }
  get firstChild() { return this.childNodes[0] ?? null; }
  get lastChild() { return this.childNodes.at(-1) ?? null; }
  get nextSibling() { return this.parentNode?.childNodes[this.parentNode.childNodes.indexOf(this) + 1] ?? null; }
  insertBefore(child, before) {
    child.parentNode?.removeChild(child);
    const at = before ? this.childNodes.indexOf(before) : this.childNodes.length;
    this.childNodes.splice(at, 0, child);
    child.parentNode = this;
    return child;
  }
  appendChild(child) { return this.insertBefore(child, null); }
  removeChild(child) {
    this.childNodes.splice(this.childNodes.indexOf(child), 1);
    child.parentNode = null;
    return child;
  }
  get textContent() { return this.nodeType === 3 ? this.nodeValue : this.childNodes.map((c) => c.textContent).join(''); }
  set textContent(value) {
    this.childNodes = [];
    if (value !== '') this.appendChild(this.ownerDocument.createTextNode(value));
  }
  addEventListener(type, fn, opts) {
    this.listeners.push({ type, fn, capture: opts === true || Boolean(opts?.capture) });
  }
  removeEventListener(type, fn) { this.listeners = this.listeners.filter((l) => l.type !== type || l.fn !== fn); }
}

class MiniElement extends MiniNode {
  constructor(tag, ownerDocument) {
    super(1, tag.toUpperCase(), ownerDocument);
    Object.assign(this, { tagName: this.nodeName, namespaceURI: 'http://www.w3.org/1999/xhtml', attributes: {}, style: {} });
  }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name] ?? null; }
  hasAttribute(name) { return name in this.attributes; }
  removeAttribute(name) { delete this.attributes[name]; }
  get options() { return this.all('option'); }
  focus() { this.ownerDocument.activeElement = this; }
  blur() { if (this.ownerDocument.activeElement === this) this.ownerDocument.activeElement = this.ownerDocument.body; }
  /** No layout: records the last element scrolled to, so tests can check it. */
  scrollIntoView(options) { this.ownerDocument.scrolledTo = { element: this, options }; }
  /** Descendants with this tag name, in document order. */
  all(tag) {
    const kids = this.childNodes.filter((c) => c.nodeType === 1);
    return kids.flatMap((c) => [...(c.nodeName === tag.toUpperCase() ? [c] : []), ...c.all(tag)]);
  }
  /** The button whose text is exactly `label`, or undefined. */
  button(label) { return this.all('button').find((b) => b.textContent === label); }
}

function dispatch(target, type) {
  const path = [];
  for (let n = target; n; n = n.parentNode) path.push(n);
  const event = {
    type, target, bubbles: true, cancelable: true, defaultPrevented: false, timeStamp: Date.now(),
    preventDefault() { this.defaultPrevented = true; },
    stopPropagation() {},
  };
  window.event = event;
  const call = (node, capture) =>
    node.listeners.filter((l) => l.type === type && l.capture === capture).forEach((l) => l.fn.call(node, event));
  [...path].reverse().forEach((n) => call(n, true));
  path.forEach((n) => call(n, false));
  window.event = undefined;
}

/** Click like a person: nothing happens on a disabled button, and a submit button submits its form. */
export function click(el) {
  if (!el) throw new Error('click: element not found');
  if (el.hasAttribute('disabled')) return;
  dispatch(el, 'click');
  if (el.nodeName === 'BUTTON' && el.getAttribute('type') === 'submit') {
    let form = el;
    while (form && form.nodeName !== 'FORM') form = form.parentNode;
    if (form) dispatch(form, 'submit');
  }
}

/** Type into a textarea or input, or pick an option in a select, like a person: React's onChange runs. */
export function type(el, value) {
  if (!el) throw new Error('type: element not found');
  if (el.hasAttribute('disabled')) return;
  el.value = value;
  dispatch(el, el.nodeName === 'SELECT' ? 'change' : 'input');
}

function findById(node, id) {
  for (const c of node.childNodes) {
    if (c.nodeType !== 1) continue;
    if (c.attributes.id === id) return c;
    const hit = findById(c, id);
    if (hit) return hit;
  }
  return null;
}

/** Set the globals React needs. Returns the document. */
export function installMiniDom() {
  const document = new MiniNode(9, '#document', null);
  document.createElement = (tag) => new MiniElement(tag, document);
  document.createElementNS = (_ns, tag) => new MiniElement(tag, document);
  document.createTextNode = (text) => Object.assign(new MiniNode(3, '#text', document), { nodeValue: String(text) });
  document.documentElement = document.appendChild(document.createElement('html'));
  document.body = document.documentElement.appendChild(document.createElement('body'));
  document.activeElement = document.body;
  document.getElementById = (id) => findById(document, id);
  // React handles 'input' events as changes only when the document says it supports them ('oninput' in document).
  document.oninput = null;
  globalThis.document = document;
  globalThis.window = {
    document, HTMLIFrameElement: class {}, addEventListener() {}, removeEventListener() {},
    scrollTo(...args) { document.windowScrolledTo = args; },
  };
  document.defaultView = window;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  return document;
}
