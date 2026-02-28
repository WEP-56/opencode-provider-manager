use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

fn strip_json_comments(content: &str) -> String {
    let chars: Vec<char> = content.chars().collect();
    let mut result = String::with_capacity(content.len());
    let mut i = 0usize;
    let mut in_string = false;
    let mut escaped = false;

    while i < chars.len() {
        let c = chars[i];

        if in_string {
            result.push(c);
            if escaped {
                escaped = false;
            } else if c == '\\' {
                escaped = true;
            } else if c == '"' {
                in_string = false;
            }
            i += 1;
            continue;
        }

        if c == '"' {
            in_string = true;
            result.push(c);
            i += 1;
            continue;
        }

        if c == '/' && i + 1 < chars.len() {
            let next = chars[i + 1];
            if next == '/' {
                i += 2;
                while i < chars.len() && chars[i] != '\n' {
                    i += 1;
                }
                continue;
            }
            if next == '*' {
                i += 2;
                while i + 1 < chars.len() {
                    if chars[i] == '*' && chars[i + 1] == '/' {
                        i += 2;
                        break;
                    }
                    i += 1;
                }
                continue;
            }
        }

        result.push(c);
        i += 1;
    }

    result
}

fn decode_utf16_le(bytes: &[u8]) -> String {
    let mut u16buf = Vec::with_capacity(bytes.len() / 2);
    let mut i = 0usize;
    while i + 1 < bytes.len() {
        u16buf.push(u16::from_le_bytes([bytes[i], bytes[i + 1]]));
        i += 2;
    }
    String::from_utf16_lossy(&u16buf)
}

fn decode_utf16_be(bytes: &[u8]) -> String {
    let mut u16buf = Vec::with_capacity(bytes.len() / 2);
    let mut i = 0usize;
    while i + 1 < bytes.len() {
        u16buf.push(u16::from_be_bytes([bytes[i], bytes[i + 1]]));
        i += 2;
    }
    String::from_utf16_lossy(&u16buf)
}

fn read_text_auto(path: &Path) -> Result<String, String> {
    let bytes = fs::read(path).map_err(|e| e.to_string())?;
    if bytes.is_empty() {
        return Ok(String::new());
    }

    let mut text = if bytes.starts_with(&[0xFF, 0xFE]) {
        decode_utf16_le(&bytes[2..])
    } else if bytes.starts_with(&[0xFE, 0xFF]) {
        decode_utf16_be(&bytes[2..])
    } else {
        let odd_zeros = bytes.iter().skip(1).step_by(2).filter(|b| **b == 0).count();
        let even_zeros = bytes.iter().step_by(2).filter(|b| **b == 0).count();
        let is_probably_utf16 = odd_zeros > bytes.len() / 8 || even_zeros > bytes.len() / 8;

        if is_probably_utf16 {
            if odd_zeros >= even_zeros {
                decode_utf16_le(&bytes)
            } else {
                decode_utf16_be(&bytes)
            }
        } else {
            String::from_utf8_lossy(&bytes).into_owned()
        }
    };

    if text.starts_with('\u{feff}') {
        text = text.trim_start_matches('\u{feff}').to_string();
    }
    Ok(text)
}

fn normalize_base_url(base_url: &str) -> String {
    let clean = base_url.trim_end_matches('/').trim();
    if clean.ends_with("/v1") {
        clean.to_string()
    } else {
        format!("{clean}/v1")
    }
}

fn default_config() -> serde_json::Value {
    serde_json::json!({
        "$schema": "https://opencode.ai/config.json",
        "provider": {}
    })
}

fn read_config_value(path: &Path) -> Result<serde_json::Value, String> {
    if !path.exists() {
        return Ok(default_config());
    }
    let raw = read_text_auto(path)?;
    let stripped = strip_json_comments(&raw);
    serde_json::from_str::<serde_json::Value>(&stripped).map_err(|e| e.to_string())
}

