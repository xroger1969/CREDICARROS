import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const core = readFileSync(new URL('../../simulator-core.js', import.meta.url), 'utf8');
const peugeot = 'Peugeot e-2008 54 kWh Allure Plus';
const listing = 'https://eletrigo.pt/?viatura=ID8Q1pSL';

function openSimulator(params) {
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) elements.set(id, {
      value: '', dataset: {}, addEventListener() {}, setAttribute() {}, replaceChildren() {}, appendChild() {}
    });
    return elements.get(id);
  }
  const location = new URL('https://xroger1969.github.io/CREDICARROS/');
  location.search = new URLSearchParams(params);
  const page = {
    window: { location, addEventListener() {} }, URLSearchParams, AbortController,
    document: { getElementById: element, createElement: () => ({}), createTextNode: text => text },
    fetch: () => new Promise(() => {}), setTimeout() {}, clearTimeout() {}
  };
  vm.runInNewContext(core, page);
  return { page, element };
}

test('a ficha EletriGO identifica o Peugeot no formulário, no pedido e no resumo do financiamento', () => {
  const { page, element } = openSimulator({
    tema: 'eletrigo', utm_source: 'eletrigo-portal', viatura_ref: 'ID8Q1pSL', viatura: peugeot,
    marca: 'Peugeot', anuncio: listing, pvp: '24990', entrada: '0', prazo: '84', ano: '2024'
  });
  assert.equal(element('catalogueVehicleName').textContent, peugeot);
  assert.equal(element('contactVehicleSummary').hidden, false);
  assert.ok(element('contactVehicleSummary').textContent.includes(peugeot));
  assert.equal(element('interestVehicleField').hidden, true);
  assert.equal(element('interestVehicle').disabled, true);
  const lead = page.getLeadPayload();
  assert.equal(lead.viatura_selecionada.name, peugeot);
  assert.equal(lead.viatura_referencia, 'ID8Q1pSL');
  assert.equal(lead.viatura_anuncio, listing);
  assert.equal(lead.pvp, 24990);
  assert.equal(lead.prazo_meses, 84);
  assert.ok(page.catalogueVehicleLines(lead.viatura_selecionada).includes('Viatura selecionada: ' + peugeot));
});

test('uma ligação EletriGO só com o nome mantém a seleção e um acesso direto permite indicá-la', () => {
  const older = openSimulator({ tema: 'eletrigo', viatura: peugeot });
  assert.equal(older.page.getInterestVehicle().name, peugeot);
  assert.equal(older.page.getInterestVehicle().url, '');
  const direct = openSimulator({});
  assert.equal(direct.page.getInterestVehicle(), null);
  assert.equal(direct.element('interestVehicleField').hidden, false);
  direct.element('interestVehicle').value = 'Renault Zoe';
  assert.equal(direct.page.getLeadPayload().viatura_selecionada.name, 'Renault Zoe');
});

test('só se mostra a ligação à ficha correspondente e a app mantém as referências anteriores', () => {
  const { page } = openSimulator({});
  const parse = params => page.catalogueVehicleFromParams(new URLSearchParams(params));
  const portal = { utm_source: 'eletrigo-portal', viatura_ref: 'ID8Q1pSL', viatura: peugeot };
  assert.equal(parse({ ...portal, anuncio: 'https://eletrigo.pt/?viatura=ID8Q1pLS' }).url, '');
  assert.equal(parse({ ...portal, anuncio: 'https://example.org/?viatura=ID8Q1pSL' }).url, '');
  assert.equal(parse({ ...portal, viatura: '' }), null);
  const app = { ...portal, utm_source: 'autovalorpt-app' };
  const original = 'https://www.standvirtual.com/carros/anuncio/peugeot-e-2008-ID8Q1pSL.html';
  assert.equal(parse({ ...app, anuncio: original }).url, original);
  assert.equal(parse({ ...app, viatura_ref: '' }), null);
});
