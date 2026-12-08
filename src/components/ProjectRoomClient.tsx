'use client';

import {
  ArrowLeft,
  ArrowRight,
  Film,
  GraduationCap,
  Heart,
  Share2,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchBoothEngagement,
  getOrCreateVisitorId,
  isEngagementApiConfigured,
  setBoothApplaud,
} from '@/lib/engagement';
import { formatTeamLabel, resolveVideoSource } from '@/lib/paths';
import type { ExhibitionSettings, Project, ProjectComment } from '@/lib/types';
import { CommentsSection } from './CommentsSection';
import { PosterViewer } from './PosterViewer';
import { ShareModal } from './ShareModal';

export interface AdjacentBooth {
  slug: string;
  boothNumber: number;
  projectTitle: string;
}

export function ProjectRoomClient({
  project,
  settings,
  prevProject = null,
  nextProject = null,
}: {
  project: Project;
  settings: ExhibitionSettings;
  prevProject?: AdjacentBooth | null;
  nextProject?: AdjacentBooth | null;
}) {
  const engagementApiUrl = isEngagementApiConfigured(settings.engagementApiUrl)
    ? settings.engagementApiUrl.trim()
    : '';

  const [applauded, setApplauded] = useState(false);
  const [applaudCount, setApplaudCount] = useState<number | null>(engagementApiUrl ? null : 0);
  const [applaudSaving, setApplaudSaving] = useState(false);
  const [applaudError, setApplaudError] = useState<string | null>(null);
  const [sharedComments, setSharedComments] = useState<ProjectComment[]>([]);
  const [loadingEngagement, setLoadingEngagement] = useState(Boolean(engagementApiUrl));
  const [engagementError, setEngagementError] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const applaudVersionRef = useRef(0);

  const loadSharedEngagement = useCallback(
    async (signal?: AbortSignal) => {
      if (!engagementApiUrl) return;
      setLoadingEngagement(true);
      setEngagementError(null);
      const versionAtStart = applaudVersionRef.current;
      try {
        const visitorId = getOrCreateVisitorId();
        const data = await fetchBoothEngagement(engagementApiUrl, project.slug, visitorId, signal);
        if (signal?.aborted) return;

        setSharedComments(data.comments);
        if (applaudVersionRef.current === versionAtStart) {
          setApplaudCount(data.applaudCount);
          setApplauded(data.applauded);
          try {
            localStorage.setItem(`prophys_applauded_${project.slug}`, data.applauded ? '1' : '0');
          } catch {
            // ignore
          }
        }
      } catch (err) {
        if (signal?.aborted) return;
        setEngagementError(
          err instanceof Error ? err.message : 'Unable to sync live comments right now.'
        );
      } finally {
        if (!signal?.aborted) {
          setLoadingEngagement(false);
        }
      }
    },
    [engagementApiUrl, project.slug]
  );

  useEffect(() => {
    let savedLocal = false;
    try {
      savedLocal = localStorage.getItem(`prophys_applauded_${project.slug}`) === '1';
      setApplauded(savedLocal);
    } catch {
      // ignore
    }

    setSharedComments([]);
    setApplaudError(null);
    setEngagementError(null);

    if (!engagementApiUrl) {
      setApplaudCount(savedLocal ? 1 : 0);
      setLoadingEngagement(false);
      return;
    }

    setApplaudCount(null);
    const controller = new AbortController();
    void loadSharedEngagement(controller.signal);
    return () => controller.abort();
  }, [engagementApiUrl, loadSharedEngagement, project.slug]);

  const toggleApplause = async () => {
    if (applaudSaving) return;
    setApplaudError(null);

    const prevApplauded = applauded;
    const prevCount = applaudCount;
    const nextApplauded = !prevApplauded;
    const optimisticCount = Math.max(0, (prevCount ?? 0) + (nextApplauded ? 1 : -1));

    applaudVersionRef.current += 1;
    setApplauded(nextApplauded);
    setApplaudCount(optimisticCount);
    try {
      localStorage.setItem(`prophys_applauded_${project.slug}`, nextApplauded ? '1' : '0');
    } catch {
      // ignore
    }

    if (!engagementApiUrl) return;

    setApplaudSaving(true);
    try {
      const visitorId = getOrCreateVisitorId();
      const result = await setBoothApplaud(engagementApiUrl, {
        slug: project.slug,
        visitorId,
        applauded: nextApplauded,
      });
      setApplauded(result.applauded);
      setApplaudCount(result.applaudCount);
      try {
        localStorage.setItem(`prophys_applauded_${project.slug}`, result.applauded ? '1' : '0');
      } catch {
        // ignore
      }
    } catch {
      setApplauded(prevApplauded);
      setApplaudCount(prevCount);
      setApplaudError('Could not save applaud. Please try again.');
      try {
        localStorage.setItem(`prophys_applauded_${project.slug}`, prevApplauded ? '1' : '0');
      } catch {
        // ignore
      }
    } finally {
      setApplaudSaving(false);
    }
  };

  const handleSharedCommentAdded = useCallback((newComment: ProjectComment) => {
    setSharedComments((prev) =>
      prev.some((c) => c.id === newComment.id) ? prev : [...prev, newComment]
    );
  }, []);

  const boothLabel = `Booth #${String(project.boothNumber).padStart(2, '0')}`;
  const video = resolveVideoSource(project.videoType, project.videoUrl);
  const posterImageUrl = project.posterType === 'image' ? project.posterUrl : null;
  const displayMentor = project.mentorName || settings.mentorName;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Top Breadcrumb */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-blue-300 hover:text-[#0f2942]"
        >
          <ArrowLeft className="h-4 w-4 text-blue-700" />
          <span>Back to All Exhibition Rooms</span>
        </Link>
      </div>

      {/* Booth Room Header */}
      <section className="academic-card relative overflow-hidden rounded-2xl p-6 sm:p-8">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#0f2942] via-blue-700 to-sky-600" />

        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-start">
          <div className="max-w-4xl">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="rounded-lg bg-[#0f2942] px-3 py-1 text-xs font-bold tracking-wider text-white">
                {boothLabel}
              </span>
              <span className="rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">
                {project.topicTag}
              </span>
            </div>

            <h1 className="font-editorial mt-3.5 text-2xl font-bold tracking-tight text-[#0f2942] sm:text-4xl">
              {project.projectTitle}
            </h1>

            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-600">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#0f2942]">
                <Users className="h-4 w-4 text-blue-700" />
                {formatTeamLabel(project.teamName)}
              </span>
              {displayMentor && (
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
                  <GraduationCap className="h-4 w-4 text-blue-700" />
                  <span>Mentor: {displayMentor}</span>
                </span>
              )}
            </div>
          </div>

          {/* Room Action Buttons */}
          <div className="flex flex-col items-start gap-1.5 lg:shrink-0 lg:items-end">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                aria-pressed={applauded}
                disabled={applaudSaving}
                onClick={toggleApplause}
                className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold transition disabled:cursor-wait disabled:opacity-80 sm:text-sm ${
                  applauded
                    ? 'border-rose-200 bg-rose-50 text-rose-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-rose-200 hover:bg-rose-50/50 hover:text-rose-700'
                }`}
              >
                <Heart className={`h-4 w-4 ${applauded ? 'fill-current text-rose-600' : ''}`} />
                <span>{applauded ? 'Applauded' : 'Applaud Project'}</span>
                <span
                  aria-label={`${applaudCount ?? 0} applauds`}
                  className={`inline-flex min-w-[1.5rem] items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                    applauded ? 'bg-rose-200/80 text-rose-800' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {applaudCount === null ? '…' : applaudCount}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setShareOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0f2942] px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#173a5c] sm:text-sm"
              >
                <Share2 className="h-4 w-4" />
                <span>Share Room</span>
              </button>
            </div>
            {applaudError && (
              <p role="alert" className="text-xs font-medium text-rose-700">
                {applaudError}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Main Split-Stage Showcase: Video + Abstract + Roster on Left, Poster on Right */}
      <div className="mt-8 grid gap-8 lg:grid-cols-12">
        {/* Left Column (7 cols) */}
        <div className="space-y-8 lg:col-span-7">
          {/* Demo Video Stage */}
          <div className="academic-card overflow-hidden rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/90 px-4 py-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0f2942]">
                <Film className="h-4 w-4 text-blue-700" />
                <span>Project Demo Video</span>
              </div>
              <span className="text-[11px] font-medium text-slate-500">
                {video.mode === 'invalid'
                  ? 'Coming Soon'
                  : project.videoType === 'youtube'
                    ? 'YouTube Stream'
                    : project.videoType === 'drive'
                      ? 'Google Drive Video'
                      : 'Direct Exhibition Video'}
              </span>
            </div>

            <div
              className={`aspect-video w-full ${
                video.mode === 'invalid' ? 'bg-slate-50' : 'bg-slate-900'
              }`}
            >
              {video.mode === 'iframe' ? (
                <iframe
                  src={video.src}
                  title={`${project.projectTitle} Demo Video`}
                  className="h-full w-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : video.mode === 'video' ? (
                <video
                  key={video.src}
                  src={video.src}
                  controls
                  preload="metadata"
                  playsInline
                  className="h-full w-full"
                />
              ) : (
                <div className="flex h-full flex-col items-center justify-center p-6 text-center text-sm text-slate-500">
                  <Film className="mb-2 h-8 w-8 text-slate-300" />
                  <p className="font-semibold text-slate-700">Demo video coming soon</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Explore the high-resolution project poster and abstract in the meantime.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Abstract Card */}
          <div className="academic-card rounded-2xl p-6 sm:p-7">
            <h2 className="text-xs font-bold uppercase tracking-wider text-blue-700">
              Project Abstract
            </h2>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-slate-700 sm:text-base">
              {project.abstract}
            </p>
          </div>

          {/* Student Team Roster Card */}
          <div className="academic-card rounded-2xl p-6 sm:p-7">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-blue-700">
                Student Team Roster — {project.teamName}
              </h2>
              <span className="text-xs font-semibold text-slate-500">
                {project.members.length} {project.members.length === 1 ? 'Student' : 'Students'}
              </span>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {project.members.map((member, i) => (
                <div
                  key={`${member.name}-${member.rollNo || i}`}
                  className="flex items-center gap-3 rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0f2942] text-sm font-bold text-white">
                    {member.name.slice(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-bold text-slate-900">
                        {member.name}
                      </span>
                      {member.isLead && (
                        <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-800">
                          Lead
                        </span>
                      )}
                    </div>
                    {member.rollNo && (
                      <div className="mt-0.5 text-xs font-mono text-slate-500">
                        Roll No: {member.rollNo}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column (5 cols): Interactive Project Poster */}
        <div className="lg:col-span-5">
          <div className="lg:sticky lg:top-20">
            <PosterViewer
              posterUrl={project.posterUrl}
              posterType={project.posterType}
              projectTitle={project.projectTitle}
            />
          </div>
        </div>
      </div>

      {/* Visitor Q&A Section */}
      <CommentsSection
        project={project}
        config={settings.comments}
        engagementApiUrl={engagementApiUrl}
        sharedComments={sharedComments}
        loadingSharedComments={loadingEngagement}
        sharedCommentsError={engagementError}
        onRefreshSharedComments={() => void loadSharedEngagement()}
        onSharedCommentAdded={handleSharedCommentAdded}
      />

      {/* Adjacent Booth Navigation */}
      {(prevProject || nextProject) && (
        <nav
          aria-label="Adjacent exhibition rooms"
          className="mt-8 grid gap-4 sm:grid-cols-2"
        >
          {prevProject ? (
            <Link
              href={`/projects/${prevProject.slug}/`}
              className="academic-card group flex items-center gap-3 rounded-2xl p-4 transition hover:border-blue-300 hover:shadow-md"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[#0f2942] transition group-hover:bg-blue-50 group-hover:text-blue-700">
                <ArrowLeft className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Previous — Booth #{String(prevProject.boothNumber).padStart(2, '0')}
                </div>
                <div className="font-editorial truncate text-sm font-bold text-[#0f2942] group-hover:text-blue-700">
                  {prevProject.projectTitle}
                </div>
              </div>
            </Link>
          ) : (
            <div className="hidden sm:block" />
          )}

          {nextProject && (
            <Link
              href={`/projects/${nextProject.slug}/`}
              className="academic-card group flex items-center justify-between gap-3 rounded-2xl p-4 text-right transition hover:border-blue-300 hover:shadow-md"
            >
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Next — Booth #{String(nextProject.boothNumber).padStart(2, '0')}
                </div>
                <div className="font-editorial truncate text-sm font-bold text-[#0f2942] group-hover:text-blue-700">
                  {nextProject.projectTitle}
                </div>
              </div>
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[#0f2942] transition group-hover:bg-blue-50 group-hover:text-blue-700">
                <ArrowRight className="h-4 w-4" />
              </div>
            </Link>
          )}
        </nav>
      )}

      {/* Social Media & Instagram QR Story Share Modal */}
      <ShareModal
        isOpen={shareOpen}
        onClose={() => setShareOpen(false)}
        sharePath={`/projects/${project.slug}/`}
        title={project.projectTitle}
        subtitle={project.abstract.slice(0, 160)}
        exhibitionTitle={settings.title}
        boothLabel={boothLabel}
        teamName={project.teamName}
        posterImageUrl={posterImageUrl}
      />
    </div>
  );
}
