/**
 * Local chat tester: talks to the agent through the real pipeline (guards, router, RAG, tools,
 * FreeAI compose, reply review) with a console channel - no WhatsApp credentials needed.
 *
 *   npm run chat                 (reads FREEAI_API_KEY from the repo .env.local / service .env)
 *   npm run chat -- <contactId>  (pick a contact id to keep a separate memory)
 *
 * Type a message and press Enter. Type "exit" or press Ctrl+C to quit.
 */
import readline from 'node:readline';
import { createClubT3Agent } from '../src/agent.ts';
import { loadEnvFiles, readConfig } from '../src/config.ts';
import { createRecordingChannel } from '../src/dev-channel.ts';

async function main(): Promise<void> {
  loadEnvFiles();
  const config = readConfig(process.env);
  if (!config.freeAiApiKey) {
    console.error('FREEAI_API_KEY is not set (repo .env.local or services/whatsapp-agent/.env).');
    process.exit(1);
  }
  const contactId = process.argv[2]?.trim() || 'local-cli-contact';
  const channel = createRecordingChannel('whatsapp');
  const bundle = await createClubT3Agent({ config, channel });
  console.log(`Club T3 GYM WhatsApp agent (local chat) - contact: ${contactId}`);
  console.log(`site: ${config.siteUrl} | models: ${config.modelChain.join(' -> ')}`);
  console.log('Type a message and press Enter. "exit" quits.\n');

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  let counter = 0;
  rl.prompt();
  rl.on('line', async (line) => {
    const text = line.trim();
    if (!text) {
      rl.prompt();
      return;
    }
    if (text === 'exit' || text === 'quit') {
      rl.close();
      return;
    }
    counter += 1;
    channel.clear();
    try {
      const result = await bundle.agent.handle({
        id: `local-${Date.now()}-${counter}`,
        contactId,
        channel: 'whatsapp',
        text,
        timestamp: Date.now(),
      });
      const reply = channel.sent[0]?.message;
      console.log(`\nAgent [${result.status}]:`);
      if (reply) {
        console.log(reply.text ?? '(no text)');
        if (reply.cta) console.log(`[button: ${reply.cta.text}] ${reply.cta.url}`);
      } else {
        console.log('(no reply sent - delivery status: ' + result.status + (result.reason ? ' - ' + result.reason : '') + ')');
      }
      console.log('');
    } catch (err) {
      console.error('Error:', err instanceof Error ? err.message : String(err));
    }
    rl.prompt();
  });
  rl.on('close', () => {
    void bundle.dispose().finally(() => process.exit(0));
  });
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
