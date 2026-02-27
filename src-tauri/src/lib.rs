use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

fn strip_json_comments(content: &str) -> String {
    let mut result = String::new();
    let mut chars = content.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '/' {
            if let Some(&next) = chars.peek() {
                if next == '/' {
                    while let Some(c) = chars.next() {
                        if c == '\n' {
                            result.push(c);
                            break;
                        }
                    }
                    continue;
                } else if next == '*' {
                    chars.next();
                    loop {
                        if let Some(c) = chars.next() {
                            if c == '*' {
                                if let Some(&'/') = chars.peek() {
                                    chars.next();
                                    break;
                                }
                            }
                        } else {
                            break;
                        }
                    }
                    continue;
                }
            }
        }
        result.push(c);
    }
    result
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModelInfo {
    pub id: String,
    pub selected: bool,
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
pub struct WriteResult {
    pub success: bool,
    pub message: String,
    pub config_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProviderInfo {
    pub name: String,
    pub npm: String,
    pub base_url: String,
    pub api_key: String,
    pub models: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct ListProvidersResult {
    pub success: bool,
    pub providers: Vec<ProviderInfo>,
    pub error: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct DeleteModelResult {
    pub success: bool,
    pub message: String,
}

fn get_opencode_config_path() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        // Windows: C:\Users\<username>\AppData\Roaming\opencode\opencode.jsonc
        let home = std::env::var("APPDATA").unwrap_or_else(|_| ".".to_string());
        PathBuf::from(home).join("opencode").join("opencode.jsonc")
    }
    #[cfg(not(target_os = "windows"))]
    {
        // Unix: ~/.config/opencode/opencode.jsonc
        dirs::config_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("opencode")
            .join("opencode.jsonc")
    }
}

fn read_config() -> serde_json::Value {
    let config_path = get_opencode_config_path();
    
    if config_path.exists() {
        match fs::read_to_string(&config_path) {
            Ok(content) => {
                let clean_content = strip_json_comments(&content);
                
                match serde_json::from_str::<serde_json::Value>(&clean_content) {
                    Ok(config) => {
                        return config;
                    }
                    Err(_e) => {}
                }
            }
            Err(_e) => {}
        }
    }
    serde_json::json!({})
}

fn save_config(config: &serde_json::Value) -> Result<(), String> {
    let config_path = get_opencode_config_path();
    if let Some(parent) = config_path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let content = serde_json::to_string_pretty(config).map_err(|e| e.to_string())?;
    fs::write(&config_path, content).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
async fn scan_models(base_url: String, api_key: String) -> ScanResult {
    let url = format!(
        "{}/v1/models",
        base_url.trim_end_matches('/').trim_end_matches("/v1")
    );

    let client = reqwest::Client::new();
    let response = match client
        .get(&url)
        .header("Authorization", format!("Bearer {}", api_key))
        .send()
        .await
    {
        Ok(r) => r,
        Err(e) => {
            return ScanResult {
                success: false,
                models: vec![],
                error: Some(format!("请求失败: {}", e)),
            }
        }
    };

    let status = response.status();
    if !status.is_success() {
        let error_text = response.text().await.unwrap_or_default();
        return ScanResult {
            success: false,
            models: vec![],
            error: Some(format!("HTTP {}: {}", status, error_text)),
        };
    }

    let models_response: ModelsResponse = match response.json().await {
        Ok(m) => m,
        Err(e) => {
            return ScanResult {
                success: false,
                models: vec![],
                error: Some(format!("解析响应失败: {}", e)),
            }
        }
    };

    let models: Vec<String> = models_response.data.into_iter().map(|m| m.id).collect();

    ScanResult {
        success: true,
        models,
        error: None,
    }
}

#[tauri::command]
fn write_provider(
    provider_name: String,
    base_url: String,
    api_key: String,
    models: Vec<String>,
) -> WriteResult {
    let clean_base_url = base_url.trim_end_matches('/');
    let final_base_url = if clean_base_url.ends_with("/v1") {
        clean_base_url.to_string()
    } else {
        format!("{}/v1", clean_base_url)
    };

    // Build models object with correct structure
    let models_obj: serde_json::Map<String, serde_json::Value> = models
        .iter()
        .map(|model| {
            (model.clone(), serde_json::json!({
                "name": model,
                "limit": {
                    "context": 128000,
                    "output": 8192
                }
            }))
        })
        .collect();

    // Read existing config
    let mut config = read_config();
    if !config.is_object() {
        config = serde_json::json!({});
    }
    let obj = config.as_object_mut().unwrap();

    // Build provider config with correct structure (following OpenCode official format)
    let provider_config = if models_obj.is_empty() {
        serde_json::json!({
            "npm": "@ai-sdk/openai-compatible",
            "name": provider_name.clone(),
            "options": {
                "baseURL": final_base_url,
                "apiKey": api_key
            }
        })
    } else {
        serde_json::json!({
            "npm": "@ai-sdk/openai-compatible",
            "name": provider_name.clone(),
            "options": {
                "baseURL": final_base_url,
                "apiKey": api_key
            },
            "models": models_obj
        })
    };

    // Add/update provider in config
    if !obj.contains_key("provider") {
        obj.insert("provider".to_string(), serde_json::json!({}));
    }
    if let Some(provider_obj) = obj.get_mut("provider").and_then(|p| p.as_object_mut()) {
        provider_obj.insert(provider_name.clone(), provider_config);
    }

    if let Err(e) = save_config(&config) {
        return WriteResult {
            success: false,
            message: format!("保存 opencode.json 失败: {}", e),
            config_path: None,
        };
    }

    let message = if models.is_empty() {
        format!(
            "成功添加 Provider '{}'！\n请手动添加模型或使用扫描功能。",
            provider_name
        )
    } else {
        format!(
            "成功添加 Provider '{}' 和 {} 个模型！\n请重启 OpenCode 以加载配置。",
            provider_name,
            models.len()
        )
    };

    WriteResult {
        success: true,
        message,
        config_path: Some(get_opencode_config_path().to_string_lossy().to_string()),
    }
}

#[tauri::command]
fn get_config_path() -> String {
    format!(
        "opencode.jsonc: {}",
        get_opencode_config_path().to_string_lossy()
    )
}

#[tauri::command]
fn list_providers() -> ListProvidersResult {
    let config = read_config();
    
    eprintln!("[DEBUG] Config: {}", serde_json::to_string_pretty(&config).unwrap_or_default());
    
    let mut providers = Vec::new();

    if let Some(providers_obj) = config.get("provider").and_then(|p| p.as_object()) {
        eprintln!("[DEBUG] Found provider object with {} entries", providers_obj.len());
        
        for (name, provider_data) in providers_obj {
            eprintln!("[DEBUG] Processing provider: {}", name);
            
            if let Some(pd) = provider_data.as_object() {
                let npm = pd.get("npm")
                    .and_then(|v| v.as_str())
                    .unwrap_or("@ai-sdk/openai-compatible")
                    .to_string();
                
                let base_url = pd
                    .get("options")
                    .and_then(|o| o.as_object())
                    .and_then(|opts| opts.get("baseURL"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                
                let api_key = pd
                    .get("options")
                    .and_then(|o| o.as_object())
                    .and_then(|opts| opts.get("apiKey"))
                    .and_then(|v| v.as_str())
                    .map(|k| {
                        // Mask API key for display
                        if k.len() > 8 {
                            format!("{}...{}", &k[..4], &k[k.len()-4..])
                        } else {
                            "***".to_string()
                        }
                    })
                    .unwrap_or_else(|| "未设置".to_string());

                eprintln!("[DEBUG] Provider {} baseURL: {}, apiKey: {}", name, base_url, 
                    if api_key == "未设置" { "NO" } else { "YES" });

                // Get models from provider.models (new structure)
                let models: Vec<String> = pd
                    .get("models")
                    .and_then(|m| m.as_object())
                    .map(|models_obj| models_obj.keys().cloned().collect())
                    .unwrap_or_default();

                eprintln!("[DEBUG] Provider {} has {} models", name, models.len());

                providers.push(ProviderInfo {
                    name: name.clone(),
                    npm,
                    base_url,
                    api_key,
                    models,
                });
            }
        }
    } else {
        eprintln!("[DEBUG] No provider object found in config");
    }

    eprintln!("[DEBUG] Total providers found: {}", providers.len());

    ListProvidersResult {
        success: true,
        providers,
        error: None,
    }
}

#[tauri::command]
fn delete_provider(provider_name: String) -> DeleteModelResult {
    let config = read_config();
    let mut new_config = config;
    let mut found = false;

    if let Some(obj) = new_config.as_object_mut() {
        if let Some(providers) = obj.get_mut("provider") {
            if let Some(providers_obj) = providers.as_object_mut() {
                if providers_obj.remove(&provider_name).is_some() {
                    found = true;
                }
            }
        }
        
        if found {
            if let Err(e) = save_config(&new_config) {
                return DeleteModelResult {
                    success: false,
                    message: format!("保存 opencode.json 失败: {}", e),
                };
            }
        }
    }

    if found {
        DeleteModelResult {
            success: true,
            message: format!("已删除 Provider '{}' 及其所有模型", provider_name),
        }
    } else {
        DeleteModelResult {
            success: false,
            message: "未找到指定的 Provider".to_string(),
        }
    }
}

#[tauri::command]
fn delete_model(provider_name: String, model_name: String) -> DeleteModelResult {
    let config = read_config();
    let mut new_config = config;

    if let Some(obj) = new_config.as_object_mut() {
        if let Some(providers) = obj.get_mut("provider") {
            if let Some(providers_obj) = providers.as_object_mut() {
                if let Some(provider_data) = providers_obj.get_mut(&provider_name) {
                    if let Some(pd) = provider_data.as_object_mut() {
                        if let Some(models) = pd.get_mut("models") {
                            if let Some(models_obj) = models.as_object_mut() {
                                if models_obj.remove(&model_name).is_some() {
                                    if let Err(e) = save_config(&new_config) {
                                        return DeleteModelResult {
                                            success: false,
                                            message: format!("保存配置失败: {}", e),
                                        };
                                    }
                                    return DeleteModelResult {
                                        success: true,
                                        message: format!("已从 '{}' 中删除模型 '{}'", provider_name, model_name),
                                    };
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    DeleteModelResult {
        success: false,
        message: "未找到指定的模型".to_string(),
    }
}

#[tauri::command]
fn add_models_to_provider(
    provider_name: String,
    models: Vec<String>,
) -> WriteResult {
    let config = read_config();
    let mut new_config = config;

    if let Some(obj) = new_config.as_object_mut() {
        if let Some(providers) = obj.get_mut("provider") {
            if let Some(providers_obj) = providers.as_object_mut() {
                if let Some(provider_data) = providers_obj.get_mut(&provider_name) {
                    if let Some(pd) = provider_data.as_object_mut() {
                        // Ensure models object exists
                        if !pd.contains_key("models") {
                            pd.insert("models".to_string(), serde_json::json!({}));
                        }
                        
                        if let Some(models_obj) = pd.get_mut("models").and_then(|m| m.as_object_mut()) {
                            for model in &models {
                                models_obj.insert(
                                    model.clone(),
                                    serde_json::json!({
                                        "name": model,
                                        "limit": {
                                            "context": 128000,
                                            "output": 8192
                                        }
                                    })
                                );
                            }
                        }
                        
                        if let Err(e) = save_config(&new_config) {
                            return WriteResult {
                                success: false,
                                message: format!("保存配置失败: {}", e),
                                config_path: None,
                            };
                        }
                        
                        return WriteResult {
                            success: true,
                            message: format!("成功向 '{}' 添加 {} 个模型", provider_name, models.len()),
                            config_path: Some(get_opencode_config_path().to_string_lossy().to_string()),
                        };
                    }
                }
            }
        }
    }

    WriteResult {
        success: false,
        message: format!("未找到 Provider '{}'", provider_name),
        config_path: None,
    }
}

#[tauri::command]
fn debug_read_config() -> Result<String, String> {
    let config = read_config();
    serde_json::to_string_pretty(&config).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            scan_models,
            write_provider,
            get_config_path,
            list_providers,
            delete_provider,
            delete_model,
            add_models_to_provider,
            debug_read_config
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
