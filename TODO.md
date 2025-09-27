# TODO: Add Date Range Filter for Status Changes in Report

## Steps to Complete:

1. [x] **Update index.html**: Add date range input fields (start date, end date) and an "Apply" button in the report section, positioned before the status changes table (#report-status-changes-table).
2. [x] **Update app.js**: Introduce variables for startDate and endDate, defaulting to 7 days ago and current date.
3. [x] **Update updateReportStatusChanges() in app.js**: Modify the function to accept or use startDate and endDate for filtering lotStatusHistory, then render the filtered results to the table.
4. [x] **Add event listener in app.js**: For the new "Apply" button to read dates from inputs, update the date variables, and call updateReportStatusChanges() to re-render.
5. [x] **Initialize on report page load in app.js**: Call updateReportStatusChanges() with default date range when the report section is loaded.
6. [x] **Update TODO.md**: Mark date range filter implementation as completed.

Progress: Completed. Date range filter has been implemented, allowing users to select custom date ranges for viewing status changes in the report. The filter defaults to the last 7 days and updates the PDF report accordingly.

## TODO: Connect Fact Sheets to Database and Storage

## Steps to Complete:

1. [x] **Modify handleFactFiles in app.js**: Add logic to upload PDF to Supabase storage under 'files' bucket with path user_id/fact-{timestamp}.pdf.
2. [x] **Get public URL**: After upload, retrieve the public URL for the file.
3. [x] **Insert into fact_sheets table**: Save record with user_id, file_url, file_name.
4. [x] **Update UI**: Show upload success message and reset upload area.
5. [x] **Update TODO.md**: Mark fact sheets connection as completed.

Progress: Completed. Fact sheet PDFs are now uploaded to Supabase storage and saved to the 'fact_sheets' table with file_url and file_name.

## TODO: Display Existing Saved PDF from fact_sheets Table

## Steps to Complete:

1. [x] **Add loadFactSheetsFromDB() in app.js**: Query the latest fact sheet for the user and render it if exists.
2. [x] **Modify renderPDF to renderPDFFromURL(url) in app.js**: Use pdfjsLib.getDocument(url) to load and display PDF from URL.
3. [x] **Update handleFactFiles in app.js**: After upload, render the PDF from the public URL instead of FileReader.
4. [x] **Call loadFactSheetsFromDB() on auth state change in app.js**: Load fact sheets when user logs in.
5. [x] **Add loadFactSheetsFromDB() on documents page navigation in app.js**: Ensure fact sheets load when navigating to documents section.
6. [x] **Update TODO.md**: Mark display of existing PDFs as completed.

Progress: Completed. The latest saved PDF from the fact_sheets table is now displayed on app load and when navigating to the documents section.
