const { invoke } = window.__TAURI__.core;
const { getCurrentWindow } = window.__TAURI__.window;

const baseUrlInput = document.getElementById('base-url');
const apiKeyInput = document.getElementById('api-key');
const providerNameInput = document.getElementById('provider-name');
const scanBtn = document.getElementById('scan-btn');
const writeBtn = document.getElementById('write-btn');
const statusMessage = document.getElementById('status-message');
const configPathEl = document.getElementById('config-path');
const providersList = document.getElementById('providers-list');
const refreshProvidersBtn = document.getElementById('refresh-providers-btn');
const modelsSection = document.getElementById('models-section');
const modelsList = document.getElementById('models-list');
const modelsCount = document.getElementById('models-count');
const selectAllBtn = document.getElementById('select-all-btn');
const deselectAllBtn = document.getElementById('deselect-all-btn');
const manualModelsList = document.getElementById('manual-models-list');
const addManualModelBtn = document.getElementById('add-manual-model-btn');

// Theme toggle elements
const themeToggle = document.getElementById('theme-toggle');
const themeIconDark = document.getElementById('theme-icon-dark');
const themeIconLight = document.getElementById('theme-icon-light');

// Window control elements
const minimizeBtn = document.getElementById('minimize-btn');
const closeBtn = document.getElementById('close-btn');

let scannedModels = [];
let manualModels = [];

// Theme Management
function initTheme() {
  const savedTheme = localStorage.getItem('theme') || 'dark';
  setTheme(savedTheme);
}

function setTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('theme', theme);
  
  if (theme === 'light') {
    themeIconDark.style.display = 'none';
    themeIconLight.style.display = 'block';
  } else {
    themeIconDark.style.display = 'block';
    themeIconLight.style.display = 'none';
  }
}

function toggleTheme() {
  const currentTheme = document.documentElement.getAttribute('data-theme') || 'dark';
  const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
  setTheme(newTheme);
}

// Window Controls
async function initWindowControls() {
  const appWindow = getCurrentWindow();
  
  minimizeBtn.addEventListener('click', async () => {
    await appWindow.minimize();
  });
  
  closeBtn.addEventListener('click', async () => {
    await appWindow.close();
  });
}

async function init() {
  // Initialize theme
  initTheme();
  
  // Initialize window controls
  await initWindowControls();
  
  try {
    const path = await invoke('get_config_path');
    configPathEl.textContent = path;
  } catch (e) {
    configPathEl.textContent = '未知';
  }
  
  await loadProviders();
  setupTabs();
}

function setupTabs() {
  const tabBtns = document.querySelectorAll('.tab-btn');
  const tabContents = document.querySelectorAll('.tab-content');
  
  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      
      tabBtns.forEach(b => b.classList.remove('active'));
      tabContents.forEach(c => c.classList.remove('active'));
      
      btn.classList.add('active');
      document.getElementById(`tab-${tab}`).classList.add('active');
      
      if (tab === 'list') {
        loadProviders();
      }
    });
  });
}

// Theme toggle event listener
themeToggle.addEventListener('click', toggleTheme);

function showStatus(message, isSuccess) {
  statusMessage.textContent = message;
  statusMessage.className = 'status-message ' + (isSuccess ? 'success' : 'error');
}

function hideStatus() {
  statusMessage.className = 'status-message';
}

function setButtonLoading(btn, loading) {
  const text = btn.querySelector('.btn-text');
  const loadingEl = btn.querySelector('.btn-loading');
  btn.disabled = loading;
  if (text && loadingEl) {
    text.style.display = loading ? 'none' : 'inline';
    loadingEl.style.display = loading ? 'inline' : 'none';
  }
}

writeBtn.addEventListener('click', async () => {
  const providerName = providerNameInput.value.trim();
  const baseUrl = baseUrlInput.value.trim();
  const apiKey = apiKeyInput.value.trim();

  if (!providerName) {
    showStatus('请输入 Provider 名称', false);
    return;
  }

  if (!baseUrl) {
    showStatus('请输入 Base URL', false);
    return;
  }

  if (!apiKey) {
    showStatus('请输入 API Key', false);
    return;
  }

  // Collect selected models
  const selectedModels = [];
  document.querySelectorAll('.model-checkbox:checked').forEach(cb => {
    selectedModels.push(cb.value);
  });
  
  // Add manual models
  manualModels.forEach(model => {
    if (model.trim() && !selectedModels.includes(model.trim())) {
      selectedModels.push(model.trim());
    }
  });

  if (selectedModels.length === 0) {
    if (!confirm('没有选择任何模型，确定要继续吗？\n（你可以稍后手动添加模型）')) {
      return;
    }
  }

  hideStatus();
  setButtonLoading(writeBtn, true);

  try {
    const result = await invoke('write_provider', {
      providerName,
      baseUrl,
      apiKey,
      models: selectedModels
    });

    if (result.success) {
      showStatus(result.message, true);
      configPathEl.textContent = result.config_path || '';
      
      // Clear form
      providerNameInput.value = '';
      baseUrlInput.value = '';
      apiKeyInput.value = '';
      modelsSection.style.display = 'none';
      modelsList.innerHTML = '';
      manualModels = [];
      renderManualModels();
      scannedModels = [];
    } else {
      showStatus(result.message, false);
    }
  } catch (e) {
    showStatus(`错误: ${e}`, false);
  } finally {
    setButtonLoading(writeBtn, false);
  }
});

