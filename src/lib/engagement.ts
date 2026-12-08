import type { ProjectComment } from './types';

const VISITOR_ID_KEY = 'prophys_visitor_id';
const REQUEST_TIMEOUT_MS = 15000;
let memoryVisitorId: string | null = null;

export interface BoothEngagementPayload {
  applaudCount: number;
  applauded: boolean;
  comments: ProjectComment[];
}

export function isEngagementApiConfigured(apiUrl?: string): apiUrl is string {
  return Boolean(apiUrl && /^https:\/\/.+/i.test(apiUrl.trim()));
}

function generateVisitorId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? `v_${crypto.randomUUID().replace(/-/g, '')}`
    : `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

export function getOrCreateVisitorId(): string {
  try {
    const existing = localStorage.getItem(VISITOR_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,80}$/.test(existing)) {
      memoryVisitorId = existing;
      return existing;
    }
    const generated = memoryVisitorId || generateVisitorId();
    memoryVisitorId = generated;
    localStorage.setItem(VISITOR_ID_KEY, generated);
    return generated;
  } catch {
    if (!memoryVisitorId) {
      memoryVisitorId = generateVisitorId();
    }
    return memoryVisitorId;
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  externalSignal?: AbortSignal
): Promise<Response> {
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (!externalSignal?.aborted && controller.signal.aborted) {
      throw new Error('Request timed out. Please try again.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

export async function fetchBoothEngagement(
  apiUrl: string,
  slug: string,
  visitorId: string,
  signal?: AbortSignal
): Promise<BoothEngagementPayload> {
  const url = new URL(apiUrl.trim());
  url.searchParams.set('action', 'booth');
  url.searchParams.set('slug', slug);
  if (visitorId) url.searchParams.set('visitorId', visitorId);

  const res = await fetchWithTimeout(
    url.toString(),
    {
      method: 'GET',
      redirect: 'follow',
      cache: 'no-store',
    },
    signal
  );

  if (!res.ok) {
    throw new Error(`Request failed (${res.status})`);
  }

  const data = (await res.json()) as {
    ok?: boolean;
    error?: string;
    applaudCount?: number;
    applauded?: boolean;
    comments?: ProjectComment[];
  };

  if (!data.ok) {
    throw new Error(data.error || 'Failed to load booth engagement data.');
  }

  return {
    applaudCount: typeof data.applaudCount === 'number' && data.applaudCount >= 0 ? data.applaudCount : 0,
    applauded: Boolean(data.applauded),
    comments: Array.isArray(data.comments) ? data.comments : [],
  };
}

export async function setBoothApplaud(
  apiUrl: string,
  payload: { slug: string; visitorId: string; applauded: boolean }
): Promise<{ applauded: boolean; applaudCount: number }> {
  // Use text/plain to avoid CORS preflight (OPTIONS) which Apps Script Web Apps do not support
  const res = await fetchWithTimeout(apiUrl.trim(), {
    method: 'POST',
    redirect: 'follow',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({
      action: 'set_applaud',
      slug: payload.slug,
      visitorId: payload.visitorId,
      applauded: payload.applauded,
    }),
  });

  if (!res.ok) {
    throw new Error(`Applaud request failed (${res.status})`);
  }

  const data = (await res.json()) as {
    ok?: boolean;
    error?: string;
    applauded?: boolean;
    applaudCount?: number;
  };

  if (!data.ok) {
    throw new Error(data.error || 'Could not save applaud.');
  }

  return {
    applauded: Boolean(data.applauded),
    applaudCount:
      typeof data.applaudCount === 'number' && data.applaudCount >= 0 ? data.applaudCount : 0,
  };
}

export async function postBoothComment(
  apiUrl: string,
  payload: {
    slug: string;
    parentId: string | null;
    authorName: string;
    content: string;
    isTeamReply: boolean;
  }
): Promise<ProjectComment> {
  // Use text/plain to avoid CORS preflight (OPTIONS) which Apps Script Web Apps do not support
  const res = await fetchWithTimeout(apiUrl.trim(), {
    method: 'POST',
    redirect: 'follow',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({
      action: 'add_comment',
      slug: payload.slug,
      parentId: payload.parentId || '',
      authorName: payload.authorName,
      content: payload.content,
      isTeamReply: payload.isTeamReply,
    }),
  });

  if (!res.ok) {
    throw new Error(`Comment request failed (${res.status})`);
  }

  const data = (await res.json()) as {
    ok?: boolean;
    error?: string;
    comment?: ProjectComment;
  };

  if (!data.ok || !data.comment) {
    throw new Error(data.error || 'Could not save comment.');
  }

  return data.comment;
}
