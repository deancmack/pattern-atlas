export async function readResult(response: Response) {
  if (response.ok) return response.json()
  const data = await response.json().catch(() => null)
  throw new Error(data?.error || `Request failed (HTTP ${response.status})`)
}
