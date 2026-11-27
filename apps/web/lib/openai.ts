type TextRequest = {
  system: string
  messages: { role: 'user'; content: string }[]
  max_tokens: number
}

export async function generateText({ system, messages, max_tokens }: TextRequest): Promise<string> {
  const key = process.env.OPENAI_API_KEY
  if (!key) throw new Error('Missing OPENAI_API_KEY')
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'gpt-5.4-mini-2026-03-17',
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
