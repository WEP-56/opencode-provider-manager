const { invoke } = window.__TAURI__.core;
const { getCurrentWindow } = window.__TAURI__.window;

const stepsMeta = [
  { id: 1, label: "目录" },
  { id: 2, label: "凭据" },
  { id: 3, label: "模型" },
  { id: 4, label: "预览" },
  { id: 5, label: "导入" },
  { id: 6, label: "完成" },
];

const state = {
  currentStep: 1,
  projectDir: "",
  configPath: "",
  configExists: false,
  providerId: "",
  providerName: "",
  baseUrl: "",
  apiKey: "",
  scannedModels: [],
  selectedModels: new Set(),
  manualModels: [],
  parsedConfig: {},
  jsonEdited: false,
  managedConfigs: [],
  activeManageConfigPath: "",
  manageProviders: [],
  selectedManageProviderId: "",
};

const els = {
  statusMessage: document.getElementById("status-message"),
  helpBtn: document.getElementById("help-btn"),
  helpModal: document.getElementById("help-modal"),
  helpCloseBtn: document.getElementById("help-close-btn"),
  openGithubBtn: document.getElementById("open-github-btn"),
  themeToggle: document.getElementById("theme-toggle"),
  themeIconDark: document.getElementById("theme-icon-dark"),
  themeIconLight: document.getElementById("theme-icon-light"),
  minimizeBtn: document.getElementById("minimize-btn"),
  closeBtn: document.getElementById("close-btn"),

  stepsIndicator: document.getElementById("steps-indicator"),
  prevStepBtn: document.getElementById("prev-step-btn"),
  nextStepBtn: document.getElementById("next-step-btn"),

  projectDir: document.getElementById("project-dir"),
  browseProjectBtn: document.getElementById("browse-project-btn"),
  configPath: document.getElementById("config-path"),
  configState: document.getElementById("config-state"),

  providerId: document.getElementById("provider-id"),
  providerName: document.getElementById("provider-name"),
  baseUrl: document.getElementById("base-url"),
  apiKey: document.getElementById("api-key"),

  scanModelsBtn: document.getElementById("scan-models-btn"),
  selectAllBtn: document.getElementById("select-all-btn"),
  clearAllBtn: document.getElementById("clear-all-btn"),
  modelsList: document.getElementById("models-list"),
  selectedModelCount: document.getElementById("selected-model-count"),
  manualModelInput: document.getElementById("manual-model-input"),
  addManualModelBtn: document.getElementById("add-manual-model-btn"),
  manualModels: document.getElementById("manual-models"),

  conflictMode: document.getElementById("conflict-mode"),
  refreshPreviewBtn: document.getElementById("refresh-preview-btn"),
  formatJsonBtn: document.getElementById("format-json-btn"),
  jsonEditor: document.getElementById("json-editor"),

  importSummary: document.getElementById("import-summary"),
  importBtn: document.getElementById("import-btn"),
  successMessage: document.getElementById("success-message"),
  restartWizardBtn: document.getElementById("restart-wizard-btn"),

  openConfigFileBtn: document.getElementById("open-config-file-btn"),
  refreshManageBtn: document.getElementById("refresh-manage-btn"),
  managedConfigList: document.getElementById("managed-config-list"),
  providersList: document.getElementById("providers-list"),
  manageProviderCount: document.getElementById("manage-provider-count"),
  providerEditor: document.getElementById("provider-editor"),
  editProviderId: document.getElementById("edit-provider-id"),
  editProviderName: document.getElementById("edit-provider-name"),
  editProviderBaseUrl: document.getElementById("edit-provider-base-url"),
  editProviderApiKey: document.getElementById("edit-provider-api-key"),
  editProviderModels: document.getElementById("edit-provider-models"),
  saveProviderBtn: document.getElementById("save-provider-btn"),
  reloadProviderBtn: document.getElementById("reload-provider-btn"),
  deleteProviderBtn: document.getElementById("delete-provider-btn"),
};

const GITHUB_URL = "https://github.com/WEP-56/opencode-provider-manager";

