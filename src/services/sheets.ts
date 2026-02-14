import { google } from 'googleapis';

interface SyncTransactionData {
  date: string;
  type: string;
  description: string | null;
  amount: number;
  categoryName: string;
  walletName: string;
}

function getAuth() {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  // Replace escaped newlines with actual newlines if present
  const key = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, '\n');
  const sheetsId = process.env.GOOGLE_SHEETS_ID;
  
  if (!email || !key || !sheetsId) {
    console.log('[Sheets] Auth not configured:', { email: !!email, key: !!key, sheetsId: !!sheetsId });
    return null;
  }

  console.log('[Sheets] Auth configured, creating JWT for:', email);
  console.log('[Sheets] Key length:', key.length, '| starts with:', key.substring(0, 27));
  console.log('[Sheets] Key contains real newlines:', key.includes('\n'), '| Sheets ID:', sheetsId);
  
  return new google.auth.JWT(
    email, 
    undefined, 
    key, 
    ['https://www.googleapis.com/auth/spreadsheets']
  );
}

export function isSheetsSyncEnabled(): boolean {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = process.env.GOOGLE_PRIVATE_KEY;
  const sheetsId = process.env.GOOGLE_SHEETS_ID;
  return !!(email && key && sheetsId);
}

export async function syncTransactionToSheet(transaction: SyncTransactionData): Promise<void> {
  try {
    console.log('[Sheets] Syncing transaction:', transaction.description, transaction.amount);
    if (!isSheetsSyncEnabled()) return;

    const auth = getAuth();
    if (!auth) return;

    const sheetsId = process.env.GOOGLE_SHEETS_ID!;
    const sheets = google.sheets({ version: 'v4', auth });

    const dateObj = new Date(transaction.date);
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const monthName = `${monthNames[dateObj.getMonth()]} ${dateObj.getFullYear()}`;

    // Ensure month sheet exists
    await ensureMonthlySheet(sheetsId, sheets, monthName);

    // Format date for the sheet
    const formattedDate = dateObj.toLocaleDateString('id-ID', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });

    // Append row
    // Columns: Tanggal, Tipe, Deskripsi, Jumlah, Kategori, Wallet
    await sheets.spreadsheets.values.append({
      spreadsheetId: sheetsId,
      range: `${monthName}!A:F`,
      valueInputOption: 'USER_ENTERED',
      requestBody: {
        values: [[
          formattedDate,
          transaction.type,
          transaction.description || '-',
          transaction.amount,
          transaction.categoryName,
          transaction.walletName
        ]]
      }
    });

    // Update summary
    await updateSummarySheet(sheetsId, sheets);

  } catch (error) {
    console.error('[Sheets] Google Sheets sync error:', error instanceof Error ? error.message : error);
    if (error instanceof Error && error.stack) {
      console.error('[Sheets] Stack:', error.stack);
    }
    // Do not throw, just log
  }
}

async function ensureMonthlySheet(sheetsId: string, sheets: any, monthName: string): Promise<void> {
  try {
    const spreadsheet = await sheets.spreadsheets.get({
      spreadsheetId: sheetsId
    });

    const sheetExists = spreadsheet.data.sheets?.some(
      (s: any) => s.properties?.title === monthName
    );

    if (!sheetExists) {
      // Create new sheet
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId: sheetsId,
        requestBody: {
          requests: [{
            addSheet: {
              properties: {
                title: monthName
              }
            }
          }]
        }
      });

      // Add header row
      await sheets.spreadsheets.values.update({
        spreadsheetId: sheetsId,
        range: `${monthName}!A1:F1`,
        valueInputOption: 'USER_ENTERED',
        requestBody: {
          values: [['Tanggal', 'Tipe', 'Deskripsi', 'Jumlah', 'Kategori', 'Wallet']]
        }
      });
    }
  } catch (error) {
    console.error(`Error ensuring sheet ${monthName}:`, error);
    throw error;
  }
}

async function updateSummarySheet(sheetsId: string, sheets: any): Promise<void> {
  try {
    const summaryTabName = 'Summary';
    
    // Check if summary sheet exists
    const spreadsheet = await sheets.spreadsheets.get({
      spreadsheetId: sheetsId
    });

    let sheetExists = spreadsheet.data.sheets?.some(
      (s: any) => s.properties?.title === summaryTabName
    );

    if (!sheetExists) {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId: sheetsId,
        requestBody: {
          requests: [{
            addSheet: {
              properties: {
                title: summaryTabName,
                gridProperties: {
                    frozenRowCount: 1
                }
              }
            }
          }]
        }
      });
      
      // We will fill data below
    }

    // Get all monthly sheets
    const monthlySheets = spreadsheet.data.sheets
      ?.filter((s: any) => /^[A-Z][a-z]{2} \d{4}$/.test(s.properties?.title || ''))
      .map((s: any) => s.properties.title) || [];
    
    // Sort chronologically (Jan 2026, Feb 2026...)
    // Simple sort might not work for month names, need to parse.
    monthlySheets.sort((a: string, b: string) => {
        return Date.parse(a) - Date.parse(b);
    });

    const summaryRows = [['Bulan', 'Pemasukan', 'Pengeluaran', 'Net']];
    
    for (let i = 0; i < monthlySheets.length; i++) {
        const sheetName = monthlySheets[i];
        // Row index for formulas (header is row 1, first data is row 2)
        // Current row in summary sheet is i + 2
        const r = i + 2;
        
        // Income: =SUMIF('Feb 2026'!B:B, "income", 'Feb 2026'!D:D)
        // Expense: =SUMIF('Feb 2026'!B:B, "expense", 'Feb 2026'!D:D)
        
        const incomeFormula = `=SUMIF('${sheetName}'!B:B, "income", '${sheetName}'!D:D)`;
        const expenseFormula = `=SUMIF('${sheetName}'!B:B, "expense", '${sheetName}'!D:D)`;
        const netFormula = `=B${r}-C${r}`;

        summaryRows.push([
            sheetName,
            incomeFormula,
            expenseFormula,
            netFormula
        ]);
    }
    
    // Write all summary data
    // We overwrite from A1
    await sheets.spreadsheets.values.update({
        spreadsheetId: sheetsId,
        range: `${summaryTabName}!A1`,
        valueInputOption: 'USER_ENTERED',
        requestBody: {
            values: summaryRows
        }
    });

  } catch (error) {
    console.error('Error updating summary sheet:', error);
  }
}
