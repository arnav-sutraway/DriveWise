const API = '/api/v1/developer';

function csrfToken() {
  const match = document.cookie.match(/(?:^|; )csrftoken=([^;]*)/);
  return match ? decodeURIComponent(match[1]) : '';
}

export async function api(path, options = {}) {
  const method = options.method || 'GET';
  if (method !== 'GET') {
    await fetch(`${API}/csrf/`, { credentials: 'same-origin' }).catch(() => {});
  }
  const headers = new Headers(options.headers || {});
  if (!(options.body instanceof FormData)) headers.set('Accept', 'application/json');
  if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  if (method !== 'GET') headers.set('X-CSRFToken', csrfToken());
  const response = await fetch(`${API}${path}`, {
    credentials: 'same-origin',
    ...options,
    method,
    headers,
  });

  let payload;
  try {
    payload = await response.json();
  } catch {
    if (response.status === 404 && path.startsWith('/')) {
      throw new Error(
        'The Developer API is not available on the production backend yet. Deploy the latest backend code and run its database migrations.',
      );
    }
    const contentType = response.headers.get('content-type') || 'unknown content type';
    throw new Error(
      `The server returned HTTP ${response.status} with a non-JSON response (${contentType}). Check the backend error log for ${path}.`,
    );
  }

  if (!response.ok) {
    if (response.status === 404 && path.startsWith('/')) {
      throw new Error(
        'The Developer API is not available on the production backend yet. Deploy the latest backend code and run its database migrations.',
      );
    }
    throw new Error(payload.detail || `Request failed (HTTP ${response.status})`);
  }
  return payload;
}
