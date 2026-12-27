import {
  AiQuickHireBriefResponseSchema,
  type AiQuickHireBriefResponse,
} from '../shared/validation';

export interface RequestQuickHireBriefParams {
  salonName: string;
  salonServices: string[];
  ownerPrompt: string;
  currentRadiusKm: number;
  shiftStart: string;
  shiftEnd: string;
}

export interface QuickHireBriefResult {
  brief: AiQuickHireBriefResponse;
  model: string;
}

/**
 * Client service calling the centralized server-side AI orchestrator.
 * Never embeds API keys or calls Gemini directly from the browser.
 */
export async function requestQuickHireBrief(
  params: RequestQuickHireBriefParams,
): Promise<QuickHireBriefResult> {
  const response = await fetch('/api/ai/quick-hire-brief', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error('Unexpected response from AI service. Please try again.');
  }

  if (!response.ok) {
    const errMsg =
      typeof payload === 'object' && payload !== null && 'error' in payload && typeof (payload as { error: unknown }).error === 'string'
        ? (payload as { error: string }).error
        : 'Unable to generate Quick Hire recommendations right now.';
    throw new Error(errMsg);
  }

  const data = payload as { brief?: unknown; model?: unknown };
  const validated = AiQuickHireBriefResponseSchema.safeParse(data.brief);
  if (!validated.success) {
    throw new Error('AI response could not be validated. Please try again.');
  }

  return {
    brief: validated.data,
    model: typeof data.model === 'string' ? data.model : 'gemini',
  };
}
