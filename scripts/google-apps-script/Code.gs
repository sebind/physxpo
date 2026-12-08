/**
 * PhysXpo Virtual Exhibition — Google Sheets Engagement Backend (Apps Script)
 *
 * Stores shared visitor Comments and per-visitor Applaud counts for all booths
 * on a static GitHub Pages site with zero visitor login required.
 *
 * SETUP (2 minutes):
 * 1. Open Google Sheets (https://sheets.new) and create a new spreadsheet
 *    (e.g. "PhysXpo 2026 Engagement").
 * 2. Click Extensions -> Apps Script.
 * 3. Delete any starter code and paste this entire file, then Save.
 * 4. Click Deploy -> New deployment -> Select type: Web app.
 *      - Description: PhysXpo Engagement API
 *      - Execute as: Me
 *      - Who has access: Anyone
 * 5. Click Deploy, authorize when prompted, and copy the Web App URL
 *    (looks like: https://script.google.com/macros/s/.../exec).
 * 6. Paste that URL into projects/exhibition.json -> "engagementApiUrl",
 *    then commit and push to GitHub.
 */

var COMMENTS_SHEET = 'Comments';
var APPLAUDS_SHEET = 'Applauds';

var COMMENTS_HEADERS = [
  'id',
  'slug',
  'parentId',
  'authorName',
  'content',
  'isTeamReply',
  'createdAt',
];

var APPLAUDS_HEADERS = ['slug', 'visitorId', 'createdAt'];

function getOrCreateSheet(name, headers) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  } else if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  }
  return sheet;
}

function appendPlainTextRow(sheet, values) {
  var nextRow = sheet.getLastRow() + 1;
  var range = sheet.getRange(nextRow, 1, 1, values.length);
  // Plain-text format prevents spreadsheet formula injection from visitor text
  range.setNumberFormat('@');
  range.setValues([values.map(function (v) { return String(v == null ? '' : v); })]);
}