fn ensure_config_shape(value: &mut serde_json::Value) {
    if !value.is_object() {
        *value = default_config();
        return;
    }

    let obj = value.as_object_mut().unwrap();
    if !obj.contains_key("$schema") {
        obj.insert(
            "$schema".to_string(),
            serde_json::Value::String("https://opencode.ai/config.json".to_string()),
        );
    }
    if !obj.contains_key("provider") || !obj.get("provider").unwrap().is_object() {
        obj.insert("provider".to_string(), serde_json::json!({}));
    }
}

fn write_config_value(path: &Path, value: &serde_json::Value) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let pretty = serde_json::to_string_pretty(value).map_err(|e| e.to_string())?;
    fs::write(path, pretty).map_err(|e| e.to_string())
}

fn generate_suffixed_id(existing: &serde_json::Map<String, serde_json::Value>, base_id: &str) -> String {
    if !existing.contains_key(base_id) {
        return base_id.to_string();
    }
    let mut index = 2;
    loop {
        let candidate = format!("{base_id}-{index}");
        if !existing.contains_key(&candidate) {
            return candidate;
        }
        index += 1;
    }
}

#[derive(Debug, Deserialize)]
struct ModelsResponse {
    data: Vec<ModelData>,
}

#[derive(Debug, Deserialize)]
struct ModelData {
    id: String,
}

