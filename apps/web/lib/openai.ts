import type { NextApiHandler } from 'next'
import { supabaseAdmin } from './supabase'

type TextRequest = {
  system: string
  messages: { role: 'user'; content: string }[]
  max_tokens: number
}

export async function generateText({ system, messages, max_tokens }: TextRequest): Promise<string> {
  const key = process.env.OPENAI_API_KEY
  if (!key) throw new Error('Missing OPENAI_API_KEY')
  // The UTF-8 byte count bounds input tokens for this text-only, two-role request.
  // Reserve at standard uncached GPT-5.4 prices in millionths of a dollar.
  const inputBytes = Buffer.byteLength(system) + messages.reduce((n, m) => n + Buffer.byteLength(m.content), 0)
  const reserve = Math.ceil((inputBytes + 128) * 2.5 + max_tokens * 15)
  const { data: admitted, error } = await supabaseAdmin.rpc('atlas_reserve_web_call', { amount: reserve })
  if (error) throw new Error('Usage control unavailable')
  if (!admitted) throw new WebUsageLimitError()
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'gpt-5.4-2026-03-05',
      reasoning_effort: 'none',
      store: false,
      max_completion_tokens: max_tokens,
      messages: [{ role: 'system', content: system }, ...messages],
    }),
  })
  if (!response.ok) throw new Error(`OpenAI request failed (HTTP ${response.status})`)
  const result = await response.json()
  const text = result.choices?.[0]?.message?.content
  if (typeof text !== 'string' || !text.trim()) throw new Error('OpenAI returned no text')
  console.info('OpenAI usage', { requestId: response.headers.get('x-request-id'), model: result.model, usage: result.usage })
  return text
}

export class WebUsageLimitError extends Error {
  constructor() {
    super('The Atlas usage limit has been reached. Please try again later.')
  }
}

export function withUsageLimits(handler: NextApiHandler): NextApiHandler {
  return async (req, res) => {
    try {
      await handler(req, res)
    } catch (error) {
      if (error instanceof WebUsageLimitError) {
        return res.status(429).json({ error: error.message })
      }
      throw error
    }
  }
}
