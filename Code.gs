/**
 * MBC 2027 New Testament reading tracker.
 *
 * Participant sync writes to Participants and Book Reflections. The admin
 * dashboard reads those tabs through a JSONP endpoint protected by the
 * ADMIN_ACCESS_KEY Script Property.
 */
const SPREADSHEET_ID = '1-ccMrJE02cMddkyzvbBpoFG1CvO-Ig-mpSsDNZw69ZE';
const PARTICIPANTS_SHEET = 'Participants';
const BOOK_REFLECTIONS_SHEET = 'Book Reflections';
const TOTAL_CHAPTERS = 260;
const PARTICIPANT_HEADERS = [
  'Device ID', 'Name / Nickname', 'Date Joined', 'Completed',
  'Last Updated', 'Progress %', 'Current Book', 'Current Reading', 'Progress Data Version',
  'Reading Plan Type', 'Current Plan Schedule', 'Current Plan Active'
];
const BOOK_HEADERS = [
  'Device ID', 'Name / Nickname', 'Start Date', 'Book',
  'Chapters Completed', 'Completed Date', 'Look Forward', 'Reflection',
  'Last Updated', 'Progress %', 'Completed Chapter Numbers', 'Reading Rhythm'
];

/** Handles participant updates from index.html. */
function doPost(event) {
  const lock = LockService.getScriptLock();

  try {
    const body = event && event.postData && event.postData.contents;
    if (!body) return jsonResponse({ status: 'error', message: 'Missing request body' });

    const payload = JSON.parse(body);
    const deviceId = cleanText(payload.deviceId, 64);
    const name = cleanText(payload.name, 50);
    const completed = clampInteger(payload.completed, 0, TOTAL_CHAPTERS);
    const currentBook = cleanText(payload.currentBook, 80);
    const currentReading = cleanText(payload.currentReading, 100);
    const planType = payload.planType === 'customized' ? 'Customized plan' : 'Yearly plan';
    const planSchedule = planType === 'Customized plan' && Array.isArray(payload.planSchedule)
      ? JSON.stringify(payload.planSchedule.slice(0, 800).map((entry) => ({
        date: /^\d{4}-\d{2}-\d{2}$/.test(String(entry && entry.date || '')) ? String(entry.date) : '',
        book: cleanText(entry && entry.book, 80),
        chapter: clampInteger(entry && entry.chapter, 1, 28)
      })).filter((entry) => entry.date && entry.book))
      : '';
    const planActive = planType === 'Customized plan'
      ? (payload.planActive ? 'Yes' : 'No')
      : '';
    const bookRecords = Array.isArray(payload.bookRecords) ? payload.bookRecords.slice(0, 27) : [];

    if (!deviceId || !name) {
      return jsonResponse({ status: 'error', message: 'Missing deviceId or name' });
    }

    const spreadsheet = SpreadsheetApp.openById(SPREADSHEET_ID);
    const participants = spreadsheet.getSheetByName(PARTICIPANTS_SHEET);
    if (!participants) {
      return jsonResponse({ status: 'error', message: 'Participants tab not found' });
    }

    lock.waitLock(10000);
    try {
      ensureHeaders(participants, PARTICIPANT_HEADERS);
      const now = new Date();
      const participantRow = findParticipantRow(participants, deviceId);
      const dateJoined = participantRow
        ? participants.getRange(participantRow, 3).getValue() || now
        : now;
      const targetRow = participantRow || Math.max(participants.getLastRow() + 1, 2);

      participants.getRange(targetRow, 1, 1, PARTICIPANT_HEADERS.length).setValues([[
        deviceId,
        name,
        dateJoined,
        completed,
        now,
        completed / TOTAL_CHAPTERS,
        currentBook,
        currentReading,
        2,
        planType,
        planSchedule,
        planActive
      ]]);
      participants.getRange(targetRow, 6).setNumberFormat('0.0%');

      const bookSheet = spreadsheet.getSheetByName(BOOK_REFLECTIONS_SHEET)
        || spreadsheet.insertSheet(BOOK_REFLECTIONS_SHEET);
      ensureHeaders(bookSheet, BOOK_HEADERS);
      bookRecords.forEach((record) => upsertBookRecord(bookSheet, deviceId, name, record, now));

      SpreadsheetApp.flush();
      return jsonResponse({
        status: participantRow ? 'updated' : 'created',
        completed,
        booksUpdated: bookRecords.length
      });
    } finally {
      lock.releaseLock();
    }
  } catch (error) {
    return jsonResponse({ status: 'error', message: errorMessage(error) });
  }
}

