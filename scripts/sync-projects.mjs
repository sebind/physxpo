/**
 * Syncs student project folders from `./projects/` into:
 *  - `src/generated/catalog.json` (typed static catalog read by Next.js)
 *  - `public/project-media/<slug>/` (copied URL-safe poster & video files for GitHub Pages)
 *
 * Folders starting with `_` or `.` (such as `projects/_template`) are ignored.
 */
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const projectsDir = path.join(rootDir, 'projects');
const publicMediaOutDir = path.join(rootDir, 'public', 'project-media');
const generatedDir = path.join(rootDir, 'src', 'generated');
const generatedCatalogPath = path.join(generatedDir, 'catalog.json');

const POSTER_EXTS = ['.png', '.jpg', '.jpeg', '.webp', '.pdf'];
const VIDEO_EXTS = ['.mp4', '.webm'];

function detectVideoType(url) {
  const lower = url.toLowerCase();
  if (lower.includes('youtube.com') || lower.includes('youtu.be')) return 'youtube';
  if (lower.includes('drive.google.com')) return 'drive';
  return 'file';
}

function findMediaFile(dir, allowedExts, preferredPrefix) {
  const files = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .filter((name) => allowedExts.includes(path.extname(name).toLowerCase()))
    .sort((a, b) => a.localeCompare(b));

  if (files.length === 0) return null;
  const preferred = files.find((name) =>
    path.basename(name, path.extname(name)).toLowerCase().startsWith(preferredPrefix)
  );
  return preferred || files[0];
}

