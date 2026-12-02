import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import test from 'node:test';
import vm from 'node:vm';

const load = name => readFileSync(new URL('../../' + name, import.meta.url), 'utf8');

class Element {
  value = '';
  checked = false;
  disabled = false;
  hidden = false;
  open = false;
  dataset = {};
  children = [];
  listeners = new Map();
  classList = { add() {}, remove() {} };
  addEventListener(type, handler, options) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), { handler, once: options?.once }]);
  }
  emit(type) {
    const listeners = this.listeners.get(type) ?? [];
    this.listeners.set(type, listeners.filter(listener => !listener.once));
    return Promise.all(listeners.map(({ handler }) => handler({ currentTarget: this })));
  }
  click() { if (!this.disabled) return this.emit('click'); }
  append(...children) { this.children.push(...children); }
  appendChild(child) { this.append(child); }
  replaceChildren(...children) { this.children = children; }
  setAttribute(name, value) { this[name] = value; }
  removeAttribute(name) { delete this[name]; }
  querySelector() { return new Element(); }
  closest(selector) { return selector === '[hidden]' ? null : new Element(); }
  after() {}
  focus() {}
  showModal() { this.open = true; }
  close() { this.open = false; return this.emit('close'); }
}

function openSimulator() {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  };
  element('contactSheet').open = true;
  element('clienteNome').value = 'Pessoa de teste';
  element('clienteTelefone').value = '000000000';
  element('consentimentoWhatsApp').checked = true;
  element('tipoViatura').value = 'used';
  const location = new URL('https://xroger1969.github.io/CREDICARROS/?tema=eletrigo&utm_source=autovalorpt-app&viatura_ref=ID8Q1pSL&viatura=Peugeot%20e-2008&pvp=24990&entrada=0&prazo=72&ano=2024#contactOpen');
  const sent = { uploads: 0, contacts: [], fetches: [] };
  const page = vm.createContext({
    window: { location, addEventListener() {}, open(url) { sent.contacts.push(url); } },
    URLSearchParams, AbortController, File, TextEncoder,
    document: { getElementById: element, createElement: () => new Element(), createTextNode: text => text, body: new Element() },
    MutationObserver: class { observe() {} },
    navigator: { share() {}, canShare() { return true; } },
    alert(message) { assert.fail(message); },
    fetch(url, options) {
      sent.fetches.push({ url, options });
      return options?.method === 'POST' ? Promise.resolve({ ok: true }) : new Promise(() => {});
    },
    setTimeout() {}, clearTimeout() {},
    CredicarrosPrivado: { enviar() { sent.uploads++; assert.fail('Unexpected upload'); } }
  });
  vm.runInContext(load('simulator-core.js'), page);
  vm.runInContext(`
    calcSimulacao = () => ({
      valida: true, meses: 72, prazoMaximo: 120, montante: 24990, montanteReferencia: 25000,
      arredondado: true, prestacao: 468.20, mtic: 34150.40, ano: 2024,
      quote: {
        vehicleType: 'used', tan: .10, taeg: .1164, retrievedAt: new Date().toISOString(),
        display: { payment: '468,20 €', tan: '10,00%', taeg: '11,64%', mtic: '34 150,40 €' },
        source: {}
      }
    });
    isQuoteCurrent = () => true;
    syncLeadButton();
  `, page);
  vm.runInContext(load('simulator-documents.js'), page);
  const descendant = (root, attr, value) => root.children.flatMap(child =>
    child instanceof Element ? [child, ...descendant(child, attr, value)] : []
  ).filter(child => child[attr] === value);
  const select = async (label, file) => {
    const [input] = descendant(element('documentsList'), 'aria-label', 'Anexar: ' + label);
    input.files = [file];
    await input.emit('change');
    await setImmediate();
  };
  return { element, sent, select, descendant };
}

test('pedir financiamento exige identificação legível e autorização e volta a bloquear se retirada', async () => {
  const { element, sent, select, descendant } = openSimulator();
  const button = element('documentsWhatsApp');
  await element('contactDocuments').click();
  assert.equal(element('documentsSheet').open, true);
  assert.match(element('documentsQuoteInfo').textContent, /Peugeot e-2008/);
  assert.match(element('documentsIdentityStatus').textContent, /Anexe um documento de identificação/);
  const storage = element('documentsStorageConsent');
  storage.checked = true;
  await storage.emit('change');
  await select('Comprovativo de IBAN', new File(['conteúdo de teste'], 'iban-teste.pdf'));
  assert.equal(button.disabled, true);
  assert.equal(element('documentsShare').disabled, true);
  await button.emit('click'); // Even a direct handler invocation cannot advance the request without ID.
  assert.equal(sent.uploads, 0);
  assert.match(element('documentsFeedback').textContent, /Anexe um documento de identificação/);
  await select('Documento de identificação', new File(['conteúdo sintético'], 'id-teste.pdf'));
  assert.equal(button.disabled, true);
  assert.match(element('documentsIdentityStatus').textContent, /Confirme a autorização/);
  const consent = element('documentsIdConsent');
  consent.checked = true;
  await consent.emit('change');
  assert.equal(button.disabled, false);
  assert.equal(element('documentsIdentityStatus').hidden, true);
  const [remove] = descendant(element('documentsList'), 'aria-label', 'Retirar id-teste.pdf');
  await remove.click();
  assert.equal(button.disabled, true);
  assert.equal(consent.checked, false);
  assert.equal(sent.uploads, 0);
});

test('pedir contacto continua a abrir a mensagem sem documentos', async () => {
  const { element, sent } = openSimulator();
  await element('leadBtn').click();
  assert.equal(element('documentsSheet').open, false);
  assert.equal(sent.uploads, 0);
  assert.equal(sent.contacts.length, 1);
  assert.match(new URL(sent.contacts[0]).searchParams.get('text'), /Pedido: contacto \(sem documentos\)/);
});
