import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const core = readFileSync(new URL('../../simulator-core.js', import.meta.url), 'utf8');
const note = 'Ao preço anunciado acrescem 350 € de despesas administrativas, mais IVA sobre essas despesas.';
const vehicleId = 'ID8Q1pSL';
const noFeeVehicle = 'ID8Q1pLS';
const disclosures = ['catalogueVehiclePriceNote', 'contactVehiclePriceNote'];
const paramsFor = (id = vehicleId, fromPortal = false) => ({
  tema: 'eletrigo', utm_source: fromPortal ? 'eletrigo-portal' : 'autovalorpt-app',
  viatura_ref: id, viatura: 'Veículo de teste', pvp: '24990', entrada: '0', prazo: '72',
  anuncio: fromPortal ? 'https://eletrigo.pt/?viatura=' + id : 'https://www.standvirtual.com/carros/anuncio/viatura-' + id + '.html',
  despesas: '1',
});
async function openSimulator(params, priceResponse) {
  const elements = new Map(), priceRequests = [];
  function element(id) {
    if (!elements.has(id)) elements.set(id, {
      value: '', hidden: disclosures.includes(id), dataset: {},
      addEventListener() {}, setAttribute() {}, replaceChildren() {}, appendChild() {}
    });
    return elements.get(id);
  }
  const location = new URL('https://xroger1969.github.io/CREDICARROS/');
  location.search = new URLSearchParams(params);
  const path = 'https://autovalorpt-assistente.vercel.app/api/stock?integration=catalogue-price-note&id=';
  const page = {
    window: { location, addEventListener() {} }, URLSearchParams, AbortController,
    document: { getElementById: element, createElement: () => ({}), createTextNode: text => text },
    fetch(url, options) {
      if (!url.startsWith(path)) return new Promise(() => {});
      priceRequests.push({ url, options });
      return priceResponse instanceof Error ? Promise.reject(priceResponse) :
        Promise.resolve({ ok: true, json: async () => priceResponse });
    },
    setTimeout() {}, clearTimeout() {},
  };
  vm.runInNewContext(core, page);
  await new Promise(resolve => setImmediate(resolve));
  return { page, element, priceRequests };
}

test('ligações da app e do portal usam despesas confirmadas por viatura sem alterar preço, prazo ou entrada', async () => {
  for (const portal of [false, true]) {
    const { page, element, priceRequests } = await openSimulator(paramsFor(vehicleId, portal),
      { id: vehicleId, priceNote: note });
    assert.equal(priceRequests.length, 1);
    assert.equal(new URL(priceRequests[0].url).searchParams.get('id'), vehicleId);
    assert.equal(priceRequests[0].options.credentials, 'omit');
    assert.equal(element('pvp').value, '24990');
    assert.equal(element('entrada').value, '0');
    assert.equal(element('prazo').value, '72');
    for (const id of disclosures) {
      assert.equal(element(id).hidden, false);
      assert.equal(element(id).textContent, note + ' Estas despesas não estão incluídas no montante simulado.');
    }
    assert.ok(page.catalogueVehicleLines(page.getInterestVehicle()).some(line => line.includes(note)));
  }
});

test('sem nota confirmada não inventa despesas; consulta indisponível ou sem correspondência pede confirmação', async () => {
  const none = await openSimulator(paramsFor(noFeeVehicle), { id: noFeeVehicle, priceNote: null });
  for (const id of disclosures) assert.equal(none.element(id).hidden, true);
  for (const outcome of [new Error('Indisponível'), { id: noFeeVehicle, priceNote: null }, { id: vehicleId, priceNote: '<b>350 €</b>' },
    { id: vehicleId }]) {
    const unresolved = await openSimulator(paramsFor(), outcome);
    for (const id of disclosures) assert.equal(unresolved.element(id).textContent, 'Confirme se há despesas administrativas.');
  }
});

test('uma simulação independente ou sem anúncio válido não consulta nem apresenta despesas', async () => {
  for (const params of [{ despesas: '350' }, { ...paramsFor(), anuncio: 'https://example.com' }]) {
    const { element, priceRequests } = await openSimulator(params, { id: vehicleId, priceNote: note });
    assert.equal(priceRequests.length, 0);
    for (const id of disclosures) assert.equal(element(id).hidden, true);
  }
});
