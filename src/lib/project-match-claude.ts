/*
  Asks Claude which funders fit a project someone described on /funding (the
  question and the reading of its answer: project-match.ts). Server only: it
  needs ANTHROPIC_API_KEY.
*/

import Anthropic from '@anthropic-ai/sdk'
import type { Attachment } from '@/lib/assistant/attachments'
import { DEFAULT_MODEL_ID, outputConfig } from '@/lib/assistant/models'
import type { Funder } from '@/lib/data/funding'
import type { FindGrants } from './past-grants'
import {
  MATCH_SCHEMA,
  grantsToOffer,
  matchInstructions,
  matchQuestion,
  readMatches,
  type ProjectMatch,
} from './project-match'

// The chatbot's model at low effort. Tried on nine descriptions against
// Sonnet 5.5 and Haiku 5.5 (28 December 2026): it took about 7 seconds to
// Sonnet's 3, but found more of the similar grants and kept to grants that
// were really alike. Haiku was slower than both.
const MODEL = DEFAULT_MODEL_ID

/** The funders that fit the project, best first; none when nothing does. */
export async function askProjectMatch(
  project: string,
  document: Attachment | undefined,
  funders: Funder[],
  find: FindGrants,
  signal: AbortSignal
): Promise<ProjectMatch[]> {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error('ANTHROPIC_API_KEY is not configured')
  }
  const client = new Anthropic({
    apiKey: process.env.ANTHROPIC_API_KEY,
    maxRetries: 1,
  })
  const offered = grantsToOffer(project, document, funders, find)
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
        ...outputConfig(MODEL, 'low'),
        format: { type: 'json_schema', schema: MATCH_SCHEMA },
      },
      messages: [
        {
          role: 'user',
          content: matchQuestion(project, document, funders, offered),
        },
      ],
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
  return readMatches(text, funders, offered)
}
