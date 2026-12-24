import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import http from "http";
import { randomUUID } from "node:crypto";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import { TokenManager } from "../auth/tokenManager.js";
import { CalendarRegistry } from "../services/CalendarRegistry.js";
import { OAuthStateStore } from "../auth/oauthStateStore.js";
import { renderAuthSuccess, renderAuthError, loadWebFile } from "../web/templates.js";

/**
 * Security headers for HTML responses
 * Note: HTTP mode is designed for localhost development/testing only.
 * For production deployments, use stdio mode with Claude Desktop.
 */
const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-XSS-Protection': '1; mode=block'
};

// Maximum number of concurrent HTTP sessions.
const MAX_SESSIONS = 128;

// Maximum request body size in bytes (prevent DoS).
const MAX_REQUEST_SIZE = 10 * 1024 * 1024; // 10MB limit

/**
 * Signals that the request body was empty or not valid JSON, so the caller can
 * map it to a JSON-RPC parse error (-32700) instead of a generic 500.
 */
class RequestBodyParseError extends Error {}

/** Signals that the request body exceeded MAX_REQUEST_SIZE while being read. */
class RequestBodyTooLargeError extends Error {}


/**
 * Validate if an origin is from localhost
 * Properly parses the URL to prevent bypass via subdomains like localhost.attacker.com
 * Exported for testing
 */
export function isLocalhostOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    const hostname = url.hostname;
    // Only allow exact localhost or 127.0.0.1
    return hostname === 'localhost' || hostname === '127.0.0.1';
  } catch {
    // Invalid URL - reject
    return false;
  }
}

export interface HttpTransportConfig {
  port?: number;
  host?: string;
}

export class HttpTransportHandler {
  private serverFactory: () => McpServer;
  private config: HttpTransportConfig;
  private tokenManager: TokenManager;
  private oauthStates = new OAuthStateStore();

  constructor(
    serverFactory: () => McpServer,
    config: HttpTransportConfig = {},
    tokenManager: TokenManager
  ) {
    this.serverFactory = serverFactory;
    this.config = config;
    this.tokenManager = tokenManager;
  }

  /**
   * Creates an OAuth2Client with the server's single fixed redirect URI.
   * The redirect has no query string so it can be registered exactly on
   * web application clients; the account travels in the `state` parameter.
   */
  private async createOAuth2Client(host: string, port: number): Promise<import('google-auth-library').OAuth2Client> {
    const { OAuth2Client } = await import('google-auth-library');
    const { loadCredentials } = await import('../auth/client.js');
    const { client_id, client_secret } = await loadCredentials();
    return new OAuth2Client(
      client_id,
      client_secret,
      `http://${host}:${port}/oauth2callback`
    );
  }

  /**
   * Starts an OAuth flow for the account: generates a PKCE pair, issues a
   * single-use state mapped to the account, and returns the authorization URL.
   */
  private async startOAuthFlow(accountId: string, host: string, port: number): Promise<string> {
    const { CodeChallengeMethod } = await import('google-auth-library');
    const client = await this.createOAuth2Client(host, port);
    const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync();
    if (!codeChallenge) {
      throw new Error('Failed to generate PKCE code challenge');
    }
    const state = this.oauthStates.issue(accountId, codeVerifier);
    return client.generateAuthUrl({
      access_type: 'offline',
      scope: ['https://www.googleapis.com/auth/calendar'],
      prompt: 'consent',
      code_challenge_method: CodeChallengeMethod.S256,
      code_challenge: codeChallenge,
      state
    });
  }

  private async sendAuthErrorPage(res: http.ServerResponse, statusCode: number, errorMessage: string): Promise<void> {
    const errorHtml = await renderAuthError({ errorMessage, showCloseButton: true });
    res.writeHead(statusCode, {
      'Content-Type': 'text/html; charset=utf-8',
      ...SECURITY_HEADERS
    });
    res.end(errorHtml);
  }