function jsonResponse(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function isValidSlug(slug) {
  return typeof slug === 'string' && /^[a-z0-9-]{1,64}$/.test(slug);
}

function isValidVisitorId(visitorId) {
  return typeof visitorId === 'string' && /^[a-zA-Z0-9_-]{8,80}$/.test(visitorId);
}

function getBoothApplaudState(applaudsSheet, slug, visitorId) {
  var lastRow = applaudsSheet.getLastRow();
  if (lastRow <= 1) {
    return { applaudCount: 0, applauded: false };
  }

  var rows = applaudsSheet.getRange(2, 1, lastRow - 1, 3).getValues();
  var seenVisitors = {};
  var count = 0;
  var applauded = false;

  for (var i = 0; i < rows.length; i++) {
    var rowSlug = String(rows[i][0] || '').trim();
    var rowVisitor = String(rows[i][1] || '').trim();
    if (rowSlug === slug && rowVisitor && !seenVisitors[rowVisitor]) {
      seenVisitors[rowVisitor] = true;
      count++;
      if (visitorId && rowVisitor === visitorId) {
        applauded = true;
      }
    }
  }

  return { applaudCount: count, applauded: applauded };
}

function getBoothComments(commentsSheet, slug) {
  var lastRow = commentsSheet.getLastRow();
  if (lastRow <= 1) return [];

  var rows = commentsSheet.getRange(2, 1, lastRow - 1, 7).getValues();
  var comments = [];

  for (var i = 0; i < rows.length; i++) {
    var rowSlug = String(rows[i][1] || '').trim();
    if (rowSlug !== slug) continue;

    var id = String(rows[i][0] || '').trim();
    var authorName = String(rows[i][3] || '').trim();
    var content = String(rows[i][4] || '');
    if (!id || !authorName || !content) continue;

    var parentId = String(rows[i][2] || '').trim();
    var isTeamRaw = String(rows[i][5] || '').trim().toLowerCase();
    var createdAt = String(rows[i][6] || '').trim();

    comments.push({
      id: id,
      parentId: parentId || null,
      authorName: authorName,
      content: content,
      isTeamReply: isTeamRaw === 'true' || isTeamRaw === '1',
      createdAt: createdAt || new Date().toISOString(),
    });
  }

  return comments;
}

function doGet(e) {
  try {
    var params = (e && e.parameter) || {};
    var action = String(params.action || '').trim();

    if (action === 'booth') {
      var slug = String(params.slug || '').trim().toLowerCase();
      var visitorId = String(params.visitorId || '').trim();
      if (!isValidSlug(slug)) {
        return jsonResponse({ ok: false, error: 'Invalid booth slug.' });
      }

      var commentsSheet = getOrCreateSheet(COMMENTS_SHEET, COMMENTS_HEADERS);
      var applaudsSheet = getOrCreateSheet(APPLAUDS_SHEET, APPLAUDS_HEADERS);
      var applaudState = getBoothApplaudState(applaudsSheet, slug, visitorId);
      var comments = getBoothComments(commentsSheet, slug);

      return jsonResponse({
        ok: true,
        slug: slug,
        applaudCount: applaudState.applaudCount,
        applauded: applaudState.applauded,
        comments: comments,
      });
    }

    if (action === 'counts') {
      var cSheet = getOrCreateSheet(COMMENTS_SHEET, COMMENTS_HEADERS);
      var aSheet = getOrCreateSheet(APPLAUDS_SHEET, APPLAUDS_HEADERS);
      var counts = {};

      if (aSheet.getLastRow() > 1) {
        var aRows = aSheet.getRange(2, 1, aSheet.getLastRow() - 1, 2).getValues();
        var seen = {};
        for (var i = 0; i < aRows.length; i++) {
          var s = String(aRows[i][0] || '').trim();
          var v = String(aRows[i][1] || '').trim();
          if (!s || !v) continue;
          var key = s + '|' + v;
          if (seen[key]) continue;
          seen[key] = true;
          if (!counts[s]) counts[s] = { applauds: 0, comments: 0 };
          counts[s].applauds++;
        }
      }

      if (cSheet.getLastRow() > 1) {
        var cRows = cSheet.getRange(2, 1, cSheet.getLastRow() - 1, 2).getValues();
        for (var j = 0; j < cRows.length; j++) {
          var cs = String(cRows[j][1] || '').trim();
          if (!cs) continue;
          if (!counts[cs]) counts[cs] = { applauds: 0, comments: 0 };
          counts[cs].comments++;
        }
      }

      return jsonResponse({ ok: true, counts: counts });
    }

    return jsonResponse({
      ok: true,
      service: 'physxpo-engagement',
      message: 'PhysXpo Google Sheets Engagement API is running.',
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);

    var rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var body = JSON.parse(rawBody);
    var action = String(body.action || '').trim();
    var slug = String(body.slug || '').trim().toLowerCase();

    if (!isValidSlug(slug)) {
      return jsonResponse({ ok: false, error: 'Invalid booth slug.' });
    }

    if (action === 'add_comment') {
      var authorName = String(body.authorName || '').trim();
      var content = String(body.content || '').trim();
      var parentId = body.parentId ? String(body.parentId).trim() : '';
      var isTeamReply = Boolean(body.isTeamReply);

      if (authorName.length < 2 || authorName.length > 80) {
        return jsonResponse({
          ok: false,
          error: 'Name must be between 2 and 80 characters.',
        });
      }
      if (content.length < 1 || content.length > 2000) {
        return jsonResponse({
          ok: false,
          error: 'Comment must be between 1 and 2000 characters.',
        });
      }

      var commentsSheet = getOrCreateSheet(COMMENTS_SHEET, COMMENTS_HEADERS);
      var id = 'c-' + Date.now() + '-' + Utilities.getUuid().slice(0, 8);
      var createdAt = new Date().toISOString();

      appendPlainTextRow(commentsSheet, [
        id,
        slug,
        parentId,
        authorName,
        content,
        isTeamReply ? 'true' : 'false',
        createdAt,
      ]);

      return jsonResponse({
        ok: true,
        comment: {
          id: id,
          parentId: parentId || null,
          authorName: authorName,
          content: content,
          isTeamReply: isTeamReply,
          createdAt: createdAt,
        },
      });
    }

    if (action === 'set_applaud') {
      var visitorId = String(body.visitorId || '').trim();
      var desired = Boolean(body.applauded);

      if (!isValidVisitorId(visitorId)) {
        return jsonResponse({ ok: false, error: 'Invalid visitor identifier.' });
      }

      var applaudsSheet = getOrCreateSheet(APPLAUDS_SHEET, APPLAUDS_HEADERS);
      var lastRow = applaudsSheet.getLastRow();
      var matchingRows = [];

      if (lastRow > 1) {
        var rows = applaudsSheet.getRange(2, 1, lastRow - 1, 2).getValues();
        for (var i = 0; i < rows.length; i++) {
          if (
            String(rows[i][0] || '').trim() === slug &&
            String(rows[i][1] || '').trim() === visitorId
          ) {
            matchingRows.push(i + 2);
          }
        }
      }

      if (desired) {
        if (matchingRows.length === 0) {
          appendPlainTextRow(applaudsSheet, [slug, visitorId, new Date().toISOString()]);
        }
      } else {
        for (var k = matchingRows.length - 1; k >= 0; k--) {
          applaudsSheet.deleteRow(matchingRows[k]);
        }
      }

      var updatedState = getBoothApplaudState(applaudsSheet, slug, visitorId);
      return jsonResponse({
        ok: true,
        slug: slug,
        applauded: updatedState.applauded,
        applaudCount: updatedState.applaudCount,
      });
    }

    return jsonResponse({ ok: false, error: 'Unknown action.' });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err && err.message ? err.message : err) });
  } finally {
    try {
      lock.releaseLock();
    } catch (ignore) {}
  }
}
