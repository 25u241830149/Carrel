import type { InputModality, ModelCapability, ModelPreset, Protocol, ProviderPreset } from '../../types'

/**
 * Bundled fallback model list for CommandCode (from GCMP, MIT), since
 * @cherrystudio/provider-registry 0.10.4 registers the endpoint without
 * static overrides. Remote models.dev + `/models` refresh supersede this list
 * once fetched.
 */

function preset (value: {
  id: string
  name: string
  protocol: Protocol
  baseUrl: string
  modelsDevId?: string
  models: Array<{
    id: string
    name: string
    apiModelId?: string
    contextWindow?: number
    input?: InputModality[]
    capabilities?: ModelCapability[]
  }>
}): ProviderPreset {
  return { auth: ['api-key'], modelList: 'api', ...value }
}

const COMMANDCODE_MODELS: ModelPreset[] = [
  { id: 'deepseek/deepseek-v4-pro', name: 'DeepSeek V4 Pro', apiModelId: 'deepseek/deepseek-v4-pro', contextWindow: 1000000, capabilities: ['tools', 'reasoning'] },
  { id: 'deepseek/deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash', apiModelId: 'deepseek/deepseek-v4.1-flash', contextWindow: 1000000, input: ['text', 'image'], capabilities: ['tools', 'reasoning'] },
  { id: 'gpt-6-luna', name: 'GPT-6 Luna', contextWindow: 400000, input: ['text', 'image'], capabilities: ['tools', 'reasoning'] },
  { id: 'google/gemini-3.8-flash', name: 'Gemini 3.8 Flash', apiModelId: 'google/gemini-3.8-flash', contextWindow: 1000000, input: ['text', 'image'], capabilities: ['tools', 'reasoning'] },
  { id: 'xai/grok-4.7', name: 'Grok 4.7', apiModelId: 'xai/grok-4.7', contextWindow: 500000, input: ['text', 'image'], capabilities: ['tools', 'reasoning'] },
  { id: 'zai-org/GLM-5.3', name: 'GLM-5.3', apiModelId: 'zai-org/GLM-5.3', contextWindow: 1000000, capabilities: ['tools', 'reasoning'] },
  { id: 'moonshotai/Kimi-K3.1-Pro', name: 'Kimi K3.1 Pro', apiModelId: 'moonshotai/Kimi-K3.1-Pro', contextWindow: 1000000, input: ['text', 'image'], capabilities: ['tools', 'reasoning'] },
  { id: 'Qwen/Qwen3.8-Max', name: 'Qwen 3.8 Max', apiModelId: 'Qwen/Qwen3.8-Max', contextWindow: 1000000, input: ['text', 'image'], capabilities: ['tools', 'reasoning'] },
  { id: 'minimax/minimax-m3.1-flash', name: 'MiniMax M3.1 Flash', apiModelId: 'minimax/minimax-m3.1-flash', contextWindow: 1000000, input: ['text', 'image'], capabilities: ['tools'] },
  { id: 'xiaomi/mimo-v2.6-pro', name: 'MiMo V2.6 Pro', apiModelId: 'xiaomi/mimo-v2.6-pro', contextWindow: 1000000, input: ['text', 'image'], capabilities: ['tools'] },
  { id: 'stepfun/Step-5-Preview', name: 'Step-5 Preview', apiModelId: 'stepfun/Step-5-Preview', contextWindow: 1000000, input: ['text', 'image'], capabilities: ['tools', 'reasoning'] },
  { id: 'mistral/mistral-large-4', name: 'Mistral Large 4', apiModelId: 'mistral/mistral-large-4', contextWindow: 512000, input: ['text', 'image'], capabilities: ['tools'] },
  { id: 'tencent/hy4-preview', name: 'Tencent Hy4 Preview', apiModelId: 'tencent/hy4-preview', contextWindow: 1000000, capabilities: ['tools', 'reasoning'] },
  { id: 'deepseek/deepseek-v4.1-flash-fast', name: 'DeepSeek V4.1 Flash Fast', apiModelId: 'deepseek/deepseek-v4.1-flash-fast', contextWindow: 1000000, input: ['text', 'image'], capabilities: ['tools', 'reasoning'] },
  { id: 'deepseek/deepseek-v4-flash', name: 'DeepSeek V4 Flash', apiModelId: 'deepseek/deepseek-v4-flash', contextWindow: 1000000, capabilities: ['tools', 'reasoning'] },
  { id: 'google/gemini-3.7-flash', name: 'Gemini 3.7 Flash', apiModelId: 'google/gemini-3.7-flash', contextWindow: 1000000, input: ['text', 'image'], capabilities: ['tools', 'reasoning'] },
  { id: 'gpt-5.6-sol', name: 'GPT-5.6 Sol', contextWindow: 400000, input: ['text', 'image'], capabilities: ['tools', 'reasoning'] },
  { id: 'gpt-5.6-luna', name: 'GPT-5.6 Luna', contextWindow: 400000, input: ['text', 'image'], capabilities: ['tools', 'reasoning'] },
  { id: 'xai/grok-4.6', name: 'Grok 4.6', apiModelId: 'xai/grok-4.6', contextWindow: 500000, input: ['text', 'image'], capabilities: ['tools', 'reasoning'] },
  { id: 'xai/grok-4.5', name: 'Grok 4.5', apiModelId: 'xai/grok-4.5', contextWindow: 500000, input: ['text', 'image'], capabilities: ['tools', 'reasoning'] },
  { id: 'z-ai/glm-5.3-flash', name: 'GLM-5.3 Flash', apiModelId: 'z-ai/glm-5.3-flash', contextWindow: 1000000, input: ['text', 'image'], capabilities: ['tools', 'reasoning'] },
  { id: 'zai-org/GLM-5.2', name: 'GLM-5.2', apiModelId: 'zai-org/GLM-5.2', contextWindow: 1000000, capabilities: ['tools', 'reasoning'] },
  { id: 'moonshotai/Kimi-K3', name: 'Kimi K3', apiModelId: 'moonshotai/Kimi-K3', contextWindow: 1000000, input: ['text', 'image'], capabilities: ['tools'] },
  { id: 'moonshotai/Kimi-K2.7-Code', name: 'Kimi K2.7 Code', apiModelId: 'moonshotai/Kimi-K2.7-Code', contextWindow: 224000, input: ['text', 'image'], capabilities: ['tools'] },
  { id: 'MiniMaxAI/MiniMax-M3', name: 'MiniMax M3', apiModelId: 'MiniMaxAI/MiniMax-M3', contextWindow: 1000000, input: ['text', 'image'], capabilities: ['tools'] },
  { id: 'Qwen/Qwen3.8-Flash', name: 'Qwen 3.8 Flash', apiModelId: 'Qwen/Qwen3.8-Flash', contextWindow: 1000000, input: ['text', 'image'], capabilities: ['tools', 'reasoning'] },
  { id: 'Qwen/Qwen3.8-Max-Prime', name: 'Qwen 3.8 Max Prime', apiModelId: 'Qwen/Qwen3.8-Max-Prime', contextWindow: 1000000, input: ['text', 'image'], capabilities: ['tools', 'reasoning'] },
  { id: 'xiaomi/mimo-v2.6-flash', name: 'MiMo V2.6 Flash', apiModelId: 'xiaomi/mimo-v2.6-flash', contextWindow: 1000000, input: ['text', 'image'], capabilities: ['tools'] },
  { id: 'meituan/LongCat-2.0', name: 'LongCat 2.0', apiModelId: 'meituan/LongCat-2.0', contextWindow: 1000000, capabilities: ['tools'] }
]

export const GCMP_PRESETS: ProviderPreset[] = [
  preset({
    id: 'commandcode',
    name: 'CommandCode',
    protocol: 'openai-chat',
    baseUrl: 'https://api.commandcode.ai/provider/v1',
    modelsDevId: 'commandcode',
    models: COMMANDCODE_MODELS
  })
]
