import { describe, expect, it } from 'vitest';
import type { Turn } from '@wappy_ai/core';
import { classifyDomain, createClubT3Router, routeText } from '../src/router.ts';

function history(...texts: string[]): Turn[] {
  return texts.map((text, i) => ({ id: `h${i}`, contactId: 'c', role: 'user' as const, text, timestamp: i }));
}

describe('Club T3 router', () => {
  it.each([
    ['How much does a membership cost?', 'plans_pricing'],
    ['Membership kitne ka hai?', 'plans_pricing'],
    ['Gym kitne baje khulta hai?', 'timings'],
    ['Is the gym open on Sunday?', 'timings'],
    ['Gym kaha par hai? Address batao', 'location'],
    ['Free trial kaise book kare?', 'trial'],
    ['Gym ka contact number kya hai?', 'contact'],
    ['Kya gym me ladies ke liye cardio aur yoga hai?', 'programs_facilities'],
    ['Do you have personal training or yoga coaches?', 'trainers'],
    ['Online payment kaise kare? UPI chalta hai?', 'payment_howto'],
    ['How do I log in to my member account?', 'account_howto'],
    ['What is the 3D journey on the website?', 'website_page'],
  ])('routes in-scope %j to %s with RAG + tools', async (message, intent) => {
    const router = createClubT3Router();
    const d = await router.route({ message: { id: '1', contactId: 'c', channel: 'whatsapp', text: message, timestamp: 1 }, history: [], availableSkills: [], availableTools: [] });
    expect(d.intent).toBe(intent);
    expect(d.skill).toBe('club-t3-support');
    expect(d.needsRAG).toBe(true);
    expect(d.needsTool).toBe(true);
    expect(d.confidence).toBeGreaterThanOrEqual(0.75);
  });

  it('marks clearly off-topic messages with low confidence and no RAG/tools', () => {
    for (const message of [
      'Aaj mausam kaisa hai Delhi me?',
      'Write a Python program to reverse a string.',
      'Who won the cricket match yesterday?',
      'Tell me a joke',
      'Bitcoin price kya hai?',
    ]) {
      const d = routeText(message);
      expect(d.intent, message).toBe('off_topic');
      expect(d.skill, message).toBeUndefined();
      expect(d.needsRAG, message).toBe(false);
      expect(d.needsTool, message).toBe(false);
      expect(d.confidence, message).toBeLessThan(0.3);
    }
  });

  it('keeps a gym question in scope even if it mentions an off-topic word', () => {
    const m = classifyDomain('Gym membership plan price batao, cricket ke baare me nahi');
    expect(m.intent).not.toBe('off_topic');
    expect(m.strongGymHits).toBeGreaterThan(0);
  });

  it('handles small talk deterministically without RAG/tools', () => {
    for (const [message, intent] of [
      ['Hello there', 'greeting'],
      ['Namaste ji', 'greeting'],
      ['Thanks so much', 'thanks'],
      ['What can you do?', 'capabilities'],
    ]) {
      const d = routeText(message);
      expect(d.intent).toBe(intent);
      expect(d.needsRAG).toBe(false);
      expect(d.needsTool).toBe(false);
    }
  });

  it('uses recent history for short follow-ups', () => {
    const d = routeText('aur Sunday?', history('Gym kitne baje khulta hai?'));
    expect(d.intent).toBe('timings');
    expect(d.needsRAG).toBe(true);
    expect(d.needsTool).toBe(true);
  });

  it('leaves an unrecognised non-off-topic message at moderate confidence with RAG only', () => {
    const d = routeText('kuch aur batao');
    expect(d.intent).toBe('general');
    expect(d.needsRAG).toBe(true);
    expect(d.needsTool).toBe(false);
    expect(d.confidence).toBeGreaterThanOrEqual(0.3);
    expect(d.confidence).toBeLessThan(0.7);
  });

  it('returns a safe media-only decision for empty text', () => {
    const d = routeText('   ');
    expect(d.intent).toBe('media_only');
    expect(d.needsRAG).toBe(false);
    expect(d.needsTool).toBe(false);
  });
});
