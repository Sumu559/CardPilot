const $ = (id) => document.getElementById(id);

let drives = [];
let selected = null;
let currentKind = 'SD';
let settings = { paths: {}, policy: 'overwrite' };

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function appendLog(entry) {
  const row = document.createElement('div');
  row.className = 'log-row';
  const time = new Date().toLocaleTimeString('zh-CN', { hour12: false });
  row.innerHTML = `<span class="log-time">${time}</span><span class="log-${entry.level}">${escapeHtml(entry.text)}</span>`;
  $('log').appendChild(row);
  $('log').scrollTop = $('log').scrollHeight;
}

function setBusy(busy) {
  $('statusDot').classList.toggle('busy', busy);
  $('status').textContent = busy ? '处理中…' : '就绪';
  $('chooseBtn').disabled = busy;
  $('urlBtn').disabled = busy || !$('urlInput').value.trim();
}

function driveKey(drive) {
  return drive.letter + '|' + drive.name;
}

function updateTarget() {
  const name = selected ? selected.name + ' (' + selected.root + ')' : '未选择';
  $('currentTarget').textContent = name;
  const badge = $('currentKind');
  badge.textContent = currentKind;
  badge.className = 'badge badge-' + currentKind.toLowerCase();
}

function renderDrives() {
  const box = $('drives');
  box.innerHTML = '';
  if (!drives.length) {
    box.innerHTML = '<div class="muted">没有检测到磁盘，请插入存储卡后点击「重新扫描」</div>';
    return;
  }
  for (const drive of drives) {
    const el = document.createElement('div');
    el.className = 'drive' + (selected && selected.root === drive.root ? ' selected' : '');
    const tag = drive.removable ? ' <span class="tag">可移动</span>' : '';
    const main = document.createElement('div');
    main.className = 'drive-main';
    main.innerHTML = `<div class="drive-name">${escapeHtml(drive.name)}${tag}</div><div class="drive-path">${escapeHtml(drive.root)}</div>`;
    el.appendChild(main);

    const toggle = document.createElement('div');
    toggle.className = 'drive-toggle';
    for (const k of ['CFA', 'SD']) {
      const button = document.createElement('button');
      button.textContent = k;
      if (drive.kind === k) button.className = 'active';
      button.addEventListener('click', async (event) => {
        event.stopPropagation();
        await window.api.setKind(driveKey(drive), drive.name, k);
        drive.kind = k;
        if (selected && selected.root === drive.root) currentKind = k;
        renderDrives();
        updateTarget();
      });
      toggle.appendChild(button);
    }
    el.appendChild(toggle);

    el.addEventListener('click', () => {
      selected = drive;
      currentKind = drive.kind;
      renderDrives();
      updateTarget();
    });
    box.appendChild(el);
  }
}

function renderRules() {
  const box = $('rules');
  const p = settings.paths;
  box.innerHTML = `
    <div class="rule"><span class="rule-label">JSON</span><span class="rule-value">${escapeHtml(p.json)}</span></div>
    <div class="rule"><span class="rule-label">WAV</span><span class="rule-value">${escapeHtml(p.wav)}</span></div>
    <div class="rule"><span class="rule-label">CUBE · SD</span><span class="rule-value">${escapeHtml(p.cubeSD)}</span></div>
    <div class="rule"><span class="rule-label">CUBE · CFA</span><span class="rule-value">${escapeHtml(p.cubeCFA)}</span></div>`;
  for (const input of document.querySelectorAll('[data-path]')) {
    input.value = p[input.dataset.path] || '';
  }
  $('policySelect').value = settings.policy;
}

async function loadDrives() {
  drives = await window.api.listDrives();
  if (!selected || !drives.some((d) => d.root === selected.root)) {
    selected = drives.find((d) => d.removable) || drives[0] || null;
    currentKind = selected ? selected.kind : 'SD';
  }
  renderDrives();
  updateTarget();
}

async function runImport(inputs) {
  if (!selected) {
    appendLog({ text: '请先选择一张存储卡', level: 'error' });
    return;
  }
  setBusy(true);
  await window.api.importFiles({
    files: inputs,
    driveRoot: selected.root,
    kind: currentKind,
    policy: settings.policy,
    paths: settings.paths,
  });
}

async function runUrlImport() {
  if (!selected) {
    appendLog({ text: '请先选择一张存储卡', level: 'error' });
    return;
  }
  const url = $('urlInput').value.trim();
  if (!url) return;
  setBusy(true);
  await window.api.importUrl({
    url,
    driveRoot: selected.root,
    kind: currentKind,
    policy: settings.policy,
    paths: settings.paths,
  });
}

window.addEventListener('DOMContentLoaded', async () => {
  window.api.onLog(appendLog);
  window.api.onDone(() => setBusy(false));
  settings = await window.api.getSettings();
  renderRules();
  await loadDrives();

  $('refreshBtn').addEventListener('click', loadDrives);
  $('chooseBtn').addEventListener('click', async () => {
    const files = await window.api.chooseFiles();
    if (files.length) await runImport(files);
  });
  $('urlBtn').addEventListener('click', runUrlImport);
  $('urlInput').addEventListener('input', () => {
    $('urlBtn').disabled = !$('urlInput').value.trim() || $('statusDot').classList.contains('busy');
  });
  $('urlInput').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') runUrlImport();
  });

  const zone = $('dropZone');
  zone.addEventListener('dragover', (event) => { event.preventDefault(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', async (event) => {
    event.preventDefault();
    zone.classList.remove('over');
    const files = [...event.dataTransfer.files].map((f) => f.path).filter(Boolean);
    if (files.length) await runImport(files);
  });

  for (const input of document.querySelectorAll('[data-path]')) {
    input.addEventListener('change', async () => {
      settings.paths[input.dataset.path] = input.value;
      await window.api.setSettings(settings);
      renderRules();
    });
  }
  $('policySelect').addEventListener('change', async () => {
    settings.policy = $('policySelect').value;
    await window.api.setSettings(settings);
  });
  $('resetBtn').addEventListener('click', async () => {
    settings = await window.api.resetSettings();
    renderRules();
  });
  $('clearLogBtn').addEventListener('click', () => { $('log').innerHTML = ''; });

  appendLog({ text: 'CardPilot Windows 版已就绪', level: 'info' });
});