#[derive(Debug, Serialize)]
pub struct ScanResult {
    pub success: bool,
    pub models: Vec<String>,
    pub error: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct BasicResult {
    pub success: bool,
    pub message: String,
    pub config_path: Option<String>,
    pub provider_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProviderInfo {
    pub id: String,
    pub npm: String,
    pub display_name: String,
    pub base_url: String,
    pub api_key_masked: String,
    pub api_key_full: String,
    pub models: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct LoadProjectResult {
    pub success: bool,
    pub project_dir: String,
    pub config_path: String,
    pub exists: bool,
    pub parsed_json: serde_json::Value,
    pub providers: Vec<ProviderInfo>,
    pub error: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct ListProvidersResult {
    pub success: bool,
    pub providers: Vec<ProviderInfo>,
    pub error: Option<String>,
}

fn list_providers_from_config(config: &serde_json::Value) -> Vec<ProviderInfo> {
    let mut providers = Vec::new();
    let Some(provider_obj) = config.get("provider").and_then(|v| v.as_object()) else {
        return providers;
    };

    for (id, value) in provider_obj {
        let Some(node) = value.as_object() else {
            continue;
        };

        let npm = node
            .get("npm")
            .and_then(|v| v.as_str())
            .unwrap_or("@ai-sdk/openai-compatible")
            .to_string();

        let display_name = node
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or(id)
            .to_string();

        let base_url = node
            .get("options")
            .and_then(|v| v.as_object())
            .and_then(|v| v.get("baseURL"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();

        let api_key_full = node
            .get("options")
            .and_then(|v| v.as_object())
            .and_then(|v| v.get("apiKey"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();

        let api_key_masked = if api_key_full.len() > 8 {
            format!(
                "{}...{}",
                &api_key_full[..4],
                &api_key_full[api_key_full.len() - 4..]
            )
        } else if api_key_full.is_empty() {
            "未设置".to_string()
        } else {
            "***".to_string()
        };

        let models = node
            .get("models")
            .and_then(|v| v.as_object())
            .map(|v| v.keys().cloned().collect::<Vec<_>>())
            .unwrap_or_default();

        providers.push(ProviderInfo {
            id: id.to_string(),
            npm,
            display_name,
            base_url,
            api_key_masked,
            api_key_full,
            models,
        });
    }

    providers
}

fn build_provider_value(provider_name: &str, base_url: &str, api_key: &str, models: &[String]) -> serde_json::Value {
    let mut models_obj = serde_json::Map::new();
    for model in models {
        models_obj.insert(model.clone(), serde_json::json!({ "name": model }));
    }

    serde_json::json!({
        "npm": "@ai-sdk/openai-compatible",
        "name": provider_name,
        "options": {
            "baseURL": normalize_base_url(base_url),
            "apiKey": api_key
        },
        "models": models_obj
    })
}

fn project_config_path(project_dir: &str) -> PathBuf {
    PathBuf::from(project_dir).join("opencode.json")
}

fn load_project_internal(project_dir: &str) -> Result<LoadProjectResult, String> {
    let config_path = project_config_path(project_dir);
    let exists = config_path.exists();
    let mut config = read_config_value(&config_path)?;
    ensure_config_shape(&mut config);
    let providers = list_providers_from_config(&config);

    Ok(LoadProjectResult {
        success: true,
        project_dir: project_dir.to_string(),
        config_path: config_path.to_string_lossy().to_string(),
        exists,
        parsed_json: config,
        providers,
        error: None,
    })
}

#[tauri::command]
fn pick_project_directory() -> Option<String> {
    rfd::FileDialog::new()
        .pick_folder()
        .map(|path| path.to_string_lossy().to_string())
}

#[tauri::command]
fn pick_config_file() -> Option<String> {
    rfd::FileDialog::new()
        .add_filter("OpenCode Config", &["json", "jsonc"])
        .pick_file()
        .map(|path| path.to_string_lossy().to_string())
}

#[tauri::command]
fn load_project_config(project_dir: String) -> LoadProjectResult {
    match load_project_internal(&project_dir) {
        Ok(result) => result,
        Err(error) => LoadProjectResult {
            success: false,
            project_dir,
            config_path: String::new(),
            exists: false,
            parsed_json: default_config(),
            providers: vec![],
            error: Some(error),
        },
    }
}

#[tauri::command]
fn list_providers_by_config(config_path: String) -> ListProvidersResult {
    let path = PathBuf::from(&config_path);
    match read_config_value(&path) {
        Ok(mut config) => {
            ensure_config_shape(&mut config);
            ListProvidersResult {
                success: true,
                providers: list_providers_from_config(&config),
                error: None,
            }
        }
        Err(error) => ListProvidersResult {
            success: false,
            providers: vec![],
            error: Some(error),
        },
    }
}

#[tauri::command]
async fn scan_models(base_url: String, api_key: String) -> ScanResult {
    let normalized = normalize_base_url(&base_url);
    let url = format!("{normalized}/models");

    let client = reqwest::Client::new();
    let response = match client
        .get(&url)
        .header("Authorization", format!("Bearer {api_key}"))
        .send()
        .await
    {
        Ok(resp) => resp,
        Err(error) => {
            return ScanResult {
                success: false,
                models: vec![],
                error: Some(format!("请求失败: {error}")),
            }
        }
    };

    let status = response.status();
    if !status.is_success() {
        let text = response.text().await.unwrap_or_default();
        return ScanResult {
            success: false,
            models: vec![],
            error: Some(format!("HTTP {status}: {text}")),
        };
    }

    let parsed: ModelsResponse = match response.json().await {
        Ok(models) => models,
        Err(error) => {
            return ScanResult {
                success: false,
                models: vec![],
                error: Some(format!("解析失败: {error}")),
            }
        }
    };

    ScanResult {
        success: true,
        models: parsed.data.into_iter().map(|item| item.id).collect(),
        error: None,
    }
}

#[tauri::command]
fn write_provider_to_project(
    project_dir: String,
    provider_id: String,
    provider_name: String,
    base_url: String,
    api_key: String,
    models: Vec<String>,
    conflict_mode: String,
) -> BasicResult {
    let config_path = project_config_path(&project_dir);
    let mut config = match read_config_value(&config_path) {
        Ok(value) => value,
        Err(error) => {
            return BasicResult {
                success: false,
                message: format!("读取配置失败: {error}"),
                config_path: Some(config_path.to_string_lossy().to_string()),
                provider_id: None,
            }
        }
    };
    ensure_config_shape(&mut config);

    let provider_obj = config
        .get_mut("provider")
        .and_then(|v| v.as_object_mut())
        .unwrap();

    let target_id = if conflict_mode == "suffix" {
        generate_suffixed_id(provider_obj, &provider_id)
    } else {
        provider_id.clone()
    };

    provider_obj.insert(
        target_id.clone(),
        build_provider_value(&provider_name, &base_url, &api_key, &models),
    );

    if let Err(error) = write_config_value(&config_path, &config) {
        return BasicResult {
            success: false,
            message: format!("写入配置失败: {error}"),
            config_path: Some(config_path.to_string_lossy().to_string()),
            provider_id: None,
        };
    }

    BasicResult {
        success: true,
        message: format!(
            "导入成功: Provider '{}'，模型 {} 个。请重启 OpenCode。",
            target_id,
            models.len()
        ),
        config_path: Some(config_path.to_string_lossy().to_string()),
        provider_id: Some(target_id),
    }
}

#[tauri::command]
fn save_config_content(config_path: String, content: String) -> BasicResult {
    let stripped = strip_json_comments(&content);
    if let Err(error) = serde_json::from_str::<serde_json::Value>(&stripped) {
        return BasicResult {
            success: false,
            message: format!("JSON 校验失败: {error}"),
            config_path: Some(config_path),
            provider_id: None,
        };
    }

    let path = PathBuf::from(&config_path);
    if let Some(parent) = path.parent() {
        if let Err(error) = fs::create_dir_all(parent) {
            return BasicResult {
                success: false,
                message: format!("创建目录失败: {error}"),
                config_path: Some(config_path),
                provider_id: None,
            };
        }
    }

    if let Err(error) = fs::write(&path, content) {
        return BasicResult {
            success: false,
            message: format!("写入失败: {error}"),
            config_path: Some(config_path),
            provider_id: None,
        };
    }

    BasicResult {
        success: true,
        message: "JSON 已写入配置文件，请重启 OpenCode。".to_string(),
        config_path: Some(path.to_string_lossy().to_string()),
        provider_id: None,
    }
}

#[tauri::command]
fn update_provider_in_config(
    config_path: String,
    provider_id: String,
    provider_name: String,
    base_url: String,
    api_key: String,
    models: Vec<String>,
) -> BasicResult {
    let path = PathBuf::from(&config_path);
    let mut config = match read_config_value(&path) {
        Ok(value) => value,
        Err(error) => {
            return BasicResult {
                success: false,
                message: format!("读取配置失败: {error}"),
                config_path: Some(config_path),
                provider_id: None,
            }
        }
    };
    ensure_config_shape(&mut config);

    if let Some(provider_obj) = config.get_mut("provider").and_then(|v| v.as_object_mut()) {
        provider_obj.insert(
            provider_id.clone(),
            build_provider_value(&provider_name, &base_url, &api_key, &models),
        );
    }

    if let Err(error) = write_config_value(&path, &config) {
        return BasicResult {
            success: false,
            message: format!("保存失败: {error}"),
            config_path: Some(config_path),
            provider_id: None,
        };
    }

    BasicResult {
        success: true,
        message: format!("Provider '{}' 已更新", provider_id),
        config_path: Some(path.to_string_lossy().to_string()),
        provider_id: Some(provider_id),
    }
}

#[tauri::command]
fn delete_provider_in_config(config_path: String, provider_id: String) -> BasicResult {
    let path = PathBuf::from(&config_path);
    let mut config = match read_config_value(&path) {
        Ok(value) => value,
        Err(error) => {
            return BasicResult {
                success: false,
                message: format!("读取配置失败: {error}"),
                config_path: Some(config_path),
                provider_id: None,
            }
        }
    };
    ensure_config_shape(&mut config);

    let mut found = false;
    if let Some(provider_obj) = config.get_mut("provider").and_then(|v| v.as_object_mut()) {
        if provider_obj.remove(&provider_id).is_some() {
            found = true;
        }
    }

    if !found {
        return BasicResult {
            success: false,
            message: "未找到指定 Provider".to_string(),
            config_path: Some(config_path),
            provider_id: None,
        };
    }

    if let Err(error) = write_config_value(&path, &config) {
        return BasicResult {
            success: false,
            message: format!("删除后保存失败: {error}"),
            config_path: Some(config_path),
            provider_id: None,
        };
    }

    BasicResult {
        success: true,
        message: format!("Provider '{}' 已删除", provider_id),
        config_path: Some(path.to_string_lossy().to_string()),
        provider_id: None,
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            pick_project_directory,
            pick_config_file,
            load_project_config,
            list_providers_by_config,
            scan_models,
            write_provider_to_project,
            save_config_content,
            update_provider_in_config,
            delete_provider_in_config
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
