import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reasoningProviderOptions } from '../electron/ai.mjs'
import { describeModel, PRESETS, supportsReasoning } from '../src/lib/providers.ts'

test('reasoningProviderOptions maps effort per protocol and omits auto', () => {
  assert.equal(reasoningProviderOptions({ protocol: 'openai-responses' }, 'auto'), undefined)
  assert.equal(reasoningProviderOptions({ protocol: 'openai-chat' }, undefined), undefined)

  assert.deepEqual(
    reasoningProviderOptions({ protocol: 'openai-responses' }, 'high'),
    { openai: { reasoningEffort: 'high' } }
  )
  assert.deepEqual(
    reasoningProviderOptions({ protocol: 'openai-chat' }, 'medium'),
    { carrel: { reasoningEffort: 'medium' } }
  )
  assert.deepEqual(
    reasoningProviderOptions({ protocol: 'anthropic-messages' }, 'low'),
    { anthropic: { thinking: { type: 'enabled', budgetTokens: 2048 }, effort: 'low' } }
  )
  assert.deepEqual(
    reasoningProviderOptions({ protocol: 'anthropic-messages' }, 'high'),
    { anthropic: { thinking: { type: 'enabled', budgetTokens: 12000 }, effort: 'high' } }
  )
  assert.deepEqual(
    reasoningProviderOptions({ protocol: 'google-generate-content' }, 'medium'),
    { google: { thinkingConfig: { thinkingLevel: 'medium', includeThoughts: true } } }
  )
  assert.equal(reasoningProviderOptions({ protocol: 'demo' }, 'high'), undefined)
})

test('supportsReasoning reflects catalog reasoning capability', () => {
  const deepseek = PRESETS.find((p) => p.id === 'deepseek')
  assert.ok(deepseek)
  const conn = {
    id: deepseek.id,
    presetId: deepseek.id,
    name: deepseek.name,
    protocol: deepseek.protocol,
    baseUrl: deepseek.baseUrl,
    authMethod: 'api-key',
    enabledModelIds: deepseek.models.map((m) => m.id)
  }
  const reasoningModel = describeModel(conn, deepseek.models[0].id)
  assert.equal(supportsReasoning(reasoningModel), true)
  assert.equal(supportsReasoning(undefined), false)
})