  /**
   * Logs the underlying error server-side and sends the client only a generic
   * message, so internal details (paths, stack traces) never reach the browser.
   */
  private sendServerError(res: http.ServerResponse, error: string, cause: unknown): void {
    process.stderr.write(`✗ ${error}: ${cause instanceof Error ? cause.message : String(cause)}\n`);
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      error,
      message: `${error}. Check the server logs for details.`
    }));
  }

  private sendInvalidAccountId(res: http.ServerResponse): void {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      error: 'Invalid account ID',
      message: 'Account ID must be 1-64 characters (lowercase letters, numbers, dashes, underscores) and not a reserved name.'
    }));
  }

  /**
   * Validates an account ID format.
   * Throws an error if the format is invalid.
   */
  private async validateAccountId(accountId: string): Promise<void> {
    const { validateAccountId } = await import('../auth/paths.js') as any;
    validateAccountId(accountId);
  }

  private parseRequestBody(req: http.IncomingMessage, allowEmpty = true): Promise<any> {
    return new Promise((resolve, reject) => {
      let body = '';
      let receivedBytes = 0;
      req.on('data', chunk => {
        // Chunked requests carry no Content-Length, so count the actual bytes.
        // Past the limit, the rest of the body is discarded instead of buffered.
        receivedBytes += chunk.length;
        if (receivedBytes > MAX_REQUEST_SIZE) {
          body = '';
          reject(new RequestBodyTooLargeError('Request size exceeds maximum allowed size'));
          return;
        }
        body += chunk.toString();
      });
      req.on('end', () => {
        if (!body) {
          if (allowEmpty) {
            resolve({});
          } else {
            reject(new RequestBodyParseError('Invalid JSON in request body'));
          }
          return;
        }

        try {
          resolve(JSON.parse(body));
        } catch (error) {
          reject(new RequestBodyParseError('Invalid JSON in request body'));
        }
      });
      req.on('error', reject);
    });
  }

  private sendPayloadTooLarge(res: http.ServerResponse): void {
    res.writeHead(413, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      error: 'Payload Too Large',
      message: 'Request size exceeds maximum allowed size'
    }));
  }

  private writeJsonRpcError(res: http.ServerResponse, status: number, code: number, message: string): void {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      jsonrpc: '2.0',
      error: { code, message },
      id: null,
    }));
  }

  async connect(): Promise<void> {
    const port = this.config.port || 3000;
    const host = this.config.host || '127.0.0.1';

    // Per-session StreamableHTTP transports, keyed by mcp-session-id.
    const transports = new Map<string, StreamableHTTPServerTransport>();
    const activeSseSessions = new Set<string>();

    // Create HTTP server to handle the StreamableHTTP transport
    const httpServer = http.createServer(async (req, res) => {
      // Validate Origin header to prevent DNS rebinding attacks (MCP spec requirement)
      const origin = req.headers.origin;

      // For requests with Origin header, validate it using proper URL parsing
      // This prevents bypass via subdomains like localhost.attacker.com
      if (origin && !isLocalhostOrigin(origin)) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          error: 'Forbidden: Invalid origin',
          message: 'Origin header validation failed'
        }));
        return;
      }

      // Reject early when the declared size is over the limit; parseRequestBody
      // enforces the same limit on the bytes actually received
      const contentLength = parseInt(req.headers['content-length'] || '0', 10);
      if (contentLength > MAX_REQUEST_SIZE) {
        this.sendPayloadTooLarge(res);
        return;
      }

      // Handle CORS - restrict to localhost only for security
      // HTTP mode is designed for local development/testing only
      const allowedCorsOrigin = origin && isLocalhostOrigin(origin)
        ? origin
        : `http://${host}:${port}`;
      res.setHeader('Access-Control-Allow-Origin', allowedCorsOrigin);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID'
      );
      res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id');
      
      if (req.method === 'OPTIONS') {
        res.writeHead(200);
        res.end();
        return;
      }

      // Validate Accept header for MCP requests (spec requirement)
      if (req.method === 'POST' || req.method === 'GET') {
        const acceptHeader = req.headers.accept;
        if (acceptHeader && !acceptHeader.includes('application/json') && !acceptHeader.includes('text/event-stream') && !acceptHeader.includes('*/*')) {
          res.writeHead(406, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            error: 'Not Acceptable',
            message: 'Accept header must include application/json or text/event-stream'
          }));
          return;
        }
      }

      // Serve Account Management UI
      if (req.method === 'GET' && (req.url === '/' || req.url === '/accounts')) {
        try {
          const html = await loadWebFile('accounts.html');
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            ...SECURITY_HEADERS
          });
          res.end(html);
        } catch (error) {
          this.sendServerError(res, 'Failed to load UI', error);
        }
        return;
      }

      // Serve shared CSS
      if (req.method === 'GET' && req.url === '/styles.css') {
        try {
          const css = await loadWebFile('styles.css');
          res.writeHead(200, {
            'Content-Type': 'text/css; charset=utf-8',
            ...SECURITY_HEADERS
          });
          res.end(css);
        } catch (error) {
          res.writeHead(404, { 'Content-Type': 'text/plain' });
          res.end('CSS file not found');
        }
        return;
      }

      // Account Management API Endpoints

      // GET /api/accounts - List all authenticated accounts
      if (req.method === 'GET' && req.url === '/api/accounts') {
        try {
          const accounts = await this.tokenManager.listAccounts();
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ accounts }));
        } catch (error) {
          this.sendServerError(res, 'Failed to list accounts', error);
        }
        return;
      }

      // POST /api/accounts - Add new account (get OAuth URL)
      if (req.method === 'POST' && req.url === '/api/accounts') {
        try {
          const body = await this.parseRequestBody(req);
          const accountId = body.accountId;

          if (!accountId || typeof accountId !== 'string') {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
              error: 'Invalid request',
              message: 'accountId is required and must be a string'
            }));
            return;
          }

          // Validate account ID format
          try {
            await this.validateAccountId(accountId);
          } catch {
            this.sendInvalidAccountId(res);
            return;
          }

          // Generate OAuth URL for this account
          const authUrl = await this.startOAuthFlow(accountId, host, port);

          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            authUrl,
            accountId
          }));
        } catch (error) {
          if (error instanceof RequestBodyTooLargeError) {
            this.sendPayloadTooLarge(res);
            return;
          }
          this.sendServerError(res, 'Failed to initiate OAuth flow', error);
        }
        return;
      }

      // GET /oauth2callback - OAuth callback handler
      if (req.method === 'GET' && (req.url === '/oauth2callback' || req.url?.startsWith('/oauth2callback?'))) {
        try {
          // Use configured host/port instead of req.headers.host for security
          const url = new URL(req.url, `http://${host}:${port}`);

          // The account comes only from server-side state; a missing, unknown,
          // expired, or replayed state is rejected before any token exchange.
          const flow = this.oauthStates.consume(url.searchParams.get('state'));
          if (!flow.ok) {
            process.stderr.write(`✗ OAuth callback rejected: ${flow.reason} state parameter\n`);
            await this.sendAuthErrorPage(res, 403, flow.message);
            return;
          }
          const { accountId, codeVerifier } = flow;

          const oauthError = url.searchParams.get('error');
          if (oauthError) {
            await this.sendAuthErrorPage(res, 400, `Google returned an authorization error: ${oauthError}`);
            return;
          }

          const code = url.searchParams.get('code');
          if (!code) {
            await this.sendAuthErrorPage(res, 400, 'Authorization code missing');
            return;
          }

          // Exchange code for tokens
          const oauth2Client = await this.createOAuth2Client(host, port);
          const { tokens } = await oauth2Client.getToken({ code, codeVerifier });

          // Get user email before saving tokens
          oauth2Client.setCredentials(tokens);
          let email = 'unknown';
          try {
            const tokenInfo = await oauth2Client.getTokenInfo(tokens.access_token || '');
            email = tokenInfo.email || 'unknown';
          } catch {
            // Email retrieval failed, continue with 'unknown'
          }

          // Save tokens for this account with cached email
          const originalMode = this.tokenManager.getAccountMode();
          try {
            this.tokenManager.setAccountMode(accountId);
            await this.tokenManager.saveTokens(tokens, email !== 'unknown' ? email : undefined);
          } finally {
            this.tokenManager.setAccountMode(originalMode);
          }

          // Invalidate calendar registry cache since accounts changed
          CalendarRegistry.getInstance().clearCache();

          // Compute allowed origin for postMessage (localhost only)
          const postMessageOrigin = `http://${host}:${port}`;

          const successHtml = await renderAuthSuccess({
            accountId,
            email: email !== 'unknown' ? email : undefined,
            showCloseButton: true,
            postMessageOrigin
          });
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            ...SECURITY_HEADERS
          });
          res.end(successHtml);
        } catch (error) {
          const errorHtml = await renderAuthError({
            errorMessage: error instanceof Error ? error.message : String(error),
            showCloseButton: true
          });
          res.writeHead(500, {
            'Content-Type': 'text/html; charset=utf-8',
            ...SECURITY_HEADERS
          });
          res.end(errorHtml);
        }
        return;
      }

      // DELETE /api/accounts/:id - Remove account
      if (req.method === 'DELETE' && req.url?.startsWith('/api/accounts/')) {
        const accountId = req.url.substring('/api/accounts/'.length);

        try {
          await this.validateAccountId(accountId);
        } catch {
          this.sendInvalidAccountId(res);
          return;
        }

        try {
          // Switch to account and clear tokens
          const originalMode = this.tokenManager.getAccountMode();
          try {
            this.tokenManager.setAccountMode(accountId);
            await this.tokenManager.clearTokens();
          } finally {
            this.tokenManager.setAccountMode(originalMode);
          }

          // Invalidate calendar registry cache since accounts changed
          CalendarRegistry.getInstance().clearCache();

          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            success: true,
            accountId,
            message: 'Account removed successfully'
          }));
        } catch (error) {
          this.sendServerError(res, 'Failed to remove account', error);
        }
        return;
      }

      // POST /api/accounts/:id/reauth - Re-authenticate account
      if (req.method === 'POST' && req.url?.match(/^\/api\/accounts\/[^/]+\/reauth$/)) {
        const accountId = req.url.split('/')[3];

        try {
          await this.validateAccountId(accountId);
        } catch {
          this.sendInvalidAccountId(res);
          return;
        }

        try {
          // Generate OAuth URL for re-authentication
          const authUrl = await this.startOAuthFlow(accountId, host, port);

          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            authUrl,
            accountId
          }));
        } catch (error) {
          this.sendServerError(res, 'Failed to initiate re-authentication', error);
        }
        return;
      }

      // Handle health check endpoint
      if (req.method === 'GET' && req.url === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          status: 'healthy',
          server: 'google-calendar-mcp',
          timestamp: new Date().toISOString()
        }));
        return;
      }

      // MCP request handling: per-session StreamableHTTP transports (SDK stateful pattern)
      try {
        const sessionId = req.headers['mcp-session-id'] as string | undefined;

        if (req.method === 'POST') {
          let body: unknown;
          try {
            body = await this.parseRequestBody(req, false);
          } catch (error) {
            if (error instanceof RequestBodyParseError) {
              this.writeJsonRpcError(res, 400, -32700, 'Parse error: Invalid JSON in request body');
              return;
            }
            if (error instanceof RequestBodyTooLargeError) {
              this.sendPayloadTooLarge(res);
              return;
            }
            throw error;
          }
          const existing = sessionId ? transports.get(sessionId) : undefined;

          if (existing && sessionId) {
            // Refresh recency: move this session to the tail of the insertion
            // order so eviction targets the least-recently-used session (LRU).
            transports.delete(sessionId);
            transports.set(sessionId, existing);
            await existing.handleRequest(req, res, body);
            return;
          }

          // A session id that is present but maps to no live transport is unknown.
          if (sessionId) {
            this.writeJsonRpcError(res, 404, -32001, 'Not Found: Unknown or expired session ID');
            return;
          }

          // A session-less request may open a new session only via initialize.
          if (!isInitializeRequest(body)) {
            this.writeJsonRpcError(res, 400, -32000, 'Bad Request: No valid session ID provided');
            return;
          }

          // Bound the session map by evicting the least-recently-used inactive
          // session. Closing a transport with a live SSE response would
          // disconnect a client that is still actively using its session.
          if (transports.size >= MAX_SESSIONS) {
            let evicted = false;
            for (const [candidateId, candidate] of transports) {
              if (activeSseSessions.has(candidateId)) {
                continue;
              }

              await candidate.close();
              transports.delete(candidateId);
              activeSseSessions.delete(candidateId);
              evicted = true;
              break;
            }

            if (!evicted) {
              this.writeJsonRpcError(res, 503, -32000, 'Service Unavailable: Session capacity reached');
              return;
            }
          }

          const transport = new StreamableHTTPServerTransport({
            sessionIdGenerator: () => randomUUID(),
            onsessioninitialized: (id) => {
              transports.set(id, transport);
            },
          });
          transport.onclose = () => {
            if (transport.sessionId) {
              transports.delete(transport.sessionId);
              activeSseSessions.delete(transport.sessionId);
            }
          };

          await this.serverFactory().connect(transport);
          await transport.handleRequest(req, res, body);

          // If the handshake never assigned a session id, the transport was
          // never tracked in the map (onsessioninitialized never fired), so
          // close it to release the connected McpServer deterministically
          // rather than leaving it for GC.
          if (!transport.sessionId) {
            await transport.close();
          }
          return;
        }

        if (req.method === 'GET' || req.method === 'DELETE') {
          if (!sessionId) {
            this.writeJsonRpcError(res, 400, -32000, 'Bad Request: Missing session ID');
            return;
          }
          const transport = transports.get(sessionId);
          if (!transport) {
            this.writeJsonRpcError(res, 404, -32001, 'Not Found: Unknown or expired session ID');
            return;
          }
          // Refresh recency for both streaming and terminating session requests.
          transports.delete(sessionId);
          transports.set(sessionId, transport);

          if (req.method === 'GET') {
            activeSseSessions.add(sessionId);
            let released = false;
            const markStreamInactive = () => {
              if (released) {
                return;
              }
              released = true;
              res.off('close', markStreamInactive);
              res.off('finish', markStreamInactive);
              activeSseSessions.delete(sessionId);
            };
            res.once('close', markStreamInactive);
            res.once('finish', markStreamInactive);

            try {
              await transport.handleRequest(req, res);
            } catch (error) {
              markStreamInactive();
              throw error;
            }
            return;
          }

          await transport.handleRequest(req, res);
          return;
        }

        // Any other method against the MCP endpoint is unsupported.
        this.writeJsonRpcError(res, 405, -32000, 'Method Not Allowed');
      } catch (error) {
        process.stderr.write(`Error handling request: ${error instanceof Error ? error.message : error}\n`);
        if (!res.headersSent) {
          this.writeJsonRpcError(res, 500, -32603, 'Internal server error');
        }
      }
    });

    httpServer.listen(port, host, () => {
      process.stderr.write(`Google Calendar MCP Server listening on http://${host}:${port}\n`);
    });
  }
}
