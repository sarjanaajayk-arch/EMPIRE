import { GoogleGenAI } from '@google/genai';
import {
  AiQuickHireBriefResponseSchema,
  PREDEFINED_QUICK_HIRE_SKILLS,
  type AiQuickHireBriefResponse,
} from '../../src/shared/validation.ts';
import { resolveModelConfig, type AiTaskTier } from './config.ts';

let cachedClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
  }
  return cachedClient;
}

export interface QuickHireBriefInput {
  salonName: string;
  salonServices: string[];
  ownerPrompt: string;
  currentRadiusKm: number;
  shiftStart: string;
  shiftEnd: string;
  tier?: AiTaskTier;
}

const BRIEF_JSON_SCHEMA = {
  type: 'object',
  properties: {
    recommendedSkills: {
      type: 'array',
      items: { type: 'string' },
      description: 'Concise salon barber/stylist skills needed (1 to 8 items).',
    },
    suggestedRadiusKm: {
      type: 'integer',
      description: 'Recommended search radius between 1 and 10 km.',
    },
    suggestedMinExperienceYears: {
      type: 'integer',
      description: 'Recommended minimum years of salon experience (0 to 20).',
    },
    suggestedShiftStart: {
      type: 'string',
      description: '24-hour HH:MM shift start time.',
    },
    suggestedShiftEnd: {
      type: 'string',
      description: '24-hour HH:MM shift end time.',
    },
    summary: {
      type: 'string',
      description: 'One concise professional Quick Hire requirement summary for candidates (max 240 chars).',
    },
    screeningTips: {
      type: 'array',
      items: { type: 'string' },
      description: '1 to 4 quick screening questions the salon owner can ask on a call.',
    },
  },
  required: [
    'recommendedSkills',
    'suggestedRadiusKm',
    'suggestedMinExperienceYears',
    'suggestedShiftStart',
    'suggestedShiftEnd',
    'summary',
    'screeningTips',
  ],
};

/**
 * Centralized AI orchestrator for owner Quick Hire workflows.
 * Uses Gemini Interactions API with strict JSON schema output and Zod validation.
 */
export async function generateQuickHireBrief(
  input: QuickHireBriefInput,
): Promise<{ brief: AiQuickHireBriefResponse; model: string }> {
  const ai = getGeminiClient();
  const modelConfig = resolveModelConfig(input.tier ?? 'fast');

  const prompt = [
    `Salon name: ${input.salonName}`,
    `Salon active services: ${input.salonServices.length > 0 ? input.salonServices.join(', ') : 'General grooming & salon services'}`,
    `Current radius preference: ${input.currentRadiusKm} km`,
    `Current shift window: ${input.shiftStart} to ${input.shiftEnd}`,
    `Standard platform skills: ${PREDEFINED_QUICK_HIRE_SKILLS.join(', ')}`,
    `Owner need: ${input.ownerPrompt}`,
    'Return a structured Quick Hire temporary staffing brief tailored strictly for this salon owner. Prefer standard skill labels where they fit.',
  ].join('\n');

  const interaction = await ai.interactions.create({
    model: modelConfig.model,
    system_instruction:
      'You are a salon staffing operations specialist helping a salon owner structure a fast, accurate temporary Quick Hire post. Keep summaries crisp, direct, and grounded in the owner input. Never invent salaries, fake worker names, or guarantees.',
    input: prompt,
    store: false,
    generation_config: {
      thinking_level: modelConfig.thinkingLevel,
    },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: BRIEF_JSON_SCHEMA,
    },
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('AI_EMPTY_RESPONSE');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('AI_INVALID_JSON');
  }

  const validated = AiQuickHireBriefResponseSchema.safeParse(parsed);
  if (!validated.success) {
    throw new Error('AI_SCHEMA_VALIDATION_FAILED');
  }

  return {
    brief: validated.data,
    model: modelConfig.model,
  };
}
