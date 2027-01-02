/*
  Asks Claude which funders might fund a project someone described on /funding
  (the question and the reading of its answer: project-match.ts). Server only:
  it needs ANTHROPIC_API_KEY.
*/

import Anthropic from '@anthropic-ai/sdk'
import type { Attachment } from '@/lib/assistant/attachments'
import { DEFAULT_MODEL_ID, outputConfig } from '@/lib/assistant/models'
import type { Funder } from '@/lib/data/funding'
import {
  MATCH_SCHEMA,
  matchInstructions,
  matchQuestion,
  readMatches,
} from './project-match'

const MODEL = DEFAULT_MODEL_ID

/** The ids of the funders that might fund the project, best first; none when
 *  nothing does. */
export async function askProjectMatch(
  project: string,
  document: Attachment | undefined,
  funders: Funder[],
  signal: AbortSignal
): Promise<string[]> {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error('ANTHROPIC_API_KEY is not configured')
  }
  const client = new Anthropic({
    apiKey: process.env.ANTHROPIC_API_KEY,
    maxRetries: 1,
  })
  const response = await client.messages.create(
    {
      model: MODEL,
      max_tokens: 16000,
      system: [
        {
          type: 'text',
          text: matchInstructions(funders),
          cache_control: { type: 'ephemeral' },
        },
      ],
      output_config: {
        // Medium kept one more of the 42 test grants than low, as fast; Sonnet on
        // high matched it but took over twice as long.
        ...outputConfig(MODEL, 'medium'),
        format: { type: 'json_schema', schema: MATCH_SCHEMA },
      },
      messages: [{ role: 'user', content: matchQuestion(project, document) }],
    },
    { signal }
  )
  // A refusal, the token limit, or an answer that never matched the schema
  // (which Opus 5.6 reports as its own stop reason) is no answer.
  if (response.stop_reason !== 'end_turn') {
    throw new Error(`Claude stopped early (${response.stop_reason})`)
  }
  const text = response.content
    .filter(b => b.type === 'text')
    .map(b => b.text)
    .join('')
  return readMatches(text, funders)
}
