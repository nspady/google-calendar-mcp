import http from 'http';
import type { AddressInfo } from 'net';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { HttpTransportHandler, isLocalhostOrigin } from '../../../transports/http.js';

describe('isLocalhostOrigin', () => {
  describe('valid localhost origins', () => {
    it('should accept http://localhost', () => {
      expect(isLocalhostOrigin('http://localhost')).toBe(true);
    });

    it('should accept http://localhost:3000', () => {
      expect(isLocalhostOrigin('http://localhost:3000')).toBe(true);
    });

    it('should accept https://localhost', () => {
      expect(isLocalhostOrigin('https://localhost')).toBe(true);
    });

    it('should accept https://localhost:8080', () => {
      expect(isLocalhostOrigin('https://localhost:8080')).toBe(true);
    });

    it('should accept http://127.0.0.1', () => {
      expect(isLocalhostOrigin('http://127.0.0.1')).toBe(true);
    });

    it('should accept http://127.0.0.1:3000', () => {
      expect(isLocalhostOrigin('http://127.0.0.1:3000')).toBe(true);
    });

    it('should accept https://127.0.0.1', () => {
      expect(isLocalhostOrigin('https://127.0.0.1')).toBe(true);
    });
  });

  describe('subdomain bypass attempts (security critical)', () => {
    it('should reject localhost.attacker.com', () => {
      expect(isLocalhostOrigin('http://localhost.attacker.com')).toBe(false);
    });

    it('should reject localhost.evil.com:3000', () => {
      expect(isLocalhostOrigin('http://localhost.evil.com:3000')).toBe(false);
    });

    it('should reject 127.0.0.1.attacker.com', () => {
      expect(isLocalhostOrigin('http://127.0.0.1.attacker.com')).toBe(false);
    });

    it('should reject localhostevil.com', () => {
      expect(isLocalhostOrigin('http://localhostevil.com')).toBe(false);
    });

    it('should reject subdomain.localhost.attacker.com', () => {
      expect(isLocalhostOrigin('http://subdomain.localhost.attacker.com')).toBe(false);
    });
  });

  describe('other invalid origins', () => {
    it('should reject external domains', () => {
      expect(isLocalhostOrigin('http://example.com')).toBe(false);
    });

    it('should reject external domains with localhost in path', () => {
      expect(isLocalhostOrigin('http://example.com/localhost')).toBe(false);
    });

    it('should reject invalid URLs', () => {
      expect(isLocalhostOrigin('not-a-url')).toBe(false);
    });

    it('should reject empty strings', () => {
      expect(isLocalhostOrigin('')).toBe(false);
    });

    it('should reject other loopback addresses', () => {
      // Only exact 127.0.0.1 is allowed, not other loopback addresses
      expect(isLocalhostOrigin('http://127.0.0.2')).toBe(false);
    });
  });
});

describe('request body size limit', () => {
  const LIMIT = 10 * 1024 * 1024;
  let server: http.Server;
  let port: number;

  beforeAll(async () => {
    // Capture the transport's request handler and serve it on a free loopback port
    const createServer = vi.spyOn(http, 'createServer').mockReturnValueOnce({ listen: vi.fn() } as any);
    await new HttpTransportHandler(vi.fn() as any, {}, {} as any).connect();
    const requestHandler = createServer.mock.calls[0][0] as unknown as http.RequestListener;
    createServer.mockRestore();

    server = http.createServer(requestHandler);
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    port = (server.address() as AddressInfo).port;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  });

  // Valid JSON of exactly `size` bytes
  function jsonBody(size: number): Buffer {
    const wrapper = JSON.stringify({ pad: '' });
    return Buffer.from(JSON.stringify({ pad: 'a'.repeat(size - wrapper.length) }));
  }

  function post(path: string, body: Buffer, headers: http.OutgoingHttpHeaders) {
    return new Promise<{ status?: number; body: any }>((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, path, method: 'POST', headers }, res => {
        let text = '';
        res.on('data', chunk => text += chunk);
        res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(text) }));
        res.on('error', reject);
      });
      req.on('error', reject);
      for (let i = 0; i < body.length; i += 1024 * 1024) {
        req.write(body.subarray(i, i + 1024 * 1024));
      }
      req.end();
    });
  }

  const chunked = { 'Transfer-Encoding': 'chunked' };

  describe.each(['/mcp', '/api/accounts'])('POST %s', path => {
    it('should reject an oversized body declared by Content-Length', async () => {
      const response = await post(path, jsonBody(LIMIT + 1), { 'Content-Length': LIMIT + 1 });
      expect(response.status).toBe(413);
    });

    it('should reject an oversized chunked body without Content-Length', async () => {
      const response = await post(path, jsonBody(LIMIT + 1), chunked);
      expect(response.status).toBe(413);
      expect(response.body.error).toBe('Payload Too Large');
    });
  });

  // Both requests below are valid JSON that the endpoint itself rejects, which
  // shows the body was read and parsed rather than stopped by the size limit.
  it('should still parse a chunked /mcp body at the limit', async () => {
    const response = await post('/mcp', jsonBody(LIMIT), chunked);
    expect(response.status).toBe(400);
    expect(response.body.error.message).toBe('Bad Request: No valid session ID provided');
  });

  it('should still parse a chunked /api/accounts body at the limit', async () => {
    const response = await post('/api/accounts', jsonBody(LIMIT), chunked);
    expect(response.status).toBe(400);
    expect(response.body.message).toBe('accountId is required and must be a string');
  });
});
