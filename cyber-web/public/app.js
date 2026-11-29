/* global document, window */
'use strict';

const $ = selector => document.querySelector(selector);
const labels = { pending: 'Pendente', reviewing: 'Em análise', substantiated: 'Fundamentado', not_substantiated: 'Não confirmado', referred: 'Encaminhado' };
const categories = { child_safety_review: 'Proteção de menores', phishing: 'Phishing', malware_report: 'Possível malware', fraud: 'Fraude/golpe', harassment: 'Assédio online', other: 'Outro' };

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function safeEvidenceUrl(value = '') {
  try {
    const parsed = new URL(String(value));
    if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password) return '';
    return parsed.href;
  } catch {
    return '';
  }
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(options.headers || {}) }
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || 'Não foi possível concluir a operação.');
  return payload;
}

function renderCase(item) {
  const evidence = Array.isArray(item.evidence) ? item.evidence : [];
  const sources = evidence.length
    ? '<div class="sources">' + evidence.map(source => {
        const safeUrl = safeEvidenceUrl(source.url);
        return '<span>' + escapeHtml(source.label || 'Fonte') +
          (safeUrl ? ' · <a href="' + escapeHtml(safeUrl) + '" target="_blank" rel="noopener noreferrer">abrir fonte</a>' : '') +
          '</span>';
      }).join('') + '</div>'
    : '<p class="muted">Nenhuma evidência registrada.</p>';
  const actions = [
    '<button data-action="reviewing" data-id="' + escapeHtml(item.id) + '">Iniciar análise</button>',
    '<button data-action="add-evidence" data-id="' + escapeHtml(item.id) + '">Adicionar fonte</button>',
    '<button data-action="export-report" data-id="' + escapeHtml(item.id) + '" class="quiet">Exportar dossiê</button>',
    ...(item.state !== 'not_substantiated'
      ? ['<button data-action="referred" data-id="' + escapeHtml(item.id) + '">Encaminhado</button>']
      : []),
    '<button data-action="not_substantiated" data-id="' + escapeHtml(item.id) + '" class="quiet">Não confirmado</button>'
  ];
  const auditStatus = item.auditIntegrity === 'verified'
    ? 'Trilha íntegra'
    : item.auditIntegrity === 'invalid'
      ? 'ATENÇÃO: trilha alterada'
      : 'Histórico anterior sem trilha verificável';
  const evidenceStatus = item.evidenceIntegrity === 'verified'
    ? 'Registros de fontes íntegros'
    : item.evidenceIntegrity === 'invalid'
      ? 'ATENÇÃO: metadados de fonte alterados'
      : 'Fontes antigas sem impressão digital';
  const auditLabels = {
    case_created: 'Caso registrado',
    case_updated: 'Caso atualizado',
    legacy_import: 'Importação de registro antigo'
  };
  const auditTrail = Array.isArray(item.auditTrail) ? item.auditTrail : [];
  const auditHtml = '<div class="integrity"><small>' + escapeHtml(auditStatus) + ' · ' +
    escapeHtml(evidenceStatus) + '</small></div>' +
    (auditTrail.length
      ? '<details class="audit-details"><summary>Histórico de alterações (' + auditTrail.length + ')</summary><ol>' +
        auditTrail.map(entry => '<li><strong>' + escapeHtml(auditLabels[entry.action] || entry.action) +
          '</strong><small>' + escapeHtml(new Date(entry.recordedAt).toLocaleString('pt-BR')) +
          ' · SHA-256 ' + escapeHtml(String(entry.hash || '').slice(0, 12)) + '…</small></li>').join('') +
        '</ol></details>'
      : '');
  if (evidence.some(source => source.url) && ['reviewing', 'substantiated'].includes(item.state)) {
    actions.push('<button data-action="substantiated" data-id="' + escapeHtml(item.id) + '" class="quiet">Marcar fundamentado</button>');
  }
  return '<article class="case"><div class="case-top"><strong>' + escapeHtml(item.domain) +
    '</strong><span class="state ' + escapeHtml(item.state) + '">' + escapeHtml(labels[item.state] || item.state) +
    '</span></div><p>' + escapeHtml(categories[item.category] || 'Outro') + ' · ' + escapeHtml(item.reason) +
    '</p><small>' + escapeHtml(new Date(item.createdAt).toLocaleString('pt-BR')) +
    '</small>' + sources + auditHtml + '<div class="actions">' + actions.join('') + '</div></article>';
}

async function loadCases() {
  const container = $('#cases');
  container.textContent = 'Carregando casos...';
  try {
    const result = await api('/api/cases');
    const items = Array.isArray(result.cases) ? result.cases : [];
    $('#count').textContent = items.length;
    $('#review').textContent = items.filter(item => item.state === 'reviewing').length;
    $('#confirmed').textContent = items.filter(item => item.state === 'substantiated').length;
    container.innerHTML = items.map(renderCase).join('') || '<p class="muted">Nenhum caso cadastrado.</p>';
  } catch (error) {
    container.textContent = error.message;
  }
}

