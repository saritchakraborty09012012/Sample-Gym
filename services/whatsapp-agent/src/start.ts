import http from 'node:http';
import { createWebhookServer, type WhatsAppMessageChannel } from '@wappy_ai/whatsapp';
import { createClubT3Agent } from './agent.ts';
import { isWhatsAppConfigured, loadEnvFiles, missingEnvNames, readConfig } from './config.ts';

/**
 * Production entry point for the Club T3 GYM WhatsApp agent.
 *
 * Reuses the Wappy SDK webhook server (`createWebhookServer`):
 * - GET  <WHATSAPP_WEBHOOK_PATH> (default /webhook): Meta verification handshake
 * - POST <WHATSAPP_WEBHOOK_PATH>: X-Hub-Signature-256 verified raw-body webhook -> agent
 * Adds a tiny /healthz endpoint (no secrets) and refuses to start until the required
 * environment variables (names only in logs) are present.
 */

function log(message: string): void {
  console.log(`[club-t3-whatsapp] ${message}`);
}

function logError(prefix: string, error: unknown): void {
  const msg = error instanceof Error ? error.message : String(error);
  console.error(`[club-t3-whatsapp] ${prefix}: ${msg.slice(0, 300)}`);
}

async function main(): Promise<void> {
  loadEnvFiles();
  const missing = missingEnvNames(process.env);
  if (missing.length > 0) {
    console.error('[club-t3-whatsapp] Not starting: missing required environment variables:');
    for (const name of missing) console.error(`  - ${name}`);
    console.error('Copy services/whatsapp-agent/.env.example to services/whatsapp-agent/.env and fill the values,');
    console.error('or set them in the environment. No secrets are printed here.');
    process.exit(1);
  }

  const config = readConfig(process.env);
  if (!isWhatsAppConfigured(process.env)) {
    console.error('[club-t3-whatsapp] WhatsApp Cloud API variables are incomplete.');
    process.exit(1);
  }

  const bundle = await createClubT3Agent({
    config,
    onModelAttempt: (info) => {
      if (info.ok) log(`model ${info.kind} ok ${info.model} ${info.ms}ms`);
      else log(`model ${info.kind} failed ${info.model} ${info.ms}ms (${info.error ?? 'error'})`);
    },
    onToolFailure: (info) => log(`tool ${info.toolName} failed: ${info.error.slice(0, 120)}`),
  });

  const channel = bundle.channel as WhatsAppMessageChannel;
  const webhookServer = createWebhookServer({
    verifyToken: config.verifyToken,
    appSecret: config.appSecret,
    channel,
    agent: bundle.agent,
    path: config.webhookPath,
    onError: (error) => logError('webhook error', error),
  });

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (req.method === 'GET' && url.pathname === '/healthz') {
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, service: 'club-t3-whatsapp-agent', webhookPath: config.webhookPath }));
      return;
    }
    if (req.method === 'GET' && url.pathname === '/') {
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Club T3 GYM WhatsApp agent is running. Webhook: POST ' + config.webhookPath + '\n');
      return;
    }
    // Everything else (GET handshake, POST webhook) is handled by the SDK's webhook server.
    webhookServer.emit('request', req, res);
  });

  server.listen(config.port, config.host, () => {
    log(`listening on http://${config.host}:${config.port} (webhook path ${config.webhookPath})`);
    log(`site URL: ${config.siteUrl}`);
    log(`model chain: ${config.modelChain.join(' -> ')}`);
    log(`local state dir: ${config.dataDir}`);
  });

  const shutdown = (signal: string) => {
    log(`${signal} received, shutting down`);
    server.close(() => {
      void bundle.dispose().finally(() => process.exit(0));
    });
    // Do not hang forever on keep-alive connections.
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((error) => {
  logError('fatal', error);
  process.exit(1);
});
