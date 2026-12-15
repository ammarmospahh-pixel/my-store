function doGet(e) {
  const params = e && e.parameter ? e.parameter : {};

  if (String(params.action || '').trim() === 'list') {
    return jsonResult(getInvoices(''));
  }

  if (params.action) {
    return jsonResult(handleInvoiceAction(params));
  }

  return jsonResult(getInvoices(params.userId || ''));
}

function doPost(e) {
  let params = {};
  if (e && e.postData && e.postData.contents) {
    try {
      params = JSON.parse(e.postData.contents);
    } catch (error) {
      params = e.parameter || {};
    }
  } else {
    params = e && e.parameter ? e.parameter : {};
  }
  return jsonResult(handleInvoiceAction(params));
}

function handleInvoiceAction(params) {
  const action = String(params.action || '').trim();

  if (action === 'createInvoice') {
    return { success: createInvoice(params) };
  }
  if (action === 'updateInvoice') {
    return { success: updateInvoice(params) };
  }
  if (action === 'updateStatus') {
    return { success: updateStatus(params.invoiceCode, params.status) };
  }
  if (action === 'delete') {
    return { success: deleteInvoice(params.invoiceCode, params.userId) };
  }
  if (action === 'deleteItem') {
    return { success: deleteInvoiceItem(params.invoiceCode, params.userId, params.itemsJson, params.total) };
  }

  return { success: false };
}

function getInvoicesSheet() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = spreadsheet.getSheetByName('الفواتير');

  if (!sheet) {
    sheet = spreadsheet.getSheetByName('Invoices');
  }
  if (!sheet) {
    sheet = spreadsheet.insertSheet('الفواتير');
  }

  const headers = [
    'invoiceCode',
    'userId',
    'customerName',
    'items',
    'totalPrice',
    'date',
    'status'
  ];

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
  } else {
    const currentHeaders = sheet
      .getRange(1, 1, 1, headers.length)
      .getDisplayValues()[0]
      .map(header => String(header).trim());

    if (currentHeaders.join('|') !== headers.join('|')) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    }
  }

  return sheet;
}

function readSheetData(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return { headers: [], rows: [] };

  const headers = sheet
    .getRange(1, 1, 1, sheet.getLastColumn())
    .getDisplayValues()[0]
    .map(header => String(header).trim());

  const rows = sheet
    .getRange(2, 1, lastRow - 1, sheet.getLastColumn())
    .getDisplayValues();

  return { headers, rows };
}

function findInvoiceRow(sheet, invoiceCode) {
  const data = readSheetData(sheet);
  const codeColumn = data.headers.indexOf('invoiceCode');
  if (codeColumn < 0) return -1;

  for (let index = 0; index < data.rows.length; index++) {
    if (String(data.rows[index][codeColumn]).trim() === String(invoiceCode).trim()) {
      return index + 2;
    }
  }
  return -1;
}

function formatItems(params) {
  if (params.itemsJson) {
    try {
      const items = JSON.parse(params.itemsJson);
      if (Array.isArray(items)) {
        return items.map(item => {
          const name = item.name || item.nameEn || 'Product';
          const quantity = Math.max(1, Number(item.quantity) || 1);
          const price = Math.max(0, Number(item.price) || 0);
          return `${name} — الكمية: ${quantity} — السعر: ${price} — الإجمالي: ${quantity * price}`;
        }).join(' | ');
      }
    } catch (error) {
      Logger.log(error);
    }
  }
  return String(params.items || params.itemsString || '').trim();
}

function createInvoice(params) {
  const sheet = getInvoicesSheet();
  const invoiceCode = String(params.invoiceCode || '').trim();
  if (!invoiceCode) return false;

  if (findInvoiceRow(sheet, invoiceCode) > 0) {
    return updateInvoice(params);
  }

  sheet.appendRow([
    invoiceCode,
    params.userId || '',
    params.customerName || '',
    formatItems(params),
    params.totalPrice || params.dueTotal || params.total || 0,
    params.date || new Date().toISOString(),
    params.status || 'sent'
  ]);

  return true;
}

function updateInvoice(params) {
  const sheet = getInvoicesSheet();
  const rowNumber = findInvoiceRow(sheet, params.invoiceCode);
  if (rowNumber < 0) return createInvoice(params);

  const currentStatus = sheet.getRange(rowNumber, 7).getDisplayValue();
  sheet.getRange(rowNumber, 2, 1, 6).setValues([[
    params.userId || sheet.getRange(rowNumber, 2).getDisplayValue(),
    params.customerName || sheet.getRange(rowNumber, 3).getDisplayValue(),
    formatItems(params) || sheet.getRange(rowNumber, 4).getDisplayValue(),
    params.dueTotal || params.total || params.totalPrice || sheet.getRange(rowNumber, 5).getDisplayValue(),
    sheet.getRange(rowNumber, 6).getDisplayValue(),
    params.status || currentStatus || 'sent'
  ]]);

  return true;
}

function updateStatus(invoiceCode, status) {
  const sheet = getInvoicesSheet();
  const rowNumber = findInvoiceRow(sheet, invoiceCode);
  if (rowNumber < 0) return false;

  sheet.getRange(rowNumber, 7).setValue(status || 'sent');
  return true;
}

function deleteInvoice(invoiceCode, userId) {
  const sheet = getInvoicesSheet();
  const rowNumber = findInvoiceRow(sheet, invoiceCode);
  if (rowNumber < 0) return false;

  if (userId) {
    const rowUserId = sheet.getRange(rowNumber, 2).getDisplayValue();
    if (rowUserId && String(rowUserId).trim() !== String(userId).trim()) {
      return false;
    }
  }

  sheet.deleteRow(rowNumber);
  return true;
}

function deleteInvoiceItem(invoiceCode, userId, itemsJson, totalPrice) {
  const sheet = getInvoicesSheet();
  const rowNumber = findInvoiceRow(sheet, invoiceCode);
  if (rowNumber < 0) return false;

  if (userId) {
    const rowUserId = sheet.getRange(rowNumber, 2).getDisplayValue();
    if (rowUserId && String(rowUserId).trim() !== String(userId).trim()) {
      return false;
    }
  }

  sheet.getRange(rowNumber, 4).setValue(formatItems({ itemsJson }));
  if (totalPrice !== undefined && totalPrice !== '') {
    sheet.getRange(rowNumber, 5).setValue(totalPrice);
  }
  return true;
}

function getInvoices(userId) {
  const sheet = getInvoicesSheet();
  const data = readSheetData(sheet);
  if (!data.headers.length) return [];

  const records = data.rows.map(row => {
    const record = {};
    data.headers.forEach((header, index) => {
      record[header] = row[index];
    });
    return record;
  });

  if (!userId) return records;
  return records.filter(record =>
    String(record.userId || '').trim() === String(userId).trim()
  );
}

function jsonResult(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}
