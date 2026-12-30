import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import {
  fileExists,
  getLocalConfigPath,
  readLocalConfig,
  setWorkspacePath,
} from '@armali/workspace';
import type { ArmaliEvent, RpcHandlerMap, WorkspaceInfo } from './contract.js';

export function createBaseWorkspaceHandlers(): RpcHandlerMap {
  return {
    'workspace:getInfo': async (): Promise<WorkspaceInfo> => {
      const config = await readLocalConfig();
      const exists = config.workspacePath ? await fileExists(config.workspacePath) : false;
      return {
        workspacePath: config.workspacePath,
        exists,
        localConfigPath: getLocalConfigPath(),
      };
    },
    'workspace:setPath': async (input: { workspacePath: string }): Promise<WorkspaceInfo> => {
      const next = await setWorkspacePath(input.workspacePath);
      const exists = next.workspacePath ? await fileExists(next.workspacePath) : false;
      return {
        workspacePath: next.workspacePath,
        exists,
        localConfigPath: getLocalConfigPath(),
      };
    },
    'workspace:pickDirectory': async (): Promise<WorkspaceInfo | null> => {
      throw new Error(
        'Native directory picker is only available in Electron mode. Enter the path manually in Web Debug mode.',
      );
    },
  };
}

function readJsonBody(req: IncomingMessage): Promise<{ input?: unknown }> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw) as { input?: unknown });
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

/**
 * Vite plugin that exposes Armali RPC handlers over HTTP + SSE for native browser debugging.
 */
export function armaliDevBridgePlugin(appHandlers: RpcHandlerMap = {}): Plugin {
  const handlers: RpcHandlerMap = {
    ...createBaseWorkspaceHandlers(),
    ...appHandlers,
  };

  const sseClients = new Set<ServerResponse>();

  const broadcast = (event: ArmaliEvent) => {
    const payload = `data: ${JSON.stringify(event)}\n\n`;
    for (const res of sseClients) {
      res.write(payload);
    }
  };

  return {
    name: 'armali-dev-bridge',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url ?? '';

        if (req.method === 'GET' && url === '/__armali/events') {
          res.writeHead(200, {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            Connection: 'keep-alive',
          });
          res.write(': connected\n\n');
          sseClients.add(res);
          req.on('close', () => sseClients.delete(res));
          return;
        }

        if (req.method === 'POST' && url.startsWith('/__armali/rpc/')) {
          const method = decodeURIComponent(url.slice('/__armali/rpc/'.length));
          const handler = handlers[method];

          if (!handler) {
            res.statusCode = 404;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: false, error: `Unknown RPC method: ${method}` }));
            return;
          }

          try {
            const { input } = await readJsonBody(req);
            const data = await handler(input);
            if (method === 'workspace:setPath') {
              broadcast({ type: 'workspace:updated', payload: data });
            }
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true, data }));
          } catch (error) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json');
            res.end(
              JSON.stringify({
                ok: false,
                error: error instanceof Error ? error.message : String(error),
              }),
            );
          }
          return;
        }

        next();
      });
    },
  };
}
