'use strict';

const byId = id => document.getElementById(id);
const currency = new Intl.NumberFormat('ru-RU', {style: 'currency', currency: 'RUB', maximumFractionDigits: 2});
const fields = [...document.querySelectorAll('.fields input')];
const questions = [...document.querySelectorAll('.questions input')];
const status = byId('data-status');

function amount(id, max = 1e12, integer = false) {
  const input = byId(id);
  const value = input.value.trim().replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  const number = Number(value);
  const valid = /^\d+(?:\.\d+)?$/.test(value) && number <= max && (!integer || Number.isInteger(number));
  if (value !== '' && !valid) input.setAttribute('aria-invalid', 'true');
  else input.removeAttribute('aria-invalid');
  return valid ? number : null;
}

function show(id, value, missing) {
  const output = byId(id);
  output.textContent = value === null ? missing : currency.format(value);
  output.toggleAttribute('data-amount', value !== null);
  output.toggleAttribute('data-negative', value !== null && value < 0);
}

function recalculate() {
  const fee = amount('fee');
  const hours = amount('hours');
  const rate = amount('rate');
  const fixed = amount('fixed');
  const policies = amount('policies', 1e9, true);
  const premium = amount('premium');
  const commission = amount('commission', 100);
  const brokerCost = amount('broker-cost');
  const accountingReady = [fee, hours, rate, fixed].every(value => value !== null);
  const brokerReady = [policies, premium, commission, brokerCost].every(value => value !== null);
  const cost = accountingReady ? hours * rate + fixed : null;
  show('accounting', accountingReady ? fee - cost : null, 'Нужны гонорар и затраты');
  show('broker', brokerReady ? policies * premium * commission / 100 - brokerCost : null, 'Нужны объём, комиссия и затраты');
  byId('flow').hidden = !accountingReady;
  if (accountingReady) {
    const scale = Math.max(fee, cost, 1);
    byId('income-value').textContent = currency.format(fee);
    byId('cost-value').textContent = currency.format(cost);
    byId('income-bar').value = fee / scale;
    byId('cost-bar').value = cost / scale;
  }
  byId('reset').disabled = !fields.some(input => input.value);
}

async function readSnapshot() {
  const encoded = new URLSearchParams(location.hash.slice(1)).get('z');
  if (!encoded) return;
  try {
    if (encoded.length > 4000 || !/^[\w-]+$/.test(encoded)) throw new Error('bad fragment');
    const bytes = Uint8Array.from(atob(encoded.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const reader = stream.getReader();
    const decoder = new TextDecoder('utf-8', {fatal: true});
    let json = '';
    while (true) {
      const {value, done} = await reader.read();
      if (done) break;
      json += decoder.decode(value, {stream: true});
      if (json.length > 6000) {
        await reader.cancel();
        throw new Error('oversized fragment');
      }
    }
    const snapshot = JSON.parse(json + decoder.decode());
    const textFields = ['source', 'summary', 'pilot', 'scope-detail', 'rollout', 'data-status'];
    if (snapshot.version !== 1 || !textFields.every(key => typeof snapshot[key] === 'string' && snapshot[key].length <= 500)) {
      throw new Error('bad snapshot');
    }
    textFields.forEach(key => { byId(key).textContent = snapshot[key]; });
  } catch {
    status.textContent = 'Снимок не прочитался. Проверьте, что ссылка скопирована целиком.';
  }
}

function sectionLinks() {
  for (const link of document.querySelectorAll('a[href^="#"]')) {
    link.addEventListener('click', event => {
      if (!location.hash.startsWith('#z=') || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const target = byId(link.getAttribute('href').slice(1));
      if (!target) return;
      event.preventDefault();
      target.scrollIntoView();
    });
  }
}

fields.forEach(input => input.addEventListener('input', recalculate));
byId('reset').addEventListener('click', () => {
  fields.forEach(input => { input.value = ''; });
  recalculate();
  byId('fee').focus();
});
questions.forEach(input => input.addEventListener('change', () => {
  byId('progress').textContent = `${questions.filter(question => question.checked).length} из ${questions.length} уточнено`;
}));
sectionLinks();
window.addEventListener('hashchange', readSnapshot);
readSnapshot();
