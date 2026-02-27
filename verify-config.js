// 验证 OpenCode 配置文件格式的脚本
const fs = require('fs');
const path = require('path');
const os = require('os');

function getConfigPath() {
  if (process.platform === 'win32') {
    return path.join(process.env.APPDATA, 'opencode', 'opencode.json');
  } else {
    return path.join(os.homedir(), '.config', 'opencode', 'opencode.json');
  }
}

function validateModelConfig(modelName, modelConfig) {
  const errors = [];
  
  if (!modelConfig.name) {
    errors.push(`模型 "${modelName}" 缺少 "name" 字段`);
  }
  
  if (!modelConfig.limit) {
    errors.push(`模型 "${modelName}" 缺少 "limit" 字段`);
  } else {
    if (!modelConfig.limit.context) {
      errors.push(`模型 "${modelName}" 的 limit 缺少 "context" 字段`);
    }
    if (!modelConfig.limit.output) {
      errors.push(`模型 "${modelName}" 的 limit 缺少 "output" 字段`);
    }
  }
  
  return errors;
}

function validateProviderConfig(providerName, providerConfig) {
  const errors = [];
  
  if (!providerConfig.npm) {
    errors.push(`提供商 "${providerName}" 缺少 "npm" 字段`);
  }
  
  if (!providerConfig.name) {
    errors.push(`提供商 "${providerName}" 缺少 "name" 字段`);
  }
  
  if (!providerConfig.options) {
    errors.push(`提供商 "${providerName}" 缺少 "options" 字段`);
  } else {
    if (!providerConfig.options.baseURL) {
      errors.push(`提供商 "${providerName}" 的 options 缺少 "baseURL" 字段`);
    }
    if (!providerConfig.options.apiKey) {
      errors.push(`提供商 "${providerName}" 的 options 缺少 "apiKey" 字段`);
    }
  }
  
  if (!providerConfig.models) {
    errors.push(`提供商 "${providerName}" 缺少 "models" 字段`);
  } else if (typeof providerConfig.models === 'object') {
    for (const [modelName, modelConfig] of Object.entries(providerConfig.models)) {
      errors.push(...validateModelConfig(modelName, modelConfig));
    }
  }
  
  return errors;
}

function validateConfig() {
  const configPath = getConfigPath();
  
  console.log(`检查配置文件: ${configPath}\n`);
  
  if (!fs.existsSync(configPath)) {
    console.log('❌ 配置文件不存在');
    return;
  }
  
  let config;
  try {
    const content = fs.readFileSync(configPath, 'utf-8');
    config = JSON.parse(content);
  } catch (error) {
    console.log('❌ 配置文件格式错误:', error.message);
    return;
  }
  
  console.log('✅ JSON 格式正确\n');
  
  if (!config.provider) {
    console.log('⚠️  配置文件中没有 "provider" 字段');
    return;
  }
  
  const allErrors = [];
  
  for (const [providerName, providerConfig] of Object.entries(config.provider)) {
    console.log(`检查提供商: ${providerName}`);
    const errors = validateProviderConfig(providerName, providerConfig);
    
    if (errors.length === 0) {
      const modelCount = Object.keys(providerConfig.models || {}).length;
      console.log(`  ✅ 配置正确 (${modelCount} 个模型)`);
    } else {
      console.log(`  ❌ 发现 ${errors.length} 个问题:`);
      errors.forEach(err => console.log(`     - ${err}`));
      allErrors.push(...errors);
    }
    console.log();
  }
  
  if (allErrors.length === 0) {
    console.log('🎉 所有配置都正确！');
  } else {
    console.log(`\n⚠️  总共发现 ${allErrors.length} 个问题需要修复`);
  }
}

validateConfig();
