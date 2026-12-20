import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

interface MinimalIncomingMessage {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  [Symbol.asyncIterator](): AsyncIterator<Uint8Array>;
}

interface MinimalServerResponse {
  statusCode: number;
  end(body?: string): void;
}

interface MinimalProxyReq {
  removeHeader(name: string): void;
}

interface MinimalProxyServer {
  on(event: 'proxyReq', listener: (proxyReq: MinimalProxyReq) => void): void;
}

interface MinimalParsedUrl {
  protocol: string;
  hostname: string;
  pathname: string;
  searchParams: { get(name: string): string | null };
  toString(): string;
}

interface MinimalNodeGlobals {
  process?: { cwd(): string };
  URL?: new (input: string, base?: string) => MinimalParsedUrl;
  fetch?: (
    input: string,
    init: {
      method: string;
      headers: Record<string, string>;
      body: Uint8Array;
    },
  ) => Promise<{ status: number; text(): Promise<string> }>;
}

const nodeGlobals = globalThis as unknown as MinimalNodeGlobals;

const ALLOWED_S3_EVIDENCE_HOST =
  /^blanket-run-[a-z0-9-]+-evidence-\d+\.s3\.[a-z0-9-]+\.amazonaws\.com$/i;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

function concatUint8Arrays(chunks: Uint8Array[], totalBytes: number): Uint8Array {
  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

function localS3UploadProxyPlugin(enabled: boolean): Plugin {
  return {
    name: 'local-s3-upload-proxy',
    apply: 'serve',
    configureServer(server) {
      if (!enabled || !nodeGlobals.URL || !nodeGlobals.fetch) return;
      const URLCtor = nodeGlobals.URL;
      const fetchFn = nodeGlobals.fetch;

      server.middlewares.use('/__s3-proxy', async (rawReq, rawRes) => {
        const req = rawReq as unknown as MinimalIncomingMessage;
        const res = rawRes as unknown as MinimalServerResponse;

        if (req.method !== 'PUT') {
          res.statusCode = 405;
          res.end('Method Not Allowed');
          return;
        }

        const reqUrl = new URLCtor(req.url ?? '', 'http://localhost');
        const target = reqUrl.searchParams.get('url');
        if (!target) {
          res.statusCode = 400;
          res.end('Missing url query parameter');
          return;
        }

        let parsed: MinimalParsedUrl;
        try {
          parsed = new URLCtor(target);
        } catch {
          res.statusCode = 400;
          res.end('Invalid target URL');
          return;
        }

        if (
          parsed.protocol !== 'https:' ||
          !ALLOWED_S3_EVIDENCE_HOST.test(parsed.hostname) ||
          !parsed.pathname.startsWith('/evidence/')
        ) {
          res.statusCode = 400;
          res.end('Target URL is not an allowed Blanket Run S3 evidence URL');
          return;
        }

        const chunks: Uint8Array[] = [];
        let totalBytes = 0;
        for await (const chunk of req) {
          totalBytes += chunk.byteLength;
          if (totalBytes > MAX_UPLOAD_BYTES) {
            res.statusCode = 413;
            res.end('File exceeds 5 MB limit');
            return;
          }
          chunks.push(chunk);
        }

        const body = concatUint8Arrays(chunks, totalBytes);
        const contentType = req.headers['content-type'];
        const forwardHeaders: Record<string, string> = {
          'Content-Length': String(body.byteLength),
        };
        if (typeof contentType === 'string' && contentType.trim()) {
          forwardHeaders['Content-Type'] = contentType;
        }

        try {
          const upstream = await fetchFn(parsed.toString(), {
            method: 'PUT',
            headers: forwardHeaders,
            body,
          });
          res.statusCode = upstream.status;
          const upstreamText = await upstream.text();
          res.end(upstreamText);
        } catch (err) {
          res.statusCode = 502;
          res.end(err instanceof Error ? err.message : 'S3 proxy request failed');
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const cwd = nodeGlobals.process?.cwd() ?? '.';
  const env = loadEnv(mode, cwd, '');
  const apiProxyTarget = env.VITE_API_PROXY_TARGET;
  const useS3Proxy = env.VITE_USE_S3_PROXY === 'true';

  return {
    plugins: [react(), localS3UploadProxyPlugin(useS3Proxy)],
    server: {
      host: '0.0.0.0',
      port: 5173,
      strictPort: true,
      watch: {
        usePolling: true,
      },
      ...(apiProxyTarget
        ? {
            proxy: {
              '/api/v1': {
                target: apiProxyTarget,
                changeOrigin: true,
                configure: (proxy) => {
                  (proxy as unknown as MinimalProxyServer).on('proxyReq', (proxyReq) => {
                    proxyReq.removeHeader('origin');
                  });
                },
              },
            },
          }
        : {}),
    },
  };
});
