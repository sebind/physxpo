/**
 * Static GitHub Pages Build Verification (`npm run verify`)
 * Verifies `out/` contains `.nojekyll`, `index.html`, `404.html`, every student
 * project room HTML page generated from `./projects/`, Open Graph metadata,
 * and every synced poster/video asset inside `out/project-media/`.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const outDir = path.join(rootDir, 'out');
const catalogPath = path.join(rootDir, 'src', 'generated', 'catalog.json');
const expectedBasePath = (process.env.NEXT_PUBLIC_BASE_PATH || '').replace(/\/+$/, '');

function assertFileExists(relPath) {
  const full = path.join(outDir, relPath);
  assert.ok(fs.existsSync(full), `Missing expected static file: out/${relPath}`);
  return full;
}

function run() {
  console.log(`Verifying static export in ${outDir} (basePath="${expectedBasePath}")...`);
  assert.ok(fs.existsSync(outDir), 'Missing out/ directory. Run `npm run build` first.');

  // Core GitHub Pages files
  assertFileExists('.nojekyll');
  assertFileExists('index.html');
  assertFileExists('404.html');
  assertFileExists('robots.txt');
  assertFileExists('sitemap.xml');
  assertFileExists('media/og-banner.png');

  // Ensure registration & admin pages are fully removed
  assert.ok(!fs.existsSync(path.join(outDir, 'register')), 'register/ should not exist');
  assert.ok(!fs.existsSync(path.join(outDir, 'admin')), 'admin/ should not exist');

  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  assert.ok(Array.isArray(catalog.projects) && catalog.projects.length > 0, 'Catalog has projects');
  if (catalog.settings.engagementApiUrl) {
    assert.ok(
      /^https:\/\/.+/i.test(catalog.settings.engagementApiUrl),
      'engagementApiUrl must be a valid https:// URL'
    );
  }

  const hallHtml = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8');
  assert.ok(hallHtml.includes(catalog.settings.title), 'Home page includes exhibition title');
  assert.ok(hallHtml.includes('og:image'), 'Home page includes Open Graph image tag');
  assert.ok(hallHtml.includes('twitter:card'), 'Home page includes Twitter card meta tag');
  if (catalog.settings.subtitle) {
    assert.ok(hallHtml.includes(catalog.settings.subtitle), 'Home page includes exhibition subtitle');
  }
  if (catalog.settings.department) {
    assert.ok(hallHtml.includes(catalog.settings.department), 'Home page includes department name');
  }
  if (catalog.settings.institution) {
    assert.ok(hallHtml.includes(catalog.settings.institution), 'Home page includes institution name');
  }
  if (catalog.settings.mentorName) {
    assert.ok(hallHtml.includes(catalog.settings.mentorName), 'Home page includes mentor name');
  }

  // Verify every stylesheet and script reference resolves inside out/ with expectedBasePath
  const assetRefs = [
    ...hallHtml.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"/g),
    ...hallHtml.matchAll(/<script[^>]+src="([^"]+)"/g),
  ].map((m) => m[1]);
  assert.ok(assetRefs.length > 0, 'Home page includes CSS/JS assets');
  for (const ref of assetRefs) {
    if (/^https?:\/\//i.test(ref)) continue;
    if (expectedBasePath) {
      assert.ok(
        ref.startsWith(`${expectedBasePath}/`),
        `Asset ref "${ref}" must start with basePath "${expectedBasePath}/"`
      );
    }
    const rel = expectedBasePath ? ref.slice(expectedBasePath.length) : ref;
    assertFileExists(rel.replace(/^\/+/, ''));
  }

  if (expectedBasePath) {
    const doubled = `${expectedBasePath}${expectedBasePath}`;
    assert.ok(!hallHtml.includes(doubled), `Home page should not contain duplicated basePath (${doubled})`);
  }

  for (const project of catalog.projects) {
    const roomHtmlPath = assertFileExists(`projects/${project.slug}/index.html`);
    const roomHtml = fs.readFileSync(roomHtmlPath, 'utf8');

    if (expectedBasePath) {
      const doubled = `${expectedBasePath}${expectedBasePath}`;
      assert.ok(!roomHtml.includes(doubled), `Room HTML for ${project.slug} should not contain duplicated basePath (${doubled})`);
    }

    assert.ok(roomHtml.includes(project.projectTitle), `Room HTML contains title for ${project.slug}`);
    assert.ok(roomHtml.includes(project.teamName), `Room HTML contains team name for ${project.slug}`);
    assert.ok(roomHtml.includes('og:title'), `Room HTML includes Open Graph meta tags for ${project.slug}`);

    if (project.posterUrl.startsWith('/')) {
      assertFileExists(project.posterUrl.replace(/^\/+/, ''));
      const expectedSrc = `${expectedBasePath}${project.posterUrl}`;
      assert.ok(
        roomHtml.includes(expectedSrc),
        `Room HTML prefixes poster URL with basePath (${expectedSrc})`
      );
    }

    if (project.videoType === 'file' && project.videoUrl.startsWith('/')) {
      assertFileExists(project.videoUrl.replace(/^\/+/, ''));
    }
  }

  console.log(
    `ALL STATIC GITHUB PAGES CHECKS PASSED! (${catalog.projects.length} project rooms verified)`
  );
}

run();
