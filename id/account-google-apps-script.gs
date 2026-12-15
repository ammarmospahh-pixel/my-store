function doGet(e) {
  const params = e && e.parameter ? e.parameter : {};
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = spreadsheet.getSheetByName('Accounts') ||
              spreadsheet.getSheetByName('العملاء') ||
              spreadsheet.getSheetByName('ID');

  if (!sheet) {
    const sheets = spreadsheet.getSheets();
    for (let i = 0; i < sheets.length; i++) {
      const headers = sheets[i]
        .getRange(1, 1, 1, sheets[i].getLastColumn())
        .getDisplayValues()[0]
        .map(header => String(header).trim().toLowerCase());

      if (headers.includes('id') ||
          headers.includes('userid') ||
          headers.includes('كود') ||
          headers.includes('كود الحساب')) {
        sheet = sheets[i];
        break;
      }
    }
  }

  if (!sheet && spreadsheet.getSheets().length > 0) {
    sheet = spreadsheet.getSheets()[0];
  }

  if (!sheet) {
    return jsonResult({ error: 'Accounts sheet not found' });
  }

  const lastRow = sheet.getLastRow();
  if (lastRow < 1) {
    return jsonResult({});
  }

  const headers = sheet
    .getRange(1, 1, 1, sheet.getLastColumn())
    .getDisplayValues()[0]
    .map(header => String(header).trim());

  const normalizedHeaders = headers.map(header => header.toLowerCase());
  const hasHeaderRow = normalizedHeaders.includes('id') ||
    normalizedHeaders.includes('userid') ||
    normalizedHeaders.includes('الكود') ||
    normalizedHeaders.includes('كود') ||
    normalizedHeaders.includes('password') ||
    normalizedHeaders.includes('كلمةالمرور');

  const startRow = hasHeaderRow ? 2 : 1;
  const rowCount = hasHeaderRow ? lastRow - 1 : lastRow;

  const rows = rowCount > 0
    ? sheet.getRange(startRow, 1, rowCount, sheet.getLastColumn()).getDisplayValues()
    : [];

  const accounts = {};
  rows.forEach(row => {
    const record = {};
    headers.forEach((header, index) => {
      record[header] = row[index];
    });

    const id = String(record.id || record.userId || record.الكود || row[0] || '').trim();
    if (!id) return;

    accounts[id] = {
      id,
      password: String(record.password || record.كلمةالمرور || row[1] || ''),
      name: String(record.name || record.الاسم || row[2] || ''),
      role: String(record.role || record.الدور || row[3] || ''),
      previousBalance: Number(String(record.previousBalance || record.الرصيد || row[4] || 0).replace(/[^\d.-]/g, '')) || 0,
      discount: Number(String(record.discount || record.الخصم || row[5] || 0).replace(/[^\d.-]/g, '')) || 0
    };
  });

  if (params.userId) {
    const userId = String(params.userId).trim();
    return jsonResult(accounts[userId] ? { success: true, user: accounts[userId] } : { success: false });
  }

  return jsonResult(accounts);
}

function jsonResult(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}
