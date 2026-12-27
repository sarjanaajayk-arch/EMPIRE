export type AiTaskTier = 'fast' | 'reasoning';

export interface AiModelConfig {
  provider: 'gemini';
  model: string;
  thinkingLevel: 'minimal' | 'low' | 'medium' | 'high';
}

/**
 * Centralized AI model abstraction.
 * Allows switching underlying models/providers without rewriting feature services.
 */
export const AI_MODEL_REGISTRY: Record<AiTaskTier, AiModelConfig> = {
  fast: {
    provider: 'gemini',
    model: 'gemini-helium',
    thinkingLevel: 'low',
  },
  reasoning: {
    provider: 'gemini',
    model: 'gemini-helium',
    thinkingLevel: 'medium',
  },
};

export function resolveModelConfig(tier: AiTaskTier = 'fast'): AiModelConfig {
  return AI_MODEL_REGISTRY[tier];
}
