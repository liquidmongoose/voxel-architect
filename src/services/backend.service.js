
export class BackendService {
  constructor(unlockKey, baseUrl = 'https://api.voxelarchitect.ai') {
    this.unlockKey = unlockKey;
    this.baseUrl = baseUrl.replace('localhost', '127.0.0.1');
    this.extraHeaders = parseExtraHeaders(process.env.EXTRA_API_HEADERS);
    console.error(`🚀 BackendService initialized with baseUrl: ${this.baseUrl}`);
  }

  async _request(path, method = 'GET', body = null) {
    const url = new URL(path, this.baseUrl);
    console.error(`📡 Sending ${method} request to: ${url.href}`);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 300000);

    try {
      const res = await fetch(url.href, {
        method,
        headers: {
          'X-Unlock-Key': this.unlockKey || '',
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          ...this.extraHeaders,
        },
        ...(body != null ? { body: JSON.stringify(body) } : {}),
        signal: controller.signal,
      });

      console.error(`📥 Received response from backend: ${res.status}`);
      const text = await res.text();

      let data;
      try { data = JSON.parse(text); } catch { data = text; }

      if (res.status >= 400) {
        const err = new Error(data?.error || `Backend returned ${res.status}: ${text.substring(0, 100)}`);
        err.status = res.status;
        throw err;
      }
      return data;
    } catch (err) {
      if (err.name === 'AbortError') throw new Error('Backend request timed out after 5 minutes', { cause: err });
      const detail = err.cause?.message || err.cause?.code || err.message;
      console.error(`❌ Request error: ${detail}`);
      throw new Error(detail, { cause: err });
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async generateStyle(theme, locked = false) {
    console.error(`🧠 Calling Backend to generate style for: ${theme} (locked: ${locked})`);
    const data = await this._request('/v1/style', 'POST', { theme, locked });
    return data.style;
  }

  async generateConcept(prompt, styleContext, history = null, image = null, imageType = null, onStatus = null, maxOutputTokens = null) {
    console.error(`🧠 [BackendService] Calling generateConcept (SSE)`);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 300000);

    try {
      const response = await fetch(`${this.baseUrl}/v1/concept`, {
        method: 'POST',
        headers: {
          'X-Unlock-Key': this.unlockKey || '',
          'Content-Type': 'application/json',
          ...this.extraHeaders,
        },
        body: JSON.stringify({ prompt, styleContext, history, image, imageType, maxOutputTokens }),
        signal: controller.signal,
      });

      console.error(`📥 Backend response: ${response.status}`);

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || `Backend returned ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop(); // hold incomplete line for next chunk

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          let event;
          try { event = JSON.parse(line.slice(6)); } catch { continue; }

          if (event.type === 'STATUS') {
            onStatus?.(event.message);
          } else if (event.type === 'RESULT') {
            return { imageBytes: event.imageBytes, text: event.text || null };
          } else if (event.type === 'ERROR') {
            throw new Error(event.message);
          }
        }
      }

      throw new Error('Stream ended without a result');
    } catch (err) {
      if (err.name === 'AbortError') throw new Error('Backend request timed out after 5 minutes', { cause: err });
      throw err;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async getUsage() {
    console.error('📊 Requesting usage from backend...');
    return await this._request('/v1/usage');
  }
}

function parseExtraHeaders(raw) {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
  } catch { /* invalid JSON — fall through to empty object */ }
  return {};
}