/** Serves the authenticated admin list as JSONP for the static /admin page. */
function doGet(event) {
  const params = event && event.parameter ? event.parameter : {};
  if (params.action === 'admin-delete-book') return adminDeleteBook(params);
  if (params.action === 'admin-delete-participant') return adminDeleteParticipant(params);
  if (params.action === 'participant-progress') {
    const callback = String(params.callback || '');
    if (!/^[A-Za-z_$][A-Za-z0-9_$]{0,80}$/.test(callback)) {
      return jsonResponse({ status: 'error', message: 'Invalid callback' });
    }

    try {
      const deviceId = cleanText(params.deviceId, 64);
      if (!deviceId) return jsonpResponse(callback, { status: 'error', message: 'Missing device ID' });
      const spreadsheet = SpreadsheetApp.openById(SPREADSHEET_ID);
      const participantSheet = spreadsheet.getSheetByName(PARTICIPANTS_SHEET);
      const participantRow = participantSheet ? findParticipantRow(participantSheet, deviceId) : 0;
      if (!participantRow) return jsonpResponse(callback, { status: 'ok', participantFound: false, books: [] });
      const progressVersion = Number(participantSheet.getRange(participantRow, 9).getValue()) || 0;
      if (progressVersion < 2) {
        return jsonpResponse(callback, { status: 'ok', participantFound: true, progressVersion, books: [] });
      }

      const booksSheet = spreadsheet.getSheetByName(BOOK_REFLECTIONS_SHEET);
      const books = booksSheet ? readRowsAsObjects(booksSheet)
        .filter((record) => String(record['Device ID'] || '').trim() === deviceId)
        .map((record) => ({
          book: cleanText(record.Book, 80),
          completedChapterNumbers: parseChapterNumbers(record['Completed Chapter Numbers']),
          completedDate: cleanText(record['Completed Date'], 20)
        })) : [];

      return jsonpResponse(callback, { status: 'ok', participantFound: true, progressVersion, books });
    } catch (error) {
      const callback = String(params.callback || '');
      return jsonpResponse(callback, { status: 'error', message: errorMessage(error) });
    }
  }

  if (params.action !== 'admin-list') {
    return jsonResponse({ status: 'ok', message: 'MBC reading tracker is online' });
  }

  const callback = String(params.callback || '');
  if (!/^[A-Za-z_$][A-Za-z0-9_$]{0,80}$/.test(callback)) {
    return jsonResponse({ status: 'error', message: 'Invalid callback' });
  }

  const configuredKey = PropertiesService.getScriptProperties().getProperty('ADMIN_ACCESS_KEY');
  if (!configuredKey || !constantTimeEqual(String(params.key || ''), configuredKey)) {
    return jsonpResponse(callback, { status: 'error', message: 'Admin key is missing or incorrect' });
  }

  try {
    const spreadsheet = SpreadsheetApp.openById(SPREADSHEET_ID);
    const participantSheet = spreadsheet.getSheetByName(PARTICIPANTS_SHEET);
    if (!participantSheet) throw new Error('Participants tab not found');

    const participants = readRowsAsObjects(participantSheet);
    const booksSheet = spreadsheet.getSheetByName(BOOK_REFLECTIONS_SHEET);
    const bookRecords = booksSheet ? readRowsAsObjects(booksSheet) : [];

    return jsonpResponse(callback, {
      status: 'ok',
      updatedAt: new Date().toISOString(),
      participants,
      bookRecords
    });
  } catch (error) {
    return jsonpResponse(callback, { status: 'error', message: errorMessage(error) });
  }
}