async function updateCase(button) {
  const id = button.dataset.id;
  const action = button.dataset.action;
  try {
    let body = { state: action };
    if (action === 'export-report') {
      const current = await api('/api/cases');
      const item = current.cases.find(entry => entry.id === id);
      if (!item) throw new Error('Caso não encontrado.');
      const report = {
        format: 'gemini-cyber-case-report-v1',
        generatedAt: new Date().toISOString(),
        disclaimer: 'Relatório montado a partir dos dados inseridos pelo operador. Hashes verificam integridade dos metadados registrados, não autenticidade nem veracidade do conteúdo das fontes.',
        case: item
      };
      const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = 'gemini-cyber-' + String(item.domain || 'caso').replace(/[^a-z0-9.-]/gi, '-') + '-' + id + '.json';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(downloadUrl), 1000);
      return;
    }
    if (action === 'add-evidence') {
      const label = window.prompt('Descreva o que a fonte demonstra:');
      if (label === null) return;
      const url = window.prompt('Cole o endereço HTTPS da fonte pública:');
      if (url === null) return;
      const current = await api('/api/cases');
      const item = current.cases.find(entry => entry.id === id);
      if (!item) throw new Error('Caso não encontrado.');
      body = { state: item.state, evidence: [...(item.evidence || []), { label, url }] };
    }
    button.disabled = true;
    await api('/api/cases/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify(body) });
    await loadCases();
  } catch (error) {
    window.alert(error.message);
  } finally {
    button.disabled = false;
  }
}

$('#cases').addEventListener('click', event => {
  const button = event.target.closest('button[data-action]');
  if (button) updateCase(button);
});

$('#caseForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('button[type="submit"]');
  const values = new FormData(form);
  const url = String(values.get('evidenceUrl') || '').trim();
  const label = String(values.get('evidenceLabel') || '').trim();
  const evidence = url || label ? [{ label, url }] : [];
  submit.disabled = true;
  $('#formMsg').textContent = 'Registrando caso...';
  try {
    await api('/api/cases', {
      method: 'POST',
      body: JSON.stringify({
        domain: values.get('domain'),
        category: values.get('category'),
        reason: values.get('reason'),
        evidence
      })
    });
    form.reset();
    $('#formMsg').textContent = 'Caso registrado. Ainda não há conclusão sobre o site.';
    await loadCases();
  } catch (error) {
    $('#formMsg').textContent = error.message;
  } finally {
    submit.disabled = false;
  }
});


function viewFromHash() {
  if (window.location.hash === '#cyber') return 'cyber';
  if (window.location.hash === '#usb') return 'usb';
  return 'home';
}

async function loadUsb() {
  const status = $('#usbStatus');
  if (!status) return;
  status.textContent = 'Carregando diagnóstico...';
  try {
    const data = await api('/api/usb/status');
    status.textContent = JSON.stringify(data.environment, null, 2);
    $('#usbModules').innerHTML = data.modules.map(item => '<div class="usb-item"><strong>' + escapeHtml(item.id) + '</strong><span>' + (item.available ? 'Disponível' : 'Não instalado') + '</span><small>' + escapeHtml(item.path) + '</small></div>').join('');
    $('#usbPermissions').innerHTML = data.permissionScopes.map(scope => '<div class="usb-item"><div><strong>' + escapeHtml(scope) + '</strong><small>' + (data.permissions[scope] ? 'Autorizado' : 'Bloqueado') + '</small></div><button type="button" data-permission="' + escapeHtml(scope) + '" data-allowed="' + (!data.permissions[scope]) + '">' + (data.permissions[scope] ? 'Revogar' : 'Autorizar') + '</button></div>').join('');
  } catch (error) { status.textContent = error.message; }
}

async function changeUsbPermission(button) {
  button.disabled = true;
  try {
    await api('/api/usb/permissions', { method: 'POST', body: JSON.stringify({ scope: button.dataset.permission, allowed: button.dataset.allowed === 'true' }) });
    await loadUsb();
  } catch (error) { window.alert(error.message); }
  finally { button.disabled = false; }
}

$('#usbPermissions')?.addEventListener('click', event => {
  const button = event.target.closest('button[data-permission]');
  if (button) changeUsbPermission(button);
});
$('#usbRefresh')?.addEventListener('click', loadUsb);
$('#usbApiForm')?.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  const name = String(new FormData(form).get('name') || '').trim();
  button.disabled = true;
  $('#usbApiMsg').textContent = 'Criando API local...';
  try {
    const result = await api('/api/usb/api', { method: 'POST', body: JSON.stringify({ name }) });
    $('#usbApiMsg').textContent = 'API criada em ' + result.api.directory + '. Inicie com node server.js.';
    form.reset();
  } catch (error) { $('#usbApiMsg').textContent = error.message; }
  finally { button.disabled = false; }
});

let currentView = null;

function setView(name, updateHash = true) {
  const view = ['cyber', 'usb'].includes(name) ? name : 'home';
  const home = $('#homeView');
  const cyber = $('#cyberView');
  const usb = $('#usbView');
  if (!home || !cyber || !usb) return;

  home.hidden = view !== 'home';
  cyber.hidden = view !== 'cyber';
  usb.hidden = view !== 'usb';

  document.querySelectorAll('[data-view]').forEach(button => {
    const active = button.dataset.view === view;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });

  currentView = view;
  document.title = view === 'cyber' ? 'Gemini Cyber · Gemini-Code' : view === 'usb' ? 'USB Manager · Gemini-Code' : 'Gemini-Code';

  if (updateHash && window.location.hash !== '#' + view) {
    window.history.replaceState(null, '', '#' + view);
  }

  if (view === 'cyber') loadCases();
  if (view === 'usb') loadUsb();
}

document.querySelectorAll('[data-view]').forEach(button => {
  button.addEventListener('click', event => {
    if (button.tagName === 'A') event.preventDefault();
    setView(button.dataset.view);
  });
});

window.addEventListener('hashchange', () => {
  const next = viewFromHash();
  if (next !== currentView) setView(next, false);
});

setView(viewFromHash(), false);
