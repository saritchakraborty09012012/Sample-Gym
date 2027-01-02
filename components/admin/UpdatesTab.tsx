'use client';

import { useRef, useState } from 'react';
import { AlertTriangle, ExternalLink, Image as ImageIcon, Megaphone, Pencil, Pin, Plus, Trash2, Upload, X } from 'lucide-react';
import DataTable, { type DataColumn } from './DataTable';
import AdminModal from './AdminModal';
import PublishControl from './PublishControl';
import type { Row, TabSave } from './shared';
import { uploadImage } from './upload';
import { localInputToIso, updatePublishState, type PublishState } from '@/lib/publish';

type DisplayMode = 'popup' | 'banner' | 'both' | 'page';

type UpdateForm = {
  id: string;
  title: string;
  body: string;
  image_url: string;
  link_url: string;
  link_label: string;
  display_mode: DisplayMode;
  active: boolean;
  pinned: boolean;
  priority: number;
  dismissible: boolean;
  starts_at: string;
  ends_at: string;
};

const EMPTY: UpdateForm = {
  id: '',
  title: '',
  body: '',
  image_url: '',
  link_url: '',
  link_label: '',
  display_mode: 'popup',
  active: true,
  pinned: false,
  priority: 0,
  dismissible: true,
  starts_at: '',
  ends_at: '',
};

const MODE_LABELS: Record<DisplayMode, string> = {
  popup: 'Popup',
  banner: 'Banner',
  both: 'Popup + banner',
  page: 'Updates page only',
};

const MODE_HINTS: Record<DisplayMode, string> = {
  popup: 'Centered pop-up card on the public site until the visitor dismisses it.',
  banner: 'Floating banner card in the corner of the public site until dismissed.',
  both: 'Shows the pop-up first; after it is dismissed, the banner stays as a reminder until dismissed.',
  page: 'Only listed on the public /updates page — no pop-up or banner.',
};

const inputCls = 'field !py-2 !text-sm';

function pad(n: number) {
  return String(n).padStart(2, '0');
}

function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromRow(r: Row): UpdateForm {
  return {
    id: String(r.id || ''),
    title: String(r.title || ''),
    body: String(r.body || ''),
    image_url: String(r.image_url || ''),
    link_url: String(r.link_url || ''),
    link_label: String(r.link_label || ''),
    display_mode: (['popup', 'banner', 'both', 'page'].includes(r.display_mode) ? r.display_mode : 'popup') as DisplayMode,
    active: Boolean(r.active),
    pinned: Boolean(r.pinned),
    priority: Number.isFinite(Number(r.priority)) ? Number(r.priority) : 0,
    dismissible: r.dismissible !== false,
    starts_at: toLocalInput(r.starts_at),
    ends_at: toLocalInput(r.ends_at),
  };
}

function rowStatus(r: Row): { label: string; cls: string; state: PublishState } {
  const st = updatePublishState({ active: Boolean(r.active), starts_at: r.starts_at || null, ends_at: r.ends_at || null });
  if (st === 'expired') return { label: 'Expired', cls: 'border-line text-muted', state: 'hidden' };
  if (st === 'hidden') return { label: 'Hidden from public', cls: 'border-line text-muted', state: 'hidden' };
  if (st === 'scheduled') return { label: 'Scheduled', cls: 'border-orange/50 bg-orange/10 text-orange', state: 'scheduled' };
  return { label: 'Public now', cls: 'border-volt/50 bg-volt/10 text-volt', state: 'public' };
}

function isoOrEmpty(v: unknown): string {
  if (!v) return '';
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}