/** Deletes one participant's book record after validating the admin key. */
function adminDeleteBook(params) {
  const callback = String(params.callback || '');
  if (!/^[A-Za-z_$][A-Za-z0-9_$]{0,80}$/.test(callback)) {
    return jsonResponse({ status: 'error', message: 'Invalid callback' });
  }

  const configuredKey = PropertiesService.getScriptProperties().getProperty('ADMIN_ACCESS_KEY');
  if (!configuredKey || !constantTimeEqual(String(params.key || ''), configuredKey)) {
    return jsonpResponse(callback, { status: 'error', message: 'Admin key is missing or incorrect' });
  }

  const deviceId = cleanText(params.deviceId, 64);
  const book = cleanText(params.book, 80);
  if (!deviceId || !book) {
    return jsonpResponse(callback, { status: 'error', message: 'Missing participant or book' });
  }

  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    const spreadsheet = SpreadsheetApp.openById(SPREADSHEET_ID);
    const sheet = spreadsheet.getSheetByName(BOOK_REFLECTIONS_SHEET);
    if (!sheet || sheet.getLastRow() < 2) {
      return jsonpResponse(callback, { status: 'ok', deleted: false });
    }
    const keys = sheet.getRange(2, 1, sheet.getLastRow() - 1, 4).getDisplayValues();
    const index = keys.findIndex((row) => String(row[0]).trim() === deviceId && String(row[3]).trim() === book);
    if (index < 0) return jsonpResponse(callback, { status: 'ok', deleted: false });
    sheet.deleteRow(index + 2);
    SpreadsheetApp.flush();
    return jsonpResponse(callback, { status: 'ok', deleted: true });
  } catch (error) {
    return jsonpResponse(callback, { status: 'error', message: errorMessage(error) });
  } finally {
    try { lock.releaseLock(); } catch (error) { /* Lock was not acquired. */ }
  }
}

/** Deletes a participant and all of their book records after validating the admin key. */
function adminDeleteParticipant(params) {
  const callback = String(params.callback || '');
  if (!/^[A-Za-z_$][A-Za-z0-9_$]{0,80}$/.test(callback)) {
    return jsonResponse({ status: 'error', message: 'Invalid callback' });
  }

  const configuredKey = PropertiesService.getScriptProperties().getProperty('ADMIN_ACCESS_KEY');
  if (!configuredKey || !constantTimeEqual(String(params.key || ''), configuredKey)) {
    return jsonpResponse(callback, { status: 'error', message: 'Admin key is missing or incorrect' });
  }

  const deviceId = cleanText(params.deviceId, 64);
  if (!deviceId) return jsonpResponse(callback, { status: 'error', message: 'Missing participant ID' });

  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    const spreadsheet = SpreadsheetApp.openById(SPREADSHEET_ID);
    const participants = spreadsheet.getSheetByName(PARTICIPANTS_SHEET);
    if (!participants) throw new Error('Participants tab not found');
    const participantRow = findParticipantRow(participants, deviceId);
    if (!participantRow) return jsonpResponse(callback, { status: 'ok', deleted: false, bookRecordsDeleted: 0 });
    participants.deleteRow(participantRow);

    const books = spreadsheet.getSheetByName(BOOK_REFLECTIONS_SHEET);
    let bookRecordsDeleted = 0;
    if (books && books.getLastRow() > 1) {
      const ids = books.getRange(2, 1, books.getLastRow() - 1, 1).getDisplayValues().flat();
      for (let index = ids.length - 1; index >= 0; index -= 1) {
        if (String(ids[index]).trim() === deviceId) {
          books.deleteRow(index + 2);
          bookRecordsDeleted += 1;
        }
      }
    }

    SpreadsheetApp.flush();
    return jsonpResponse(callback, { status: 'ok', deleted: true, bookRecordsDeleted });
  } catch (error) {
    return jsonpResponse(callback, { status: 'error', message: errorMessage(error) });
  } finally {
    try { lock.releaseLock(); } catch (error) { /* Lock was not acquired. */ }
  }
}