scanBtn.addEventListener('click', async () => {
  const baseUrl = baseUrlInput.value.trim();
  const apiKey = apiKeyInput.value.trim();

  if (!baseUrl) {
    showStatus('请输入 Base URL', false);
    return;
  }

  if (!apiKey) {
    showStatus('请输入 API Key', false);
    return;
  }

  hideStatus();
  setButtonLoading(scanBtn, true);

  try {
    const result = await invoke('scan_models', { baseUrl, apiKey });

    if (result.success && result.models.length > 0) {
      scannedModels = result.models;
      renderModels(result.models);
      modelsSection.style.display = 'block';
      showStatus(`成功扫描到 ${result.models.length} 个模型`, true);
    } else if (result.success && result.models.length === 0) {
      showStatus('未检测到模型，请使用手动添加功能', false);
      modelsSection.style.display = 'none';
    } else {
      showStatus(result.error || '扫描失败，请使用手动添加功能', false);
      modelsSection.style.display = 'none';
    }
  } catch (e) {
    showStatus(`扫描失败: ${e}，请使用手动添加功能`, false);
    modelsSection.style.display = 'none';
  } finally {
    setButtonLoading(scanBtn, false);
  }
});

selectAllBtn.addEventListener('click', () => {
  document.querySelectorAll('.model-checkbox').forEach(cb => cb.checked = true);
});

deselectAllBtn.addEventListener('click', () => {
  document.querySelectorAll('.model-checkbox').forEach(cb => cb.checked = false);
});

addManualModelBtn.addEventListener('click', () => {
  const modelName = prompt('请输入模型名称（例如：gpt-4o-mini）：');
  if (modelName && modelName.trim()) {
    const trimmed = modelName.trim();
    if (!manualModels.includes(trimmed)) {
      manualModels.push(trimmed);
      renderManualModels();
    }
  }
});

function renderModels(models) {
  modelsList.innerHTML = '';
  modelsCount.textContent = models.length;
  
  models.forEach(model => {
    const div = document.createElement('div');
    div.className = 'model-checkbox-item';
    div.innerHTML = `
      <label>
        <input type="checkbox" class="model-checkbox" value="${model}" checked />
        <span>${model}</span>
      </label>
    `;
    modelsList.appendChild(div);
  });
}

function renderManualModels() {
  manualModelsList.innerHTML = '';
  
  if (manualModels.length === 0) {
    manualModelsList.innerHTML = '<div class="empty-state-small">暂无手动添加的模型</div>';
    return;
  }
  
  manualModels.forEach((model, index) => {
    const div = document.createElement('div');
    div.className = 'manual-model-item';
    div.innerHTML = `
      <span class="model-name">${model}</span>
      <button class="btn-icon delete-manual-model" data-index="${index}" title="删除">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M18 6L6 18M6 6l12 12"/>
        </svg>
      </button>
    `;
    manualModelsList.appendChild(div);
  });
  
  document.querySelectorAll('.delete-manual-model').forEach(btn => {
    btn.addEventListener('click', () => {
      const index = parseInt(btn.dataset.index);
      manualModels.splice(index, 1);
      renderManualModels();
    });
  });
}

async function loadProviders() {
  try {
    console.log('[DEBUG] Calling list_providers...');
    const result = await invoke('list_providers');
    console.log('[DEBUG] list_providers result:', JSON.stringify(result));
    
    if (result.success) {
      console.log('[DEBUG] Providers count:', result.providers.length);
      result.providers.forEach(p => {
        console.log('[DEBUG] Provider:', p.name, 'models:', p.models);
      });
      renderProviders(result.providers);
    } else {
      showStatus(result.error || '加载失败', false);
    }
  } catch (e) {
    console.error('[DEBUG] loadProviders error:', e);
    showStatus(`错误: ${e}`, false);
  }
}

