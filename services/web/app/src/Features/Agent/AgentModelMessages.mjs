function normalizeUserContent(content) {
  if (!Array.isArray(content)) {
    return content
  }

  return content.map(part => {
    if (part?.type === 'input_text') {
      return { type: 'text', text: part.text }
    }
    if (part?.type === 'input_image') {
      return { type: 'image', image: part.image_url }
    }
    return part
  })
}

export function normalizeAgentMessages(messages) {
  return messages.map(message => {
    if (message?.role === 'user') {
      return { ...message, content: normalizeUserContent(message.content) }
    }

    if (message?.role === 'assistant') {
      const { phase: _phase, ...modelMessage } = message
      return modelMessage
    }

    if (message?.role === 'system') {
      return message
    }

    return message
  })
}

export default {
  normalizeAgentMessages,
}