function readRowsAsObjects(sheet) {
  const values = sheet.getDataRange().getDisplayValues();
  if (values.length < 2) return [];
  const headers = values[0].map((header) => String(header).trim());

  return values.slice(1)
    .filter((row) => row.some((cell) => String(cell).trim() !== ''))
    .map((row) => headers.reduce((record, header, index) => {
      if (header) record[header] = row[index] || '';
      return record;
    }, {}));
}

function upsertBookRecord(sheet, deviceId, name, record, now) {
  const book = cleanText(record && record.book, 80);
  if (!book) return;

  const lastRow = sheet.getLastRow();
  const existing = lastRow > 1
    ? sheet.getRange(2, 1, lastRow - 1, 4).getDisplayValues()
    : [];
  const index = existing.findIndex((row) => row[0] === deviceId && row[3] === book);
  const rowNumber = index < 0 ? Math.max(lastRow + 1, 2) : index + 2;
  const chapters = clampInteger(record.chaptersCompleted, 0, 28);
  const completedChapterNumbers = Array.isArray(record.completedChapterNumbers)
    ? [...new Set(record.completedChapterNumbers.map((chapter) => clampInteger(chapter, 0, 28)).filter((chapter) => chapter > 0))].sort((a, b) => a - b)
    : [];
  const progress = Math.max(0, Math.min(1, Number(record.progress) || 0));

  sheet.getRange(rowNumber, 1, 1, BOOK_HEADERS.length).setValues([[
    deviceId,
    name,
    cleanText(record.startDate, 20),
    book,
    chapters,
    cleanText(record.completedDate, 20),
    cleanText(record.lookForward, 2000),
    cleanText(record.reflection, 2000),
    now,
    progress,
    JSON.stringify(completedChapterNumbers),
    record.readingRhythm === 'daily' ? 'daily' : record.readingRhythm === 'weekdays' ? 'weekdays' : ''
  ]]);
  sheet.getRange(rowNumber, 10).setNumberFormat('0.0%');
}

function parseChapterNumbers(value) {
  try {
    const parsed = JSON.parse(String(value || '[]'));
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.map((chapter) => clampInteger(chapter, 0, 28)).filter((chapter) => chapter > 0))]
      .sort((first, second) => first - second);
  } catch (error) {
    return [];
  }
}

function ensureHeaders(sheet, headers) {
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
}

function findParticipantRow(sheet, deviceId) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;
  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
  const index = ids.findIndex((row) => String(row[0]).trim() === deviceId);
  return index < 0 ? 0 : index + 2;
}

function cleanText(value, limit) {
  return String(value || '').replace(/<[^>]*>/g, '').trim().slice(0, limit);
}

function clampInteger(value, minimum, maximum) {
  const parsed = Number.parseInt(value, 10) || 0;
  return Math.max(minimum, Math.min(maximum, parsed));
}

function constantTimeEqual(first, second) {
  if (first.length !== second.length) return false;
  let difference = 0;
  for (let index = 0; index < first.length; index += 1) {
    difference |= first.charCodeAt(index) ^ second.charCodeAt(index);
  }
  return difference === 0;
}

function errorMessage(error) {
  return error && error.message ? error.message : String(error);
}

function jsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function jsonpResponse(callback, data) {
  const json = JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
  return ContentService.createTextOutput(`${callback}(${json});`)
    .setMimeType(ContentService.MimeType.JAVASCRIPT);
}