function renderProviders(providers) {
  if (providers.length === 0) {
    providersList.innerHTML = '<div class="empty-state">暂无配置的 Provider</div>';
    return;
  }

  providersList.innerHTML = '';
  providers.forEach(provider => {
    const div = document.createElement('div');
    div.className = 'provider-card';

    const modelsHtml = provider.models.length > 0 
      ? provider.models.slice(0, 5).map(m => `<span class="model-tag">${m}</span>`).join('') +
        (provider.models.length > 5 ? `<span class="model-tag more">+${provider.models.length - 5}</span>` : '')
      : '<span class="model-tag empty">暂无模型</span>';

    div.innerHTML = `
      <div class="provider-header">
        <span class="provider-name">${provider.name}</span>
        <button class="btn-icon delete-provider" data-provider="${provider.name}" title="删除 Provider">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/>
          </svg>
        </button>
      </div>
      <div class="provider-info">
        <span class="info-label">Base URL:</span> <span class="info-value">${provider.base_url}</span>
      </div>
      <div class="provider-models">
        <div class="models-header-inline">
          <span class="models-title">模型 (${provider.models.length}):</span>
          <button class="btn-icon add-model-btn" data-provider="${provider.name}" title="添加模型">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 5v14M5 12h14"/>
            </svg>
          </button>
        </div>
        <div class="models-tags">${modelsHtml}</div>
      </div>
      ${provider.models.length > 0 ? `
      <div class="provider-actions">
        <button class="btn-small expand-models-btn" data-provider="${provider.name}" data-models='${JSON.stringify(provider.models).replace(/'/g, "&#39;")}'>
          查看全部模型
        </button>
      </div>
      ` : ''}
    `;
    providersList.appendChild(div);
  });

  document.querySelectorAll('.delete-provider').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const providerName = btn.dataset.provider;
      if (confirm(`确定要删除 Provider "${providerName}" 吗？`)) {
        try {
          const result = await invoke('delete_provider', { providerName });
          showStatus(result.message, result.success);
          if (result.success) {
            await loadProviders();
          }
        } catch (e) {
          showStatus(`错误: ${e}`, false);
        }
      }
    });
  });

  document.querySelectorAll('.add-model-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const providerName = btn.dataset.provider;
      const modelName = prompt(`为 "${providerName}" 添加模型\n\n请输入模型名称（例如：gpt-4o-mini）：`);
      if (modelName && modelName.trim()) {
        try {
          const result = await invoke('add_models_to_provider', {
            providerName,
            models: [modelName.trim()]
          });
          showStatus(result.message, result.success);
          if (result.success) {
            await loadProviders();
          }
        } catch (e) {
          showStatus(`错误: ${e}`, false);
        }
      }
    });
  });

  document.querySelectorAll('.expand-models-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const providerName = btn.dataset.provider;
      const modelsAttr = btn.dataset.models.replace(/&#39;/g, "'");
      const models = JSON.parse(modelsAttr);
      showModelDetails(providerName, models);
    });
  });
}

function showModelDetails(providerName, models) {
  const modal = document.createElement('div');
  modal.className = 'modal-overlay';
  modal.innerHTML = `
    <div class="modal-content">
      <div class="modal-header">
        <h3>${providerName} 的模型</h3>
        <button class="modal-close">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M18 6L6 18M6 6l12 12"/>
          </svg>
        </button>
      </div>
      <div class="modal-body">
        <div class="model-detail-search">
          <input type="text" id="detail-model-search" placeholder="搜索模型..." />
        </div>
        <div class="models-detail-list" id="models-detail-list">
          ${models.map(m => `
            <div class="model-detail-item">
              <span class="model-name">${m}</span>
              <button class="btn-icon delete-model" data-provider="${providerName}" data-model="${m}" title="删除模型">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/>
                </svg>
              </button>
            </div>
          `).join('')}
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  const closeBtn = modal.querySelector('.modal-close');
  if (closeBtn) {
    closeBtn.addEventListener('click', () => modal.remove());
  }
  
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.remove();
  });

  const searchInput = modal.querySelector('#detail-model-search');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      const term = e.target.value.toLowerCase();
      const items = modal.querySelectorAll('.model-detail-item');
      items.forEach(item => {
        const name = item.querySelector('.model-name').textContent.toLowerCase();
        item.style.display = name.includes(term) ? 'flex' : 'none';
      });
    });
  }

  modal.querySelectorAll('.delete-model').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const providerName = btn.dataset.provider;
      const modelName = btn.dataset.model;
      if (confirm(`确定要从 "${providerName}" 中删除模型 "${modelName}" 吗？`)) {
        try {
          const result = await invoke('delete_model', { providerName, modelName });
          showStatus(result.message, result.success);
          if (result.success) {
            modal.remove();
            await loadProviders();
          }
        } catch (e) {
          showStatus(`错误: ${e}`, false);
        }
      }
    });
  });
}

refreshProvidersBtn.addEventListener('click', loadProviders);

renderManualModels();
init();