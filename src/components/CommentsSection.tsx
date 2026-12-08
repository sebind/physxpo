'use client';

import {
  BadgeCheck,
  CornerDownRight,
  Info,
  Loader2,
  MessageSquare,
  RefreshCw,
  Send,
  Trash2,
  User,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { postBoothComment } from '@/lib/engagement';
import type { CommentWidgetConfig, Project, ProjectComment } from '@/lib/types';

interface CommentNode extends ProjectComment {
  replies: CommentNode[];
}

function buildCommentTree(flat: ProjectComment[]): CommentNode[] {
  const byId = new Map<string, CommentNode>();
  const roots: CommentNode[] = [];

  for (const c of flat) {
    byId.set(c.id, { ...c, replies: [] });
  }
  for (const node of byId.values()) {
    if (node.parentId && byId.has(node.parentId)) {
      byId.get(node.parentId)!.replies.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function CusdisEmbed({
  appId,
  host,
  pageId,
  pageTitle,
}: {
  appId: string;
  host: string;
  pageId: string;
  pageTitle: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [pageUrl, setPageUrl] = useState('');

  useEffect(() => {
    setPageUrl(window.location.href);
  }, []);

  useEffect(() => {
    if (!pageUrl || !containerRef.current) return;
    const cleanHost = host.replace(/\/+$/, '');
    if (!/^https:\/\//i.test(cleanHost)) return;
    const container = containerRef.current;
    container.innerHTML = '';

    const thread = document.createElement('div');
    thread.id = 'cusdis_thread';
    thread.setAttribute('data-host', cleanHost);
    thread.setAttribute('data-app-id', appId);
    thread.setAttribute('data-page-id', pageId);
    thread.setAttribute('data-page-url', pageUrl);
    thread.setAttribute('data-page-title', pageTitle);
    thread.setAttribute('data-theme', 'light');
    container.appendChild(thread);

    const script = document.createElement('script');
    script.src = `${cleanHost}/js/cusdis.es.js`;
    script.async = true;
    script.defer = true;
    container.appendChild(script);

    return () => {
      container.innerHTML = '';
    };
  }, [appId, host, pageId, pageTitle, pageUrl]);

  return <div ref={containerRef} className="mt-6 min-h-[260px]" />;
}

function GiscusEmbed({
  repo,
  repoId,
  category,
  categoryId,
  term,
}: {
  repo: string;
  repoId: string;
  category: string;
  categoryId: string;
  term: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    container.innerHTML = '';

    const script = document.createElement('script');
    script.src = 'https://giscus.app/client.js';
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.setAttribute('data-repo', repo);
    script.setAttribute('data-repo-id', repoId);
    script.setAttribute('data-category', category);
    script.setAttribute('data-category-id', categoryId);
    script.setAttribute('data-mapping', 'specific');
    script.setAttribute('data-term', term);
    script.setAttribute('data-strict', '0');
    script.setAttribute('data-reactions-enabled', '1');
    script.setAttribute('data-emit-metadata', '0');
    script.setAttribute('data-input-position', 'top');
    script.setAttribute('data-theme', 'light');
    script.setAttribute('data-lang', 'en');
    container.appendChild(script);

    return () => {
      container.innerHTML = '';
    };
  }, [repo, repoId, category, categoryId, term]);

  return <div ref={containerRef} className="mt-6 min-h-[240px]" />;
}

export function CommentsSection({
  project,
  config,
  engagementApiUrl = '',
  sharedComments = [],
  loadingSharedComments = false,
  sharedCommentsError = null,
  onRefreshSharedComments,
  onSharedCommentAdded,
}: {
  project: Project;
  config: CommentWidgetConfig;
  engagementApiUrl?: string;
  sharedComments?: ProjectComment[];
  loadingSharedComments?: boolean;
  sharedCommentsError?: string | null;
  onRefreshSharedComments?: () => void;
  onSharedCommentAdded?: (comment: ProjectComment) => void;
}) {
  const useCusdis = config.provider === 'cusdis' && Boolean(config.cusdisAppId?.trim());
  const useGiscus =
    config.provider === 'giscus' &&
    Boolean(config.giscusRepo?.trim() && config.giscusRepoId?.trim() && config.giscusCategoryId?.trim());
  const useSharedSheets = !useCusdis && !useGiscus && Boolean(engagementApiUrl.trim());

  const storageKey = `prophys_comments_${project.slug}`;
  const [localComments, setLocalComments] = useState<ProjectComment[]>([]);
  const [authorName, setAuthorName] = useState('');
  const [content, setContent] = useState('');
  const [asTeamMember, setAsTeamMember] = useState(false);
  const [replyingTo, setReplyingTo] = useState<ProjectComment | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setReplyingTo(null);
    setContent('');
    setError(null);
    try {
      const savedName = localStorage.getItem('prophys_visitor_name');
      if (savedName) setAuthorName(savedName);
      if (!useSharedSheets) {
        const raw = localStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as ProjectComment[];
          if (Array.isArray(parsed)) setLocalComments(parsed);
        } else {
          setLocalComments([]);
        }
      }
    } catch {
      // ignore storage restrictions
    }
  }, [storageKey, useSharedSheets]);

  const combinedComments = useMemo(() => {
    const dynamicList = useSharedSheets ? sharedComments : localComments;
    const seen = new Set<string>();
    const merged: ProjectComment[] = [];
    for (const item of [...(project.initialComments || []), ...dynamicList]) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        merged.push(item);
      }
    }
    return merged;
  }, [project.initialComments, sharedComments, localComments, useSharedSheets]);

  const commentTree = useMemo(() => buildCommentTree(combinedComments), [combinedComments]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    const trimmedName = authorName.trim();
    const trimmedContent = content.trim();
    if (trimmedName.length < 2) {
      setError('Please enter your name (at least 2 characters) to post a comment.');
      return;
    }
    if (!trimmedContent) {
      setError('Please write your question or comment.');
      return;
    }

    try {
      localStorage.setItem('prophys_visitor_name', trimmedName);
    } catch {
      // ignore storage errors
    }

    if (useSharedSheets) {
      setSubmitting(true);
      try {
        const saved = await postBoothComment(engagementApiUrl, {
          slug: project.slug,
          parentId: replyingTo ? replyingTo.id : null,
          authorName: trimmedName,
          content: trimmedContent,
          isTeamReply: asTeamMember,
        });
        onSharedCommentAdded?.(saved);
        setContent('');
        setReplyingTo(null);
      } catch (err) {
        setError(
          err instanceof Error
            ? `Could not post comment: ${err.message}`
            : 'Could not save your comment right now. Please try again.'
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const nextItem: ProjectComment = {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      parentId: replyingTo ? replyingTo.id : null,
      authorName: trimmedName,
      content: trimmedContent,
      isTeamReply: asTeamMember,
      createdAt: new Date().toISOString(),
    };

    const updated = [...localComments, nextItem];
    setLocalComments(updated);
    try {
      localStorage.setItem(storageKey, JSON.stringify(updated));
    } catch {
      // ignore storage errors
    }

    setContent('');
    setReplyingTo(null);
  };

  const handleDeleteLocal = (id: string) => {
    const updated = localComments.filter((c) => c.id !== id && c.parentId !== id);
    setLocalComments(updated);
    try {
      localStorage.setItem(storageKey, JSON.stringify(updated));
    } catch {
      // ignore
    }
  };

  const renderCommentNode = (item: CommentNode, isReply = false) => {
    const isLocal = item.id.startsWith('local-');
    return (
      <div
        key={item.id}
        className={`${
          isReply
            ? 'ml-6 mt-3 border-l-2 border-blue-200 pl-4 sm:ml-10'
            : 'rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-5'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                item.isTeamReply
                  ? 'bg-[#0f2942] text-white'
                  : 'border border-slate-200 bg-slate-100 text-slate-700'
              }`}
            >
              {item.authorName.slice(0, 1).toUpperCase()}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-slate-900">{item.authorName}</span>
                {item.isTeamReply && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-[#0f2942]">
                    <BadgeCheck className="h-3.5 w-3.5 text-blue-700" />
                    Project Team
                  </span>
                )}
                <span className="text-xs text-slate-400">{formatTimestamp(item.createdAt)}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {!isReply && (
              <button
                type="button"
                onClick={() => {
                  setReplyingTo(item);
                  document
                    .getElementById('qa-composer')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-blue-700 transition hover:bg-blue-50"
              >
                <CornerDownRight className="h-3.5 w-3.5" />
                <span>Reply</span>
              </button>
            )}
            {isLocal && (
              <button
                type="button"
                onClick={() => handleDeleteLocal(item.id)}
                title="Remove comment"
                aria-label="Remove comment"
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <p className="mt-2.5 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
          {item.content}
        </p>

        {item.replies.length > 0 && (
          <div className="mt-3 space-y-3">
            {item.replies.map((rep) => renderCommentNode(rep, true))}
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="academic-card mt-10 rounded-2xl p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div className="flex items-center gap-2.5">
          <MessageSquare className="h-5 w-5 text-blue-700" />
          <h2 className="font-editorial text-xl font-bold text-[#0f2942] sm:text-2xl">
            Visitor Questions & Team Interaction
            {!useCusdis && !useGiscus ? ` (${combinedComments.length})` : ''}
          </h2>
        </div>

        <div className="flex items-center gap-2">
          {useSharedSheets && onRefreshSharedComments && (
            <button
              type="button"
              onClick={onRefreshSharedComments}
              disabled={loadingSharedComments}
              title="Refresh visitor comments"
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700 transition hover:border-blue-300 hover:text-[#0f2942] disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-blue-700 ${loadingSharedComments ? 'animate-spin' : ''}`}
              />
              <span>Refresh</span>
            </button>
          )}

          <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-[#0f2942]">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span>
              {useCusdis
                ? 'Live Guest Q&A (Cusdis)'
                : useGiscus
                  ? 'Live GitHub Discussions (Giscus)'
                  : useSharedSheets
                    ? 'Live Shared Q&A'
                    : 'Visitor Q&A Board'}
            </span>
          </div>
        </div>
      </div>

      {useCusdis ? (
        <CusdisEmbed
          appId={config.cusdisAppId!.trim()}
          host={config.cusdisHost || 'https://cusdis.com'}
          pageId={project.slug}
          pageTitle={project.projectTitle}
        />
      ) : useGiscus ? (
        <GiscusEmbed
          repo={config.giscusRepo!.trim()}
          repoId={config.giscusRepoId!.trim()}
          category={config.giscusCategory || 'Exhibition Q&A'}
          categoryId={config.giscusCategoryId!.trim()}
          term={`Booth #${project.boothNumber}: ${project.projectTitle}`}
        />
      ) : (
        <>
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-blue-200/80 bg-blue-50/60 px-4 py-3 text-xs text-slate-700">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
            <p className="leading-relaxed">
              {useSharedSheets
                ? 'Share your questions or feedback for the student team below. Comments and replies are saved and visible to all exhibition visitors.'
                : 'Share your questions or feedback for the student team below. Connect a Google Sheet Web App URL in exhibition.json to share comments across all visitors.'}
            </p>
          </div>

          {useSharedSheets && sharedCommentsError && (
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
              Could not load live comments right now ({sharedCommentsError}). Click Refresh to try
              again.
            </div>
          )}

          <form
            id="qa-composer"
            onSubmit={handleSubmit}
            className="mt-5 rounded-xl border border-slate-200 bg-slate-50/80 p-5"
          >
            {replyingTo && (
              <div className="mb-3 flex items-center justify-between rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs text-slate-800">
                <span>
                  Replying to <strong className="text-[#0f2942]">{replyingTo.authorName}</strong>:
                  &ldquo;{replyingTo.content.slice(0, 80)}
                  {replyingTo.content.length > 80 ? '...' : ''}&rdquo;
                </span>
                <button
                  type="button"
                  onClick={() => setReplyingTo(null)}
                  className="font-bold text-blue-700 hover:underline"
                >
                  Cancel reply
                </button>
              </div>
            )}

            {error && (
              <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-800">
                {error}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-12">
              <div className="sm:col-span-6">
                <label
                  htmlFor="qa-author-name"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600"
                >
                  Your Name *
                </label>
                <div className="relative mt-1">
                  <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="qa-author-name"
                    type="text"
                    required
                    maxLength={80}
                    value={authorName}
                    onChange={(e) => setAuthorName(e.target.value)}
                    placeholder="Enter your name to post a question"
                    className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                  />
                </div>
              </div>

              <div className="flex items-end pb-2 sm:col-span-6">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={asTeamMember}
                    onChange={(e) => setAsTeamMember(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-[#0f2942] focus:ring-blue-600"
                  />
                  <span>Label reply as Project Team Member</span>
                </label>
              </div>
            </div>

            <div className="mt-3">
              <label htmlFor="qa-comment-body" className="sr-only">
                Question or comment
              </label>
              <textarea
                id="qa-comment-body"
                rows={3}
                required
                maxLength={2000}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder={
                  replyingTo
                    ? `Write your reply to ${replyingTo.authorName}...`
                    : 'Ask a question about the experiment, methodology, or results, or leave feedback for the student team...'
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>

            <div className="mt-3 flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0f2942] px-5 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#173a5c] disabled:cursor-wait disabled:opacity-70 sm:text-sm"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                <span>
                  {submitting
                    ? 'Posting...'
                    : replyingTo
                      ? 'Post Reply'
                      : 'Post Comment'}
                </span>
              </button>
            </div>
          </form>

          <div className="mt-6 space-y-4">
            {useSharedSheets && loadingSharedComments && commentTree.length === 0 ? (
              <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 py-10 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-blue-700" />
                <span>Loading visitor comments...</span>
              </div>
            ) : commentTree.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 py-10 text-center text-sm text-slate-500">
                No questions or comments yet. Be the first visitor to interact with this team!
              </div>
            ) : (
              commentTree.map((c) => renderCommentNode(c))
            )}
          </div>
        </>
      )}
    </section>
  );
}
