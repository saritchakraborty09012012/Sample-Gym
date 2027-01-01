#!/usr/bin/env node
/**
 * Syncs the Club T3 GYM public knowledge used by the WhatsApp agent from the
 * single source of truth (`lib/guide/data/public-site-knowledge.json`).
 *
 * Outputs (committed):
 *   services/whatsapp-agent/knowledge/public-site-knowledge.json  (copy of the source facts)
 *   services/whatsapp-agent/knowledge/site-knowledge.md           (readable RAG document for ingestion)
 *
 * Run after changing the public site facts:  npm run whatsapp:sync
 * No secrets, no network, no admin knowledge.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourcePath = path.join(root, 'lib', 'guide', 'data', 'public-site-knowledge.json');
const outDir = path.join(root, 'services', 'whatsapp-agent', 'knowledge');
const outJsonPath = path.join(outDir, 'public-site-knowledge.json');
const outMdPath = path.join(outDir, 'site-knowledge.md');

export const DEFAULT_SITE_URL = 'https://club-t3-gym.vercel.app';

export function buildSiteKnowledgeMarkdown(doc, siteUrl = DEFAULT_SITE_URL) {
  const base = siteUrl.replace(/\/+$/, '');
  const url = (p) => `${base}${p}`;
  const lines = [];
  const add = (...items) => lines.push(...items);
  const faq = (needle) => doc.faqs.find((f) => f.q.toLowerCase().includes(needle));

  add('# Club T3 GYM - public website knowledge', '');
  add(`This document contains ONLY public facts published on the Club T3 GYM website (${base}). It is the trusted knowledge base for WhatsApp customer support. It has no staff, admin, member or payment-record data.`, '');

  const s = doc.site;
  add('## Gym profile', '');
  add(`${s.name}, ${s.branch}. Tagline: ${s.tagline.replace(/\.+$/, '')}.`, '');
  add(`Address: ${s.address}. Landmark: ${s.landmark}. Plus code: ${s.plusCode}.`, '');
  add(`Hours: ${s.hours}`, '');
  add(`Phone: ${s.phone} (international ${s.phoneInternational}). WhatsApp: ${s.whatsapp}. Instagram: ${s.instagram}. Category: ${s.category}. Opened: ${s.opened}.`, '');
  add(`Website: ${base} (home page ${url('/')}).`, '');

  add('## Membership plans and prices', '');
  for (const p of doc.plans) {
    add(`### ${p.name} membership plan: Rs ${p.price_inr.toLocaleString('en-IN')} for ${p.duration_months} ${p.duration_months === 1 ? 'month' : 'months'}`);
    add('');
    add(`${p.summary} Page: ${url(p.path)}`);
    add('');
  }

  add('## Gym timings and holidays', '');
  add(`${faq('timings') ? faq('timings').a : s.hours} For the latest notices, check Updates: ${url('/updates')}.`, '');

  add('## Location and directions', '');
  add(`${s.address}. ${s.landmark}. Plus code: ${s.plusCode}. Map and contact page: ${url('/contact')}.`, '');

  add('## Free trial', '');
  if (faq('trial')) add(faq('trial').a);
  add(`Free Trial page: ${url('/trial')}.`, '');

  add('## Contact the gym', '');
  if (faq('contact')) add(faq('contact').a);
  add(`Contact page: ${url('/contact')}. Membership enquiry form: ${url('/join')}.`, '');

  add('## Training floor, facilities, programs and trainers', '');
  for (const id of ['feature-floor', 'feature-3d']) {
    const f = doc.features.find((x) => x.id === id);
    if (!f) continue;
    add(`### ${f.title}`);
    add('');
    add(`${f.summary}${f.details ? ` ${f.details}` : ''} Page: ${url(f.path)}`);
    add('');
  }
  for (const f of doc.faqs) {
    if (!/personal training|trainers|parking/i.test(f.q)) continue;
    add(`Q: ${f.q}`);
    add(`A: ${f.a}`, '');
  }

  add('## Payments, auto-pay and receipts', '');
  for (const id of ['feature-online-payment', 'feature-autopay', 'feature-card-preview', 'feature-upi-receipt', 'feature-member-account']) {
    const f = doc.features.find((x) => x.id === id);
    if (!f) continue;
    add(`### ${f.title}`);
    add('');
    add(`${f.summary}${f.details ? ` ${f.details}` : ''} Page: ${url(f.path)}`);
    add('');
  }
  for (const f of doc.faqs) {
    if (!/pay|card|deducted|auto-pay|member account/i.test(f.q)) continue;
    add(`Q: ${f.q}`);
    add(`A: ${f.a}`, '');
  }
  add(`Payment and account pages: checkout ${url('/checkout')}, member login ${url('/account/login')}, member account ${url('/account')} (log in to see your plan, bills and payment history), refund policy ${url('/refunds')}.`, '');

  add('## Policies - refund, cancellation, privacy, terms, payment safety', '');
  for (const p of doc.policies) {
    add(`### ${p.title}`);
    add('');
    add(`${p.summary}${p.details ? ` ${p.details}` : ''}${p.path ? ` Page: ${url(p.path)}` : ''}`);
    add('');
  }

  add('## Website pages and links', '');
  for (const p of doc.pages) {
    add(`- ${p.title} (${p.path}): ${p.summary}${p.details ? ` ${p.details}` : ''} Link: ${url(p.path)}`);
    add('');
  }

  add('## Quick answer guide', '');
  add(`- Plans: ${doc.plans.map((p) => `${p.name} Rs ${p.price_inr.toLocaleString('en-IN')} for ${p.duration_months} ${p.duration_months === 1 ? 'month' : 'months'}`).join(', ')}. Every plan includes full access to the strength, cardio, turf and studio floor. Latest prices and offers: ${url('/membership')}.`);
  add(`- Timings: ${s.hours} Hours may differ on public holidays.`);
  add(`- Location: ${s.address} (${s.landmark}; plus code ${s.plusCode}).`);
  add(`- Free trial: request online at ${url('/trial')}, call ${s.phone} or message the gym on WhatsApp. The gym confirms availability and the exact slot.`);
  add(`- Member account, payment status, bills and payment history are private: customers must log in to see them at ${url('/account')}. WhatsApp support cannot look up payment or account records.`);
  add('- The gym never asks for OTP, PIN, CVV, passwords or full card details over chat or phone. Card details are entered only in the secure hosted payment window after Continue to payment.');
  add('');

  return lines.join('\n');
}

export function syncWhatsAppKnowledge() {
  const raw = fs.readFileSync(sourcePath, 'utf8');
  const doc = JSON.parse(raw);
  const md = buildSiteKnowledgeMarkdown(doc);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(outJsonPath, raw.endsWith('\n') ? raw : `${raw}\n`, 'utf8');
  fs.writeFileSync(outMdPath, `${md.trimEnd()}\n`, 'utf8');
  return { sourcePath, outJsonPath, outMdPath, plans: doc.plans.length, faqs: doc.faqs.length, pages: doc.pages.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const info = syncWhatsAppKnowledge();
  console.log(`Synced WhatsApp agent knowledge: ${info.plans} plans, ${info.faqs} FAQs, ${info.pages} pages -> services/whatsapp-agent/knowledge/`);
}