function fmtWhen(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function UpdatePreview({ form }: { form: UpdateForm }) {
  const linkLabel = form.link_url ? form.link_label || 'Learn more' : '';
  const hasImage = Boolean(form.image_url);
  const title = form.title || 'Your update title';
  const body = form.body || 'Write the announcement message here. Visitors will read this in the update.';
  const showPopup = form.display_mode === 'popup' || form.display_mode === 'both';
  const showBanner = form.display_mode === 'banner' || form.display_mode === 'both';
  const showPage = form.display_mode === 'page';
  return (
    <div className="space-y-4">
      <p className="kicker">Live preview</p>
      {showPopup ? (
        <div className="rounded-2xl border border-white/10 bg-black/60 p-3">
          <p className="mb-2 text-[0.65rem] font-bold uppercase tracking-wider text-muted">Popup</p>
          <div className="mx-auto max-w-[260px] overflow-hidden rounded-2xl border border-line bg-panel-2 shadow-xl">
            {hasImage ? <img src={form.image_url} alt="" className="h-24 w-full object-cover" /> : null}
            <div className="p-3">
              <div className="flex items-start justify-between gap-2">
                <p className="text-[0.62rem] font-bold uppercase tracking-[0.18em] text-volt">Club T3 update</p>
                {form.dismissible ? <X size={12} className="text-muted" aria-hidden /> : null}
              </div>
              <p className="font-display mt-1 text-lg font-bold uppercase leading-tight text-paper">{title}</p>
              <p className="mt-1 whitespace-pre-line text-[0.72rem] leading-relaxed text-paper/80">{body}</p>
              {linkLabel ? (
                <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-volt px-2.5 py-1 text-[0.65rem] font-bold text-ink">
                  {linkLabel} <ExternalLink size={10} aria-hidden />
                </span>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
      {showBanner ? (
        <div className="rounded-2xl border border-white/10 bg-black/60 p-3">
          <p className="mb-2 text-[0.65rem] font-bold uppercase tracking-wider text-muted">Banner (corner)</p>
          <div className="flex max-w-[300px] items-stretch gap-2 rounded-2xl border border-volt/40 bg-panel-2 p-2 shadow-xl">
            {hasImage ? <img src={form.image_url} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover" /> : null}
            <div className="min-w-0 flex-1 py-0.5">
              <p className="text-[0.6rem] font-bold uppercase tracking-[0.16em] text-volt">Announcement</p>
              <p className="font-display truncate text-sm font-bold uppercase text-paper">{title}</p>
              <p className="line-clamp-2 text-[0.68rem] leading-snug text-paper/75">{body}</p>
              {linkLabel ? <p className="mt-0.5 text-[0.66rem] font-bold text-volt underline underline-offset-2">{linkLabel}</p> : null}
            </div>
            {form.dismissible ? <X size={12} className="shrink-0 text-muted" aria-hidden /> : null}
          </div>
        </div>
      ) : null}
      {showPage ? (
        <div className="rounded-2xl border border-white/10 bg-black/60 p-3">
          <p className="mb-2 text-[0.65rem] font-bold uppercase tracking-wider text-muted">Updates page card</p>
          <div className="overflow-hidden rounded-2xl border border-line bg-panel-2">
            {hasImage ? <img src={form.image_url} alt="" className="h-24 w-full object-cover" /> : null}
            <div className="p-3">
              <p className="font-display text-base font-bold uppercase text-paper">{title}</p>
              <p className="mt-1 line-clamp-3 whitespace-pre-line text-[0.72rem] leading-relaxed text-paper/75">{body}</p>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function UpdatesTab({
  rows,
  canEdit,
  canExport,
  token,
  onSave,
}: {
  rows: Row[];
  canEdit: boolean;
  canExport: boolean;
  token: string | null;
  onSave: TabSave;
}) {
  const [editor, setEditor] = useState<UpdateForm | null>(null);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  function openNew() {
    setFormError('');
    setEditor({ ...EMPTY });
  }
  function openEdit(r: Row) {
    setFormError('');
    setEditor(fromRow(r));
  }

  async function submit() {
    if (!editor || saving) return;
    if (editor.title.trim().length < 2) return setFormError('Enter a title for the update.');
    if (editor.body.trim().length < 2) return setFormError('Write the update message.');
    if (editor.starts_at && editor.ends_at && Date.parse(editor.ends_at) <= Date.parse(editor.starts_at)) {
      return setFormError('End time must be after the start time.');
    }
    if (editor.link_label.trim() && !editor.link_url.trim()) return setFormError('Add a link URL for the button label.');
    setSaving(true);
    setFormError('');
    try {
      const ok = await onSave({
        id: editor.id || undefined,
        title: editor.title.trim(),
        body: editor.body.trim(),
        image_url: editor.image_url.trim(),
        link_url: editor.link_url.trim(),
        link_label: editor.link_url.trim() ? editor.link_label.trim() : '',
        display_mode: editor.display_mode,
        active: editor.active,
        pinned: editor.pinned,
        priority: Number.isFinite(Number(editor.priority)) ? Math.round(Number(editor.priority)) : 0,
        dismissible: editor.dismissible,
        starts_at: localInputToIso(editor.starts_at),
        ends_at: localInputToIso(editor.ends_at),
      });
      if (ok) setEditor(null);
    } finally {
      setSaving(false);
    }
  }

  async function quickToggle(r: Row) {
    await onSave({
      id: r.id,
      title: r.title,
      body: r.body,
      image_url: r.image_url || '',
      link_url: r.link_url || '',
      link_label: r.link_label || '',
      display_mode: r.display_mode,
      active: !r.active,
      pinned: Boolean(r.pinned),
      priority: Number(r.priority) || 0,
      dismissible: r.dismissible !== false,
      starts_at: isoOrEmpty(r.starts_at),
      ends_at: isoOrEmpty(r.ends_at),
    });
  }

  async function remove(r: Row) {
    if (!window.confirm(`Delete the update “${r.title}”? This cannot be undone.`)) return;
    await onSave({ action: 'delete', id: r.id });
  }

  async function pickImage(file: File | undefined) {
    if (!file || !token) return;
    setUploading(true);
    setFormError('');
    const out = await uploadImage(token, file, 'updates');
    setUploading(false);
    if (fileRef.current) fileRef.current.value = '';
    if (!out.ok) {
      setFormError(out.error);
      return;
    }
    setEditor((f) => (f ? { ...f, image_url: out.url } : f));
  }

  const columns: DataColumn<Row>[] = [
    {
      key: 'title',
      label: 'Update',
      get: (r) => `${r.title} ${r.body}`,
      exportValue: (r) => r.title,
      render: (r) => (
        <div className="max-w-[320px] min-w-[180px]">
          <p className="font-semibold text-paper">{r.title}</p>
          <p className="line-clamp-2 text-xs text-muted" title={r.body}>
            {r.body}
          </p>
        </div>
      ),
    },
    {
      key: 'display_mode',
      label: 'Display',
      exportValue: (r) => r.display_mode,
      render: (r) => (
        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-line px-2.5 py-0.5 text-[0.68rem] font-bold uppercase tracking-wide text-paper/85">
          {r.display_mode === 'both' ? <Pin size={11} aria-hidden /> : null}
          {MODE_LABELS[(r.display_mode as DisplayMode) || 'popup'] || r.display_mode}
        </span>
      ),
    },
    {
      key: '_status',
      label: 'Status',
      get: (r) => rowStatus(r).label,
      exportValue: (r) => rowStatus(r).label,
      render: (r) => {
        const st = rowStatus(r);
        return <span className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[0.68rem] font-bold uppercase tracking-wide ${st.cls}`}>{st.label}</span>;
      },
    },
    {
      key: 'image_url',
      label: 'Image',
      hideByDefault: true,
      exportValue: (r) => r.image_url || '',
      render: (r) => (r.image_url ? <img src={r.image_url} alt="" className="h-10 w-16 rounded-lg border border-line object-cover" /> : <span className="text-muted">—</span>),
    },
    {
      key: 'pinned',
      label: 'Pinned',
      render: (r) => (r.pinned ? <span className="font-semibold text-volt">Pinned</span> : <span className="text-muted">No</span>),
    },
    { key: 'priority', label: 'Priority', align: 'right' },
    {
      key: 'schedule',
      label: 'Schedule',
      get: (r) => `${r.starts_at || ''} ${r.ends_at || ''}`,
      exportValue: (r) => `from ${r.starts_at || 'now'} to ${r.ends_at || 'no end'}`,
      render: (r) =>
        r.starts_at || r.ends_at ? (
          <div className="whitespace-nowrap text-xs text-muted">
            <div>{r.starts_at ? `From ${fmtWhen(r.starts_at)}` : 'From now'}</div>
            <div>{r.ends_at ? `Until ${fmtWhen(r.ends_at)}` : 'No end date'}</div>
          </div>
        ) : (
          <span className="text-xs text-muted">Always</span>
        ),
    },
    { key: 'updated_at', label: 'Last updated', hideByDefault: true, render: (r) => <span className="whitespace-nowrap text-xs text-muted">{fmtWhen(r.updated_at || r.created_at)}</span> },
    { key: 'created_by_email', label: 'By', hideByDefault: true, render: (r) => <span className="text-xs text-muted">{r.created_by_email || '—'}</span> },
  ];

  const inactiveWithoutLink = editor && editor.active && !editor.dismissible && !editor.link_url.trim();
  // Admin-only preview of where the update stands: Public now / Scheduled for <time> / Hidden (or expired).
  const editorPublish = editor
    ? updatePublishState({
        active: editor.active,
        starts_at: localInputToIso(editor.starts_at) || null,
        ends_at: localInputToIso(editor.ends_at) || null,
      })
    : 'hidden';
  const editorPublishState: PublishState = editorPublish === 'expired' ? 'hidden' : editorPublish;
  const editorBlockedReason =
    editorPublish === 'expired'
      ? 'This update has already passed its end date, so visitors cannot see it. Clear the end date or set a future one to make it public.'
      : editorPublish === 'scheduled' && !editor?.active
        ? 'Hidden from the public site. Turn Public ON and it will go live at the scheduled start time.'
        : undefined;

  return (
    <>
      <DataTable<Row>
        rows={rows}
        columns={columns}
        rowKey={(r) => String(r.id)}
        title="Site updates"
        subtitle="Announcements shown to visitors as a popup, banner, or on the public Updates page."
        empty="No updates yet. Create one to announce news, schedule changes or offers on the site."
        exportName="updates"
        canExport={canExport}
        initialSort={{ key: 'updated_at', dir: 'desc' }}
        toolbarExtra={
          canEdit ? (
            <button type="button" data-guide-id="admin-updates-new" onClick={openNew} className="btn btn-volt px-3 py-1.5 text-xs">
              <Plus size={14} aria-hidden /> New update
            </button>
          ) : null
        }
        actions={(r) =>
          canEdit ? (
            <>
              <button
                type="button"
                onClick={() => openEdit(r)}
                className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-xs font-semibold text-paper/85 transition-colors hover:border-volt/60 hover:text-volt"
              >
                <Pencil size={12} aria-hidden /> Edit
              </button>
              <button
                type="button"
                onClick={() => quickToggle(r)}
                className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-xs font-semibold text-paper/85 transition-colors hover:border-volt/60 hover:text-volt"
                title={r.active ? 'Move to draft (hide from the site)' : 'Publish (live when the schedule window allows)'}
              >
                {r.active ? 'Unpublish' : 'Publish'}
              </button>
              <button
                type="button"
                onClick={() => remove(r)}
                className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-xs font-semibold text-muted transition-colors hover:border-orange/60 hover:text-orange"
                aria-label={`Delete update ${r.title}`}
              >
                <Trash2 size={12} aria-hidden />
              </button>
            </>
          ) : (
            <span className="text-xs text-muted">View only</span>
          )
        }
      />

      {!canEdit ? (
        <p className="mt-3 flex items-center gap-2 text-xs text-muted">
          <Megaphone size={13} aria-hidden /> Your admin account can view updates but not change them.
        </p>
      ) : null}

      {editor ? (
        <AdminModal
          title={editor.id ? 'Edit update' : 'New update'}
          subtitle="Publish announcements with an optional image, button link and display schedule."
          onClose={() => setEditor(null)}
          wide
          footer={
            <>
              <button type="button" onClick={() => setEditor(null)} className="btn btn-ghost px-4 py-2 text-sm">
                Cancel
              </button>
              <button type="button" onClick={() => void submit()} disabled={saving || uploading} className="btn btn-volt px-4 py-2 text-sm disabled:opacity-60">
                {saving ? 'Saving…' : editor.id ? 'Save update' : 'Create update'}
              </button>
            </>
          }
        >
          <div className="grid gap-5 lg:grid-cols-[1.25fr_0.9fr]">
            <div className="space-y-3.5">
              {formError ? (
                <p role="alert" className="flex items-start gap-2 rounded-xl border border-orange/40 bg-orange/10 px-3 py-2 text-sm text-paper">
                  <AlertTriangle size={15} className="mt-0.5 shrink-0 text-orange" aria-hidden /> {formError}
                </p>
              ) : null}
              <div>
                <label className="label" htmlFor="up-title">
                  Title
                </label>
                <input id="up-title" value={editor.title} onChange={(e) => setEditor({ ...editor, title: e.target.value })} maxLength={140} className={inputCls} placeholder="e.g. Holiday opening hours" />
              </div>
              <div>
                <label className="label" htmlFor="up-body">
                  Message
                </label>
                <textarea id="up-body" rows={4} value={editor.body} onChange={(e) => setEditor({ ...editor, body: e.target.value })} maxLength={4000} className={`${inputCls} resize-y`} placeholder="Write the announcement visitors should see." />
                <p className="mt-1 text-right text-[0.68rem] text-muted">{editor.body.length}/4000</p>
              </div>

              <div>
                <label className="label" htmlFor="up-image">
                  Image (optional)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileRef}
                    id="up-image"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    className="sr-only"
                    onChange={(e) => void pickImage(e.target.files?.[0])}
                  />
                  <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading || !token} className="btn btn-ghost px-3 py-1.5 text-xs disabled:opacity-60">
                    <Upload size={13} aria-hidden /> {uploading ? 'Uploading…' : 'Upload image'}
                  </button>
                  <span className="text-[0.7rem] text-muted">JPG, PNG, WebP or GIF · up to 5 MB</span>
                </div>
                {editor.image_url ? (
                  <div className="mt-2 flex items-center gap-3 rounded-xl border border-line bg-ink/40 p-2">
                    <img src={editor.image_url} alt="" className="h-14 w-20 rounded-lg object-cover" />
                    <span className="min-w-0 flex-1 break-all text-[0.7rem] text-muted">{editor.image_url}</span>
                    <button type="button" onClick={() => setEditor({ ...editor, image_url: '' })} className="rounded-full border border-line p-1.5 text-muted hover:border-orange/60 hover:text-orange" aria-label="Remove image">
                      <X size={13} aria-hidden />
                    </button>
                  </div>
                ) : null}
                <input value={editor.image_url} onChange={(e) => setEditor({ ...editor, image_url: e.target.value })} className={`${inputCls} mt-2`} placeholder="…or paste an image URL" aria-label="Image URL" />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="up-link">
                    Button link URL (optional)
                  </label>
                  <input id="up-link" value={editor.link_url} onChange={(e) => setEditor({ ...editor, link_url: e.target.value })} className={inputCls} placeholder="https://… or /membership" />
                </div>
                <div>
                  <label className="label" htmlFor="up-link-label">
                    Button label
                  </label>
                  <input id="up-link-label" value={editor.link_label} onChange={(e) => setEditor({ ...editor, link_label: e.target.value })} maxLength={60} className={inputCls} placeholder="e.g. View membership plans" />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="up-mode">
                    Display as
                  </label>
                  <select id="up-mode" value={editor.display_mode} onChange={(e) => setEditor({ ...editor, display_mode: e.target.value as DisplayMode })} className={inputCls}>
                    {(Object.keys(MODE_LABELS) as DisplayMode[]).map((m) => (
                      <option key={m} value={m}>
                        {MODE_LABELS[m]}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[0.7rem] leading-relaxed text-muted">{MODE_HINTS[editor.display_mode]}</p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="label" htmlFor="up-priority">
                      Priority
                    </label>
                    <input id="up-priority" type="number" min={-100} max={100} value={editor.priority} onChange={(e) => setEditor({ ...editor, priority: e.target.value === '' ? 0 : Number(e.target.value) })} className={inputCls} />
                  </div>
                  <div />
                  <label className="inline-flex items-center gap-2 text-sm text-paper/85">
                    <input type="checkbox" checked={editor.pinned} onChange={(e) => setEditor({ ...editor, pinned: e.target.checked })} className="h-4 w-4 accent-volt" /> Pinned
                  </label>
                  <span />
                  <span />
                  <label className="col-span-2 inline-flex items-center gap-2 text-sm text-paper/85">
                    <input type="checkbox" checked={editor.dismissible} onChange={(e) => setEditor({ ...editor, dismissible: e.target.checked })} className="h-4 w-4 accent-volt" /> Visitors can dismiss it
                  </label>
                </div>
              </div>

              <PublishControl
                idPrefix="up-publish"
                active={editor.active}
                onActiveChange={(v) => setEditor({ ...editor, active: v })}
                publishAt={editor.starts_at}
                onPublishAtChange={(v) => setEditor({ ...editor, starts_at: v })}
                state={editorPublishState}
                blockedReason={editorBlockedReason}
                scheduleLabel="Schedule public release (optional)"
                scheduleHint="Leave blank to make the update public immediately when Public is ON. Pinned updates appear first; higher priority shows first."
              />

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="up-end">
                    End date &amp; time — auto-hide (optional)
                  </label>
                  <input id="up-end" type="datetime-local" value={editor.ends_at} onChange={(e) => setEditor({ ...editor, ends_at: e.target.value })} className={inputCls} />
                  <p className="mt-1 text-[0.7rem] leading-relaxed text-muted">Leave blank to keep the update public until you switch Public OFF. Times use this computer&apos;s time zone.</p>
                </div>
              </div>

              {inactiveWithoutLink ? (
                <p className="flex items-start gap-2 rounded-xl border border-orange/40 bg-orange/10 px-3 py-2 text-xs leading-relaxed text-paper">
                  <AlertTriangle size={14} className="mt-0.5 shrink-0 text-orange" aria-hidden />
                  A non-dismissible pop-up blocks the page until the visitor clicks its button. Add a button link or keep &ldquo;Visitors can dismiss it&rdquo; checked.
                </p>
              ) : null}
            </div>
            <div className="rounded-2xl border border-line bg-ink/40 p-4">
              <UpdatePreview form={editor} />
              <p className="mt-4 flex items-start gap-2 text-[0.7rem] leading-relaxed text-muted">
                <ImageIcon size={13} className="mt-0.5 shrink-0" aria-hidden /> The image is optional and appears at the top of the pop-up / card and as the banner thumbnail.
              </p>
            </div>
          </div>
        </AdminModal>
      ) : null}
    </>
  );
}
