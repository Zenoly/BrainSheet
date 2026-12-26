function parseBlock(block) {
  let event = null
  const dataLines = []
  for (const line of block.split(/\r?\n/)) {
    if (!line || line.startsWith(':')) continue
    if (line.startsWith('event:')) {
      event = line.slice(6).trim()
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).replace(/^ /, ''))
    }
  }
  if (!dataLines.length) return null
  return { event, data: dataLines.join('\n') }
}

export function parseSseText(text) {
  const events = []
  for (const block of String(text || '').split(/\r?\n\r?\n/)) {
    const parsed = parseBlock(block)
    if (parsed) events.push(parsed)
  }
  return events
}

export async function consumeSSE(response, onEvent) {
  if (!response.body || typeof response.body.getReader !== 'function') {
    for (const event of parseSseText(await response.text())) await onEvent(event)
    return
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  const drain = async complete => {
    const boundary = /\r?\n\r?\n/
    for (;;) {
      const match = boundary.exec(buffer)
      if (!match) break
      const block = buffer.slice(0, match.index)
      buffer = buffer.slice(match.index + match[0].length)
      const parsed = parseBlock(block)
      if (parsed) await onEvent(parsed)
    }
    if (complete && buffer.trim()) {
      const parsed = parseBlock(buffer)
      if (parsed) await onEvent(parsed)
      buffer = ''
    }
  }
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      await drain(false)
    }
    buffer += decoder.decode()
    await drain(true)
  } finally {
    reader.releaseLock()
  }
}
