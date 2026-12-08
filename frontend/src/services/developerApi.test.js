import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from './developerApi.js';

describe('developer API errors', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reports the HTTP status when the server returns a non-JSON error page', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(
      '<html>Internal Server Error</html>',
      { status: 500, headers: { 'Content-Type': 'text/html' } },
    )));

    await expect(api('/evaluations/run/')).rejects.toThrow(
      'HTTP 500 with a non-JSON response (text/html)',
    );
  });

  it('preserves useful JSON error details from the API', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(
      { detail: 'Evaluation migration is missing.' },
      { status: 500 },
    )));

    await expect(api('/evaluations/run/')).rejects.toThrow(
      'Evaluation migration is missing.',
    );
  });
});