function initTheme() {
  const savedTheme = localStorage.getItem("theme") || "dark";
  setTheme(savedTheme);
}

function setTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  localStorage.setItem("theme", theme);
  const isLight = theme === "light";
  els.themeIconDark.style.display = isLight ? "none" : "block";
  els.themeIconLight.style.display = isLight ? "block" : "none";
}

function showStatus(message, isSuccess = true) {
  els.statusMessage.textContent = message;
  els.statusMessage.className = `status-message ${isSuccess ? "success" : "error"}`;
}

function setButtonLoading(btn, loading, textLoading = "处理中...") {
  const text = btn.querySelector(".btn-text");
  const loadingEl = btn.querySelector(".btn-loading");
  btn.disabled = loading;
  if (loadingEl) {
    loadingEl.textContent = textLoading;
  }
  if (text && loadingEl) {
    text.style.display = loading ? "none" : "inline";
    loadingEl.style.display = loading ? "inline" : "none";
  }
}

function normalizeProviderId(input) {
  return (input || "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/[^a-z0-9-_.]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
}

function getAllSelectedModels() {
  const result = new Set([...state.selectedModels]);
  state.manualModels.forEach((model) => result.add(model));
  return [...result];
}

function updateSummary() {
  const lines = [
    `项目目录: ${state.projectDir || "未选择"}`,
    `配置文件: ${state.configPath || "未生成"}`,
    `Provider ID: ${state.providerId || "未填写"}`,
    `显示名称: ${state.providerName || "未填写"}`,
    `Base URL: ${state.baseUrl || "未填写"}`,
    `模型数量: ${getAllSelectedModels().length}`,
  ];
  els.importSummary.textContent = lines.join("\n");
}

function buildStepsIndicator() {
  els.stepsIndicator.innerHTML = "";
  stepsMeta.forEach((step) => {
    const div = document.createElement("div");
    div.className = `step-pill ${step.id === state.currentStep ? "active" : ""}`;
    div.textContent = `${step.id}.${step.label}`;
    els.stepsIndicator.appendChild(div);
  });
}

function syncStepUI() {
  document.querySelectorAll(".step-page").forEach((el) => el.classList.remove("active"));
  const active = document.getElementById(`step-${state.currentStep}`);
  if (active) active.classList.add("active");

  buildStepsIndicator();
  els.prevStepBtn.disabled = state.currentStep === 1;
  els.nextStepBtn.style.display = state.currentStep >= 6 ? "none" : "inline-block";
  els.prevStepBtn.style.display = state.currentStep >= 6 ? "none" : "inline-block";

  if (state.currentStep === 4 && !state.jsonEdited) refreshPreview();
  if (state.currentStep === 5) updateSummary();
}

function renderModels() {
  if (state.scannedModels.length === 0) {
    els.modelsList.innerHTML = '<div class="empty-state-small">先点击“扫描模型”或手动添加</div>';
    els.selectedModelCount.textContent = String(getAllSelectedModels().length);
    return;
  }

  els.modelsList.innerHTML = "";
  state.scannedModels.forEach((model) => {
    const div = document.createElement("div");
    div.className = "model-checkbox-item";
    const checked = state.selectedModels.has(model) ? "checked" : "";
    div.innerHTML = `
      <label class="model-row">
        <span class="model-text">${model}</span>
        <input type="checkbox" class="model-checkbox" value="${model}" ${checked} />
      </label>
    `;
    els.modelsList.appendChild(div);
  });

  document.querySelectorAll(".model-checkbox").forEach((cb) => {
    cb.addEventListener("change", () => {
      if (cb.checked) state.selectedModels.add(cb.value);
      else state.selectedModels.delete(cb.value);
      els.selectedModelCount.textContent = String(getAllSelectedModels().length);
    });
  });

  els.selectedModelCount.textContent = String(getAllSelectedModels().length);
}

function renderManualModels() {
  if (state.manualModels.length === 0) {
    els.manualModels.innerHTML = "";
    els.selectedModelCount.textContent = String(getAllSelectedModels().length);
    return;
  }
  els.manualModels.innerHTML = "";
  state.manualModels.forEach((model, index) => {
    const tag = document.createElement("div");
    tag.className = "tag";
    tag.innerHTML = `<span>${model}</span><button type="button" data-index="${index}">x</button>`;
    els.manualModels.appendChild(tag);
  });
  els.manualModels.querySelectorAll("button").forEach((btn) => {
    btn.addEventListener("click", () => {
      const index = Number(btn.dataset.index);
      state.manualModels.splice(index, 1);
      renderManualModels();
    });
  });
  els.selectedModelCount.textContent = String(getAllSelectedModels().length);
}

function createPreviewConfig() {
  const models = getAllSelectedModels();
  const base = structuredClone(state.parsedConfig || {});
  if (!base.$schema) base.$schema = "https://opencode.ai/config.json";
  if (!base.provider || typeof base.provider !== "object" || Array.isArray(base.provider)) {
    base.provider = {};
  }

  const providerNode = {
    npm: "@ai-sdk/openai-compatible",
    name: state.providerName || state.providerId,
    options: {
      baseURL: state.baseUrl,
      apiKey: state.apiKey,
    },
    models: {},
  };

  models.forEach((m) => {
    providerNode.models[m] = { name: m };
  });

  base.provider[state.providerId] = providerNode;
  return base;
}

function refreshPreview() {
  try {
    const preview = createPreviewConfig();
    els.jsonEditor.value = JSON.stringify(preview, null, 2);
    state.jsonEdited = false;
  } catch (error) {
    showStatus(`生成预览失败: ${error}`, false);
  }
}

function validateStep(step) {
  if (step === 1) {
    if (!state.projectDir || !state.configPath) {
      showStatus("请先选择有效的项目目录", false);
      return false;
    }
  }
  if (step === 2) {
    if (!state.providerId) {
      showStatus("请填写 Provider ID", false);
      return false;
    }
    if (!state.baseUrl) {
      showStatus("请填写 Base URL", false);
      return false;
    }
    if (!state.apiKey) {
      showStatus("请填写 API Key", false);
      return false;
    }
  }
  if (step === 4) {
    try {
      JSON.parse(els.jsonEditor.value);
    } catch {
      showStatus("JSON 预览内容不是合法 JSON", false);
      return false;
    }
  }
  return true;
}

async function loadProject(projectDir) {
  const result = await invoke("load_project_config", { projectDir });
  if (!result.success) {
    showStatus(result.error || "读取项目失败", false);
    return;
  }

  state.projectDir = result.project_dir;
  state.configPath = result.config_path;
  state.configExists = result.exists;
  state.parsedConfig = result.parsed_json || {};

  els.projectDir.value = state.projectDir;
  els.configPath.textContent = state.configPath;
  els.configState.textContent = state.configExists ? "已存在，将增量修改" : "不存在，将自动创建";

  const guessedId = normalizeProviderId(state.baseUrl || result.project_dir.split(/[\\/]/).pop() || "provider");
  if (!state.providerId) {
    state.providerId = guessedId || "provider";
    els.providerId.value = state.providerId;
  }
  if (!state.providerName) {
    state.providerName = state.providerId;
    els.providerName.value = state.providerName;
  }

  addManagedConfig(result.config_path);
  if (result.exists) {
    await selectManagedConfig(result.config_path);
  }
  refreshPreview();
  updateSummary();
  showStatus(`项目已加载: ${result.config_path}`, true);
}

function addManagedConfig(configPath) {
  if (!state.managedConfigs.includes(configPath)) {
    state.managedConfigs.push(configPath);
    renderManagedConfigList();
  }
}

function renderManagedConfigList() {
  if (state.managedConfigs.length === 0) {
    els.managedConfigList.innerHTML = '<div class="empty-state-small">还没有已打开的配置</div>';
    return;
  }

  els.managedConfigList.innerHTML = "";
  state.managedConfigs.forEach((path) => {
    const item = document.createElement("div");
    item.className = `config-item ${state.activeManageConfigPath === path ? "active" : ""}`;
    const fileName = path.split(/[\\/]/).pop();
    item.innerHTML = `
      <div class="config-item-row">
        <div class="config-item-title">${fileName}</div>
        <button type="button" class="config-close-btn" data-path="${path}" title="从会话移除">x</button>
      </div>
      <div class="config-item-path">${path}</div>
    `;
    item.addEventListener("click", () => selectManagedConfig(path));
    els.managedConfigList.appendChild(item);
  });

  els.managedConfigList.querySelectorAll(".config-close-btn").forEach((btn) => {
    btn.addEventListener("click", (event) => {
      event.stopPropagation();
      const targetPath = btn.dataset.path;
      state.managedConfigs = state.managedConfigs.filter((path) => path !== targetPath);

      if (state.activeManageConfigPath === targetPath) {
        state.activeManageConfigPath = state.managedConfigs[0] || "";
        state.selectedManageProviderId = "";
        state.manageProviders = [];
        els.providerEditor.classList.add("hidden");
        if (state.activeManageConfigPath) {
          selectManagedConfig(state.activeManageConfigPath);
        } else {
          renderProvidersList();
        }
      }
      renderManagedConfigList();
    });
  });
}

function renderProvidersList() {
  els.manageProviderCount.textContent = String(state.manageProviders.length);
  if (state.manageProviders.length === 0) {
    els.providersList.innerHTML = '<div class="empty-state-small">当前配置没有 Provider</div>';
    return;
  }

  els.providersList.innerHTML = "";
  state.manageProviders.forEach((provider) => {
    const card = document.createElement("div");
    card.className = `provider-card ${state.selectedManageProviderId === provider.id ? "active" : ""}`;
    card.innerHTML = `
      <div class="provider-title">${provider.id}</div>
      <div class="provider-sub">name: ${provider.display_name || "-"}</div>
      <div class="provider-sub">baseURL: ${provider.base_url || "-"}</div>
      <div class="provider-sub">models: ${provider.models.length}</div>
    `;
    card.addEventListener("click", () => openProviderEditor(provider.id));
    els.providersList.appendChild(card);
  });
}

function openProviderEditor(providerId) {
  const provider = state.manageProviders.find((item) => item.id === providerId);
  if (!provider) return;
  state.selectedManageProviderId = providerId;
  els.providerEditor.classList.remove("hidden");
  els.editProviderId.value = provider.id;
  els.editProviderName.value = provider.display_name || provider.id;
  els.editProviderBaseUrl.value = provider.base_url || "";
  els.editProviderApiKey.value = provider.api_key_full || "";
  els.editProviderModels.value = provider.models.join("\n");
  renderProvidersList();
}

async function selectManagedConfig(configPath) {
  state.activeManageConfigPath = configPath;
  const result = await invoke("list_providers_by_config", { configPath });
  if (!result.success) {
    showStatus(result.error || "读取 Provider 列表失败", false);
    return;
  }
  state.manageProviders = result.providers || [];
  state.selectedManageProviderId = "";
  els.providerEditor.classList.add("hidden");
  renderManagedConfigList();
  renderProvidersList();
}

async function importConfig() {
  if (!validateStep(4)) return;

  setButtonLoading(els.importBtn, true, "导入中...");
  try {
    let result;
    if (state.jsonEdited) {
      result = await invoke("save_config_content", {
        configPath: state.configPath,
        content: els.jsonEditor.value,
      });
    } else {
      let conflictMode = els.conflictMode.value;
      const providerExists = !!(state.parsedConfig?.provider && state.parsedConfig.provider[state.providerId]);
      if (providerExists && conflictMode === "ask") {
        const overwrite = confirm(`Provider ID \"${state.providerId}\" 已存在。\n确定覆盖吗？\n点击取消将自动追加编号后缀新增。`);
        conflictMode = overwrite ? "overwrite" : "suffix";
      }
      result = await invoke("write_provider_to_project", {
        projectDir: state.projectDir,
        providerId: state.providerId,
        providerName: state.providerName || state.providerId,
        baseUrl: state.baseUrl,
        apiKey: state.apiKey,
        models: getAllSelectedModels(),
        conflictMode,
      });
    }

    if (!result.success) {
      showStatus(result.message || result.error || "导入失败", false);
      return;
    }

    state.configPath = result.config_path || state.configPath;
    addManagedConfig(state.configPath);
    await selectManagedConfig(state.configPath);
    await loadProject(state.projectDir);
    els.successMessage.textContent = result.message || "导入成功。";
    state.currentStep = 6;
    syncStepUI();
    showStatus(result.message || "导入成功", true);
  } catch (error) {
    showStatus(`导入失败: ${error}`, false);
  } finally {
    setButtonLoading(els.importBtn, false);
  }
}

function bindEvents() {
  els.helpBtn.addEventListener("click", () => {
    els.helpModal.classList.remove("hidden");
  });

  els.helpCloseBtn.addEventListener("click", () => {
    els.helpModal.classList.add("hidden");
  });

  els.helpModal.addEventListener("click", (event) => {
    if (event.target === els.helpModal) {
      els.helpModal.classList.add("hidden");
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !els.helpModal.classList.contains("hidden")) {
      els.helpModal.classList.add("hidden");
    }
  });

  els.openGithubBtn.addEventListener("click", async () => {
    try {
      if (window.__TAURI__?.opener?.openUrl) {
        await window.__TAURI__.opener.openUrl(GITHUB_URL);
      } else {
        window.open(GITHUB_URL, "_blank");
      }
    } catch (error) {
      showStatus(`无法打开链接: ${error}`, false);
    }
  });

  els.themeToggle.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme") || "dark";
    setTheme(current === "dark" ? "light" : "dark");
  });

  els.prevStepBtn.addEventListener("click", () => {
    if (state.currentStep > 1) {
      state.currentStep -= 1;
      syncStepUI();
    }
  });

  els.nextStepBtn.addEventListener("click", () => {
    if (!validateStep(state.currentStep)) return;
    if (state.currentStep < 5) {
      state.currentStep += 1;
      syncStepUI();
    }
  });

  els.browseProjectBtn.addEventListener("click", async () => {
    try {
      const selected = await invoke("pick_project_directory");
      if (!selected) {
        showStatus("已取消选择项目目录", false);
        return;
      }
      await loadProject(selected);
    } catch (error) {
      showStatus(`无法打开目录选择器: ${error}`, false);
    }
  });

  els.projectDir.addEventListener("change", async () => {
    const path = els.projectDir.value.trim();
    if (path) await loadProject(path);
  });

  els.providerId.addEventListener("input", () => {
    state.providerId = normalizeProviderId(els.providerId.value);
    els.providerId.value = state.providerId;
    if (!els.providerName.value.trim()) {
      state.providerName = state.providerId;
      els.providerName.value = state.providerName;
    }
    refreshPreview();
  });

  els.providerName.addEventListener("input", () => {
    state.providerName = els.providerName.value.trim();
    refreshPreview();
  });

  els.baseUrl.addEventListener("input", () => {
    state.baseUrl = els.baseUrl.value.trim();
    if (!state.providerId) {
      state.providerId = normalizeProviderId(state.baseUrl);
      els.providerId.value = state.providerId;
      if (!state.providerName) {
        state.providerName = state.providerId;
        els.providerName.value = state.providerName;
      }
    }
    refreshPreview();
  });

  els.apiKey.addEventListener("input", () => {
    state.apiKey = els.apiKey.value.trim();
    refreshPreview();
  });

  els.scanModelsBtn.addEventListener("click", async () => {
    if (!state.baseUrl || !state.apiKey) {
      showStatus("请先填写 Base URL 和 API Key", false);
      return;
    }
    els.scanModelsBtn.disabled = true;
    try {
      const result = await invoke("scan_models", { baseUrl: state.baseUrl, apiKey: state.apiKey });
      if (!result.success) {
        showStatus(result.error || "扫描失败", false);
        return;
      }
      state.scannedModels = result.models || [];
      state.selectedModels = new Set(state.scannedModels);
      renderModels();
      showStatus(`扫描完成，共 ${state.scannedModels.length} 个模型`, true);
      refreshPreview();
    } catch (error) {
      showStatus(`扫描失败: ${error}`, false);
    } finally {
      els.scanModelsBtn.disabled = false;
    }
  });

  els.selectAllBtn.addEventListener("click", () => {
    state.scannedModels.forEach((model) => state.selectedModels.add(model));
    renderModels();
    refreshPreview();
  });

  els.clearAllBtn.addEventListener("click", () => {
    state.selectedModels.clear();
    renderModels();
    refreshPreview();
  });

  els.addManualModelBtn.addEventListener("click", () => {
    const value = els.manualModelInput.value.trim();
    if (!value) return;
    if (!state.manualModels.includes(value)) {
      state.manualModels.push(value);
      renderManualModels();
      refreshPreview();
    }
    els.manualModelInput.value = "";
  });

  els.refreshPreviewBtn.addEventListener("click", refreshPreview);
  els.formatJsonBtn.addEventListener("click", () => {
    try {
      const parsed = JSON.parse(els.jsonEditor.value);
      els.jsonEditor.value = JSON.stringify(parsed, null, 2);
      state.jsonEdited = true;
      showStatus("JSON 已格式化", true);
    } catch {
      showStatus("JSON 不是合法格式，无法格式化", false);
    }
  });

  els.jsonEditor.addEventListener("input", () => {
    state.jsonEdited = true;
  });

  els.importBtn.addEventListener("click", importConfig);

  els.restartWizardBtn.addEventListener("click", () => {
    state.currentStep = 1;
    syncStepUI();
  });

  els.openConfigFileBtn.addEventListener("click", async () => {
    try {
      const filePath = await invoke("pick_config_file");
      if (!filePath) {
        showStatus("已取消选择配置文件", false);
        return;
      }
      addManagedConfig(filePath);
      await selectManagedConfig(filePath);
      showStatus("配置文件已载入", true);
    } catch (error) {
      showStatus(`无法打开文件选择器: ${error}`, false);
    }
  });

  els.refreshManageBtn.addEventListener("click", async () => {
    if (!state.activeManageConfigPath) return;
    await selectManagedConfig(state.activeManageConfigPath);
    showStatus("已刷新", true);
  });

  els.saveProviderBtn.addEventListener("click", async () => {
    if (!state.activeManageConfigPath || !state.selectedManageProviderId) return;
    const models = els.editProviderModels.value
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter(Boolean);

    const result = await invoke("update_provider_in_config", {
      configPath: state.activeManageConfigPath,
      providerId: state.selectedManageProviderId,
      providerName: els.editProviderName.value.trim() || state.selectedManageProviderId,
      baseUrl: els.editProviderBaseUrl.value.trim(),
      apiKey: els.editProviderApiKey.value.trim(),
      models,
    });

    if (!result.success) {
      showStatus(result.message || "保存失败", false);
      return;
    }
    await selectManagedConfig(state.activeManageConfigPath);
    openProviderEditor(state.selectedManageProviderId);
    showStatus(result.message || "保存成功", true);
  });

  els.reloadProviderBtn.addEventListener("click", () => {
    if (!state.selectedManageProviderId) return;
    openProviderEditor(state.selectedManageProviderId);
  });

  els.deleteProviderBtn.addEventListener("click", async () => {
    if (!state.activeManageConfigPath || !state.selectedManageProviderId) return;
    if (!confirm(`确定删除 Provider \"${state.selectedManageProviderId}\" 吗？`)) return;

    const result = await invoke("delete_provider_in_config", {
      configPath: state.activeManageConfigPath,
      providerId: state.selectedManageProviderId,
    });

    if (!result.success) {
      showStatus(result.message || "删除失败", false);
      return;
    }

    await selectManagedConfig(state.activeManageConfigPath);
    showStatus(result.message || "删除成功", true);
  });
}

async function initWindowControls() {
  const appWindow = getCurrentWindow();
  els.minimizeBtn.addEventListener("click", async () => {
    await appWindow.minimize();
  });
  els.closeBtn.addEventListener("click", async () => {
    await appWindow.close();
  });
}

async function init() {
  initTheme();
  await initWindowControls();
  bindEvents();
  buildStepsIndicator();
  syncStepUI();
  renderModels();
  renderManualModels();
}

init();
