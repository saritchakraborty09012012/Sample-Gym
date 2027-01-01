import type { DeliveryResult, InboundMessage, MessageChannel, SmartMessage } from '@wappy_ai/core';

export interface RecordedSend {
  to: string;
  message: SmartMessage;
}

export interface RecordingChannel extends MessageChannel {
  sent: RecordedSend[];
  clear(): void;
}

/** In-memory channel for tests, eval and the local chat script (no network, no WhatsApp creds). */
export function createRecordingChannel(name = 'whatsapp'): RecordingChannel {
  const sent: RecordedSend[] = [];
  return {
    name,
    sent,
    clear() {
      sent.length = 0;
    },
    async receive(_rawWebhook: unknown): Promise<InboundMessage[]> {
      return [];
    },
    async send(to: string, message: SmartMessage): Promise<DeliveryResult> {
      sent.push({ to, message });
      return { status: 'sent', messageId: `rec-${sent.length}` };
    },
  };
}
