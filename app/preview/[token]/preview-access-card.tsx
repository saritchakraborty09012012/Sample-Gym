'use client';

import { useState } from 'react';

export default function PreviewAccessCard({ token }: { token: string }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function openPreview() {
    if (loading) return;
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/preview/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify({ token }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(typeof result.error === 'string' ? result.error : 'This invitation cannot be used.');
        setLoading(false);
        return;
      }
      window.location.replace('/');
    } catch {
      setError('Could not connect. Please try opening the invitation again.');
      setLoading(false);
    }
  }

  return (
    <main className="preview-gate">
      <section className="preview-card" aria-labelledby="preview-title">
        <p className="preview-eyebrow">PRIVATE CLIENT PRESENTATION</p>
        <div className="preview-mark" aria-hidden="true">T3</div>
        <h1 id="preview-title">Your website preview is ready.</h1>
        <p className="preview-copy">
          This is a confidential, single-use viewing invitation prepared for you.
          The invitation is consumed only when you choose to open the website.
        </p>
        <button className="preview-open" type="button" onClick={openPreview} disabled={loading}>
          {loading ? 'SECURING YOUR SESSION…' : 'VIEW WEBSITE'}
        </button>
        {error ? <p className="preview-error" role="alert">{error}</p> : null}
        <p className="preview-footnote">Private access · One invitation · Four-hour session</p>
      </section>
      <style jsx>{`
        .preview-gate{min-height:100svh;display:grid;place-items:center;padding:24px;background:radial-gradient(ellipse at 50% 0%,#1b222b 0%,#090b0e 55%,#050607 100%);color:#f5f5f0;font-family:Arial,sans-serif}
        .preview-card{width:min(100%,520px);padding:clamp(28px,6vw,52px);border:1px solid rgba(211,174,101,.28);background:linear-gradient(145deg,rgba(22,26,31,.97),rgba(9,11,14,.98));box-shadow:0 28px 100px rgba(0,0,0,.48);text-align:center}
        .preview-eyebrow{margin:0 0 30px;color:#c6a66a;font-size:10px;font-weight:700;letter-spacing:.24em}
        .preview-mark{width:64px;height:64px;margin:0 auto 24px;display:grid;place-items:center;border:1px solid #b9995c;color:#d7b879;font-size:24px;font-weight:900;letter-spacing:-.08em}
        h1{margin:0;color:#f7f6f1;font-size:clamp(30px,7vw,44px);line-height:1.02;letter-spacing:-.045em}
        .preview-copy{max-width:370px;margin:20px auto 30px;color:#aeb3b8;font-size:14px;line-height:1.75}
        .preview-open{width:100%;min-height:54px;border:0;background:linear-gradient(100deg,#b28d4e,#e0c48b);color:#101114;font-size:12px;font-weight:900;letter-spacing:.17em;cursor:pointer}
        .preview-open:disabled{opacity:.65;cursor:wait}
        .preview-error{margin:16px 0 0;color:#ff9b91;font-size:13px;line-height:1.5}
        .preview-footnote{margin:22px 0 0;color:#727981;font-size:10px;letter-spacing:.12em;text-transform:uppercase}
      `}</style>
    </main>
  );
}