function run() {
  if (!fs.existsSync(projectsDir)) {
    throw new Error(`Projects directory not found at ${projectsDir}`);
  }

  const exhibitionJsonPath = path.join(projectsDir, 'exhibition.json');
  const rawSettings = fs.existsSync(exhibitionJsonPath)
    ? JSON.parse(fs.readFileSync(exhibitionJsonPath, 'utf8'))
    : {};

  const settings = {
    title: String(rawSettings.title || 'PhysXpo: A Virtual Exhibition of Student Physics Projects').trim(),
    subtitle: String(rawSettings.subtitle || 'Physics (23IM/IL102)').trim(),
    department: String(rawSettings.department || 'Department of Physics').trim(),
    institution: String(
      rawSettings.institution || 'PSG Institute of Advanced Studies, Coimbatore'
    ).trim(),
    mentorName: String(rawSettings.mentorName || '').trim(),
    bannerText: String(rawSettings.bannerText || '').trim(),
    engagementApiUrl: String(rawSettings.engagementApiUrl || '').trim(),
    comments: {
      provider: rawSettings.comments?.provider || 'local',
      cusdisAppId: String(rawSettings.comments?.cusdisAppId || '').trim(),
      cusdisHost: String(rawSettings.comments?.cusdisHost || 'https://cusdis.com').trim(),
      giscusRepo: String(rawSettings.comments?.giscusRepo || '').trim(),
      giscusRepoId: String(rawSettings.comments?.giscusRepoId || '').trim(),
      giscusCategory: String(rawSettings.comments?.giscusCategory || 'Exhibition Q&A').trim(),
      giscusCategoryId: String(rawSettings.comments?.giscusCategoryId || '').trim(),
    },
  };

  // Clean output folder before copying fresh media assets
  fs.rmSync(publicMediaOutDir, { recursive: true, force: true });
  fs.mkdirSync(publicMediaOutDir, { recursive: true });
  fs.mkdirSync(generatedDir, { recursive: true });

  const folderEntries = fs
    .readdirSync(projectsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_') && !entry.name.startsWith('.'))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  const projects = [];
  const seenSlugs = new Set();
  const seenBoothNumbers = new Set();

  folderEntries.forEach((folder, idx) => {
    const folderPath = path.join(projectsDir, folder.name);
    const metaPath = path.join(folderPath, 'project.json');
    if (!fs.existsSync(metaPath)) {
      console.warn(`Skipping projects/${folder.name} (missing project.json)`);
      return;
    }

    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    if (!meta.projectTitle || !String(meta.projectTitle).trim()) {
      throw new Error(`Missing required "projectTitle" in projects/${folder.name}/project.json`);
    }
    const boothNumber = Number(meta.boothNumber) || idx + 1;
    if (seenBoothNumbers.has(boothNumber)) {
      console.warn(`Warning: duplicate boothNumber ${boothNumber} in projects/${folder.name}`);
    }
    seenBoothNumbers.add(boothNumber);
    const slug = String(meta.slug || folder.name)
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '');

    if (!slug) {
      throw new Error(`Invalid empty slug for folder projects/${folder.name}`);
    }
    if (seenSlugs.has(slug)) {
      throw new Error(`Duplicate project slug "${slug}" found in projects/${folder.name}`);
    }
    seenSlugs.add(slug);

    const destFolder = path.join(publicMediaOutDir, slug);
    fs.mkdirSync(destFolder, { recursive: true });

    // Resolve poster: explicit filename in project.json OR auto-detected in folder
    // Copied using URL-safe normalized name (`poster<ext>`) so spaces/special chars never break URLs
    const posterFileName = meta.poster || findMediaFile(folderPath, POSTER_EXTS, 'poster');
    let posterUrl = '/media/og-banner.png';
    let posterType = 'image';

    if (posterFileName) {
      if (/^https?:\/\//i.test(posterFileName)) {
        posterUrl = posterFileName.trim();
        posterType = posterUrl.toLowerCase().endsWith('.pdf') ? 'pdf' : 'image';
      } else {
        const srcPoster = path.join(folderPath, posterFileName);
        if (!fs.existsSync(srcPoster)) {
          throw new Error(`Poster file "${posterFileName}" not found in projects/${folder.name}`);
        }
        const ext = path.extname(posterFileName).toLowerCase();
        const safePosterName = `poster${ext}`;
        fs.copyFileSync(srcPoster, path.join(destFolder, safePosterName));
        posterUrl = `/project-media/${slug}/${safePosterName}`;
        posterType = ext === '.pdf' ? 'pdf' : 'image';
      }
    }

    // Resolve demo video: explicit local file, external YouTube/Drive URL, OR auto-detected .mp4/.webm
    const autoVideoFile = findMediaFile(folderPath, VIDEO_EXTS, 'demo');
    let videoType = 'youtube';
    let videoUrl = '';

    if (meta.video && !/^https?:\/\//i.test(meta.video)) {
      const srcVideo = path.join(folderPath, meta.video);
      if (!fs.existsSync(srcVideo)) {
        throw new Error(`Video file "${meta.video}" not found in projects/${folder.name}`);
      }
      const ext = path.extname(meta.video).toLowerCase();
      const safeVideoName = `demo${ext}`;
      fs.copyFileSync(srcVideo, path.join(destFolder, safeVideoName));
      videoType = 'file';
      videoUrl = `/project-media/${slug}/${safeVideoName}`;
    } else if (meta.videoUrl && /^https?:\/\//i.test(meta.videoUrl)) {
      videoType = detectVideoType(meta.videoUrl);
      videoUrl = meta.videoUrl.trim();
    } else if (autoVideoFile) {
      const ext = path.extname(autoVideoFile).toLowerCase();
      const safeVideoName = `demo${ext}`;
      fs.copyFileSync(path.join(folderPath, autoVideoFile), path.join(destFolder, safeVideoName));
      videoType = 'file';
      videoUrl = `/project-media/${slug}/${safeVideoName}`;
    }

    const members = Array.isArray(meta.members)
      ? meta.members
          .map((m) => ({
            name: String(m?.name || '').trim(),
            rollNo: String(m?.rollNo || '').trim(),
            ...(m?.email ? { email: String(m.email).trim() } : {}),
            ...(m?.isLead ? { isLead: true } : {}),
          }))
          .filter((m) => m.name.length > 0)
      : [];

    projects.push({
      slug,
      boothNumber: Number(meta.boothNumber) || idx + 1,
      teamName: String(meta.teamName || `Team ${idx + 1}`).trim(),
      projectTitle: String(meta.projectTitle || folder.name).trim(),
      topicTag: String(meta.topicTag || 'Student Research').trim(),
      ...(meta.mentorName ? { mentorName: String(meta.mentorName).trim() } : {}),
      abstract: String(meta.abstract || '').trim(),
      members,
      posterUrl,
      posterType,
      videoType,
      videoUrl,
      initialComments: Array.isArray(meta.initialComments) ? meta.initialComments : [],
    });
  });

  projects.sort((a, b) => a.boothNumber - b.boothNumber);

  fs.writeFileSync(
    generatedCatalogPath,
    JSON.stringify({ settings, projects }, null, 2),
    'utf8'
  );
  console.log(`Synced ${projects.length} project room(s) from ./projects/ -> src/generated/catalog.json`);
}

run();
