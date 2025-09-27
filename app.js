const supabaseUrl = 'https://izmrbctvmzkzrdcsvbhw.supabase.co';
const supabaseKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Iml6bXJiY3R2bXprenJkY3N2Ymh3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTg4NzQ5ODcsImV4cCI6MjA3NDQ1MDk4N30.44TmZ-JHCWhg9w0oKwoN5c-r4QLqEp4CiWHAJYe1Liw';

// --- Supabase Client Initialization ---
const { createClient } = supabase;
const supabaseClient = createClient(supabaseUrl, supabaseKey);

// Auth state
let currentUser = null;
let isLoginMode = true;

// Auth functions
async function signUp(email, password) {
    const { data, error } = await supabaseClient.auth.signUp({
        email,
        password
    });
    if (error) throw error;
    return data;
}

async function signIn(email, password) {
    const { data, error } = await supabaseClient.auth.signInWithPassword({
        email,
        password
    });
    if (error) throw error;
    return data;
}

async function signOut() {
    const { error } = await supabaseClient.auth.signOut();
    if (error) throw error;
}

function showAuthSection() {
    document.getElementById('auth-section').style.display = 'block';
    document.querySelector('nav').style.display = 'none';
    document.querySelector('main').style.display = 'block'; // to show auth
    document.querySelectorAll('main > section:not(#auth-section)').forEach(section => {
        section.style.display = 'none';
    });
    document.getElementById('logout-btn').style.display = 'none';
}

function showApp() {
    document.getElementById('auth-section').style.display = 'none';
    document.querySelector('nav').style.display = 'flex';
    document.querySelector('main').style.display = 'block';
    document.getElementById('dashboard').style.display = 'block'; // default to dashboard
    document.getElementById('logout-btn').style.display = 'block';
}

function updateAuthUI() {
    const title = document.getElementById('auth-title');
    const submitBtn = document.getElementById('auth-submit');
    const toggle = document.getElementById('auth-toggle');
    if (isLoginMode) {
        title.textContent = 'Login';
        submitBtn.textContent = 'Login';
        toggle.innerHTML = 'Don\'t have an account? <a href="#" id="signup-link">Sign up</a>';
    } else {
        title.textContent = 'Sign Up';
        submitBtn.textContent = 'Sign Up';
        toggle.innerHTML = 'Already have an account? <a href="#" id="login-link">Login</a>';
    }
}

function showMessage(message, isError = false) {
    const msgEl = document.getElementById('auth-message');
    msgEl.textContent = message;
    msgEl.style.color = isError ? 'red' : 'green';
}

// Event listeners for auth
document.getElementById('auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('email').value;
    const password = document.getElementById('password').value;
    try {
        if (isLoginMode) {
            await signIn(email, password);
            showMessage('Login successful!');
        } else {
            await signUp(email, password);
            showMessage('Sign up successful! Please check your email to confirm.');
        }
    } catch (error) {
        showMessage(error.message, true);
    }
});

document.addEventListener('click', (e) => {
    if (e.target.id === 'signup-link') {
        e.preventDefault();
        isLoginMode = false;
        updateAuthUI();
    } else if (e.target.id === 'login-link') {
        e.preventDefault();
        isLoginMode = true;
        updateAuthUI();
    }
});

document.getElementById('logout-btn').addEventListener('click', async () => {
    try {
        await signOut();
        showMessage('Logged out successfully!');
    } catch (error) {
        console.error('Logout error:', error);
    }
});

// Check auth state on load
supabaseClient.auth.onAuthStateChange((event, session) => {
    currentUser = session?.user || null;
    if (currentUser) {
        showApp();
        // Load data
        loadLotsFromDB();
        loadClassPrices();
        loadMapFromDB();
        loadDevMediaFromDB();
        loadFactSheetsFromDB();
    } else {
        showAuthSection();
        devMediaData = [];
        renderDevMediaMarquee();
    }
});

// Set pdf.js worker source
if (typeof pdfjsLib !== 'undefined') {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
}

// --- Database Functions ---
async function loadLotsFromDB() {
	if (!currentUser) return;
	try {
		const { data, error } = await supabaseClient
			.from('lots')
			.select('id, lot_no, lot_class, lot_size, status')
			.eq('user_id', currentUser.id);
		if (error) throw error;
		lotData = (data || []).map(row => ({
			id: row.id,
			lotNo: row.lot_no,
			lotClass: row.lot_class,
			lotSize: row.lot_size,
			status: row.status
		}));
		// Create map from lot ID to lot_no for history lookup
		lotIdToNo = new Map(lotData.map(row => [row.id, row.lotNo]));
		filteredLotData = lotData.slice();
		renderLotTable();
		updateLotSummaryFromData();
		updateReportSummary();
		updateReportStatusChanges();
		await loadLotStatusHistoryFromDB();
	} catch (error) {
		console.error('Load lots error:', error);
		lotData = [];
		filteredLotData = [];
		lotIdToNo = new Map();
		renderLotTable();
	}
}

async function saveLotsToDB() {
    if (!currentUser) return;
    try {
        // Delete existing lots for user
        const { error: deleteError } = await supabaseClient
            .from('lots')
            .delete()
            .eq('user_id', currentUser.id);
        if (deleteError && deleteError.code !== 'PGRST116') {
            throw deleteError;
        }

        // Prepare data for insert (snake_case)
        const toInsert = lotData.map(row => ({
            user_id: currentUser.id,
            lot_no: row.lotNo,
            lot_class: row.lotClass,
            lot_size: row.lotSize,
            status: row.status
        }));

        const { error: insertError } = await supabaseClient
            .from('lots')
            .insert(toInsert);
        if (insertError) throw insertError;
    } catch (error) {
        console.error('Save lots error:', error);
    }
}

// --- Lot Info Table State ---
let lotData = [];
let filteredLotData = [];
let lotCurrentPage = 1;
let lotRowsPerPage = 10;
const lotTableBody = () => document.querySelector('#lot-info-table tbody');

let lotStatusHistory = [];
let startDate;
let endDate;
let lotIdToNo = new Map();
async function recordLotStatusChange(lotNo, fromStatus, toStatus) {
	const now = new Date();
	const changedAt = now.toISOString();
	lotStatusHistory.push({
		date: changedAt,
		lotNo,
		from: fromStatus,
		to: toStatus
	});
	// Keep only last 1000 changes for memory
	if (lotStatusHistory.length > 1000) lotStatusHistory.shift();
	// Save to DB
	await saveLotStatusChangeToDB(currentUser.id, lotNo, fromStatus, toStatus, changedAt);
}

async function saveLotStatusChangeToDB(userId, lotNo, fromStatus, toStatus, changedAt) {
	try {
		// Fetch the numeric lot id from 'lots' table
		const { data: lot, error: fetchError } = await supabaseClient
			.from('lots')
			.select('id')
			.eq('lot_no', lotNo)
			.eq('user_id', userId)
			.single();
		if (fetchError || !lot) {
			console.error('Lot not found for status change:', fetchError || 'No lot data');
			return;
		}
		const lotId = lot.id;

		const { error } = await supabaseClient
			.from('lot_status_history')
			.insert({
				user_id: userId,
				lot_id: lotId,
				from_status: fromStatus,
				to_status: toStatus,
				changed_at: changedAt
			});
		if (error) throw error;
	} catch (error) {
		console.error('Save lot status change error:', error);
	}
}

async function loadLotStatusHistoryFromDB() {
	if (!currentUser) return;
	try {
		const { data, error } = await supabaseClient
			.from('lot_status_history')
			.select('*')
			.eq('user_id', currentUser.id)
			.order('changed_at', { ascending: false })
			.limit(1000);
		if (error) throw error;
		lotStatusHistory = (data || []).map(row => ({
			date: row.changed_at,
			lotNo: lotIdToNo.get(row.lot_id) || 'Unknown',
			from: row.from_status,
			to: row.to_status
		}));
	} catch (error) {
		console.error('Load lot status history error:', error);
		lotStatusHistory = [];
	}
}

function renderLotTable() {
	const start = (lotCurrentPage - 1) * lotRowsPerPage;
	const end = start + lotRowsPerPage;
	const pageData = filteredLotData.length > 0 ? filteredLotData.slice(start, end) : [];
	const tbody = lotTableBody();
	tbody.innerHTML = '';
	for (let i = 0; i < lotRowsPerPage; i++) {
		let tr = document.createElement('tr');
		if (pageData[i]) {
			const row = pageData[i];
			tr.innerHTML = `
				<td>${row.lotNo}</td>
				<td>${row.lotClass}</td>
				<td>${row.lotSize}</td>
				<td>
					<select class="lot-status-dropdown" data-lot-no="${row.lotNo}">
						<option value="Available" ${row.status === 'Available' ? 'selected' : ''}>Available</option>
						<option value="Reserved" ${row.status === 'Reserved' ? 'selected' : ''}>Reserved</option>
						<option value="Sold" ${row.status === 'Sold' ? 'selected' : ''}>Sold</option>
					</select>
				</td>
			`;
		} else {
			tr.innerHTML = '<td>&nbsp;</td><td></td><td></td><td></td>';
		}
		tbody.appendChild(tr);
	}
	document.getElementById('lot-page-info').textContent = `Page ${lotCurrentPage}`;
}

function updateLotSummaryFromData() {
	let available = 0, reserved = 0, sold = 0, totalArea = 0;
	lotData.forEach(row => {
		const status = row.status.trim().toLowerCase();
		if (status === 'available') available++;
		else if (status === 'reserved') reserved++;
		else if (status === 'sold') sold++;
		totalArea += parseFloat(row.lotSize) || 0;
	});
	document.getElementById('available-lots').textContent = available;
	document.getElementById('reserved-lots').textContent = reserved;
	document.getElementById('sold-lots').textContent = sold;
	document.getElementById('total-area').textContent = totalArea + ' m²';
}

function applyLotFilters() {
	const search = document.getElementById('lot-search').value.trim().toLowerCase();
	const status = document.getElementById('lot-status-filter').value;
	filteredLotData = lotData.filter(row => {
		let match = true;
		if (search) {
			match = Object.values(row).some(val => String(val).toLowerCase().includes(search));
		}
		if (status && row.status !== status) match = false;
		return match;
	});
	lotCurrentPage = 1;
	renderLotTable();
}

document.getElementById('lot-search').addEventListener('input', applyLotFilters);
document.getElementById('lot-status-filter').addEventListener('change', applyLotFilters);
document.getElementById('lot-rows-per-page').addEventListener('change', function() {
	lotRowsPerPage = parseInt(this.value, 10);
	lotCurrentPage = 1;
	renderLotTable();
});
document.getElementById('lot-next-page').addEventListener('click', function() {
	if (lotCurrentPage * lotRowsPerPage < filteredLotData.length) {
		lotCurrentPage++;
		renderLotTable();
	}
});
document.getElementById('lot-prev-page').addEventListener('click', function() {
	if (lotCurrentPage > 1) {
		lotCurrentPage--;
		renderLotTable();
	}
});

document.getElementById('add-lot-btn').addEventListener('click', function() {
	const lotNo = prompt('Enter Lot No.:');
	if (!lotNo) return;
	const lotClass = prompt('Enter Class:');
	if (!lotClass) return;
	const lotSize = prompt('Enter Lot Size:');
	if (!lotSize || isNaN(lotSize)) return alert('Invalid lot size');
	const status = prompt('Enter Status (Available, Reserved, Sold):', 'Available');
	if (!['Available','Reserved','Sold'].includes(status)) return alert('Invalid status');
	lotData.push({ lotNo, lotClass, lotSize, status });
	applyLotFilters();
	updateLotSummaryFromData();
	updateReportSummary();
	updateReportStatusChanges();
	saveLotsToDB(); // Save to DB
});

document.querySelector('#lot-info-table').addEventListener('change', async function(e) {
	if (e.target.classList.contains('lot-status-dropdown')) {
		const lotNo = e.target.getAttribute('data-lot-no');
		const newStatus = e.target.value;
		const index = lotData.findIndex(r => r.lotNo === lotNo);
		if (index !== -1) {
			const oldStatus = lotData[index].status;
			if (oldStatus !== newStatus) {
				lotData[index].status = newStatus;
				await saveLotsToDB(); // Save updated lot status to DB first
				await recordLotStatusChange(lotNo, oldStatus, newStatus);
			}
			applyLotFilters();
			updateLotSummaryFromData();
			updateReportSummary();
			updateReportStatusChanges();
		}
	}
});
// Simple client-side navigation for pages
document.querySelectorAll('.navbar-links a').forEach(link => {
	link.addEventListener('click', function(e) {
		e.preventDefault();
		const target = this.getAttribute('href').replace('#', '');
		document.querySelectorAll('main > section').forEach(section => {
			section.style.display = 'none';
		});
		const page = document.getElementById(target);
		if (page) page.style.display = 'block';
		if (target === 'maps') {
			loadMapFromDB();
			loadDevMediaFromDB();
		}
		if (target === 'reports') {
			updateReportPageAll();
		}
		if (target === 'documents') {
			loadFactSheetsFromDB();
		}
	});
});
// Drag and drop for CSV upload (right column)
const csvUploadArea = document.getElementById('csv-upload-area');
const csvFileInput = document.getElementById('csv-file');

csvUploadArea.addEventListener('click', () => {
	csvFileInput.click();
});

csvUploadArea.addEventListener('dragover', (e) => {
	e.preventDefault();
	csvUploadArea.classList.add('dragover');
});

csvUploadArea.addEventListener('dragleave', () => {
	csvUploadArea.classList.remove('dragover');
});

csvUploadArea.addEventListener('drop', (e) => {
	e.preventDefault();
	csvUploadArea.classList.remove('dragover');
	const files = e.dataTransfer.files;
	handleCSVFiles(files);
});

csvFileInput.addEventListener('change', (e) => {
	handleCSVFiles(e.target.files);
});

// Patch handleCSVFiles to save lots to Supabase
async function handleCSVFiles(files) {
    if (files.length > 0) {
        const file = files[0];
        if (!file.name.endsWith('.csv')) {
            csvUploadArea.innerHTML = `<p style='color:red;'>Only CSV files are allowed.</p>`;
            setTimeout(() => {
                csvUploadArea.innerHTML = `<p>Drag and drop your CSV file here, or click to select a file.</p><input type='file' id='csv-file' accept='.csv' style='display:none;' />`;
            }, 2000);
            return;
        }
        csvUploadArea.innerHTML = `<p>Update CSV</p>`;

        // Parse CSV and update table and summary
        const reader = new FileReader();
        reader.onload = async function(e) {
            const text = e.target.result;
            const rows = text.trim().split(/\r?\n/);
            if (rows.length < 2) return;
            const dataRows = rows.slice(1); // skip header
            lotData = dataRows.map(row => {
                const cols = row.split(',');
                if (cols.length < 4) return null;
                const [lotNo, lotClass, lotSize, status] = cols;
                return { lotNo, lotClass, lotSize, status };
            }).filter(Boolean);
            filteredLotData = lotData.slice();
            lotCurrentPage = 1;
            renderLotTable();
            updateLotSummaryFromData();
            updateReportSummary();
            updateReportStatusChanges();
            saveLotsToDB(); // Save to DB
            // Add to recent updates
            const now = new Date();
            const dateStr = now.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
            const timeStr = now.toLocaleTimeString('en-US', { hour: 'numeric' }).toLowerCase();
            const message = `New lots CSV uploaded: ${dateStr} | ${timeStr}`;
            const ul = document.getElementById('updates-list');
            // Remove existing CSV message
            const lis = ul.querySelectorAll('li');
            lis.forEach(li => {
                if (li.textContent.startsWith('New lots CSV uploaded:')) {
                    ul.removeChild(li);
                }
            });
            const li = document.createElement('li');
            li.textContent = message;
            ul.insertBefore(li, ul.firstChild);
        };
        reader.readAsText(file);
    }
}
// --- Report Page Logic ---
function updateReportSummary() {
	const available = lotData.filter(l => l.status === 'Available').length;
	const reserved = lotData.filter(l => l.status === 'Reserved').length;
	const sold = lotData.filter(l => l.status === 'Sold').length;
	const availableEl = document.getElementById('report-available-lots');
	const reservedEl = document.getElementById('report-reserved-lots');
	const soldEl = document.getElementById('report-sold-lots');
	if (availableEl) availableEl.textContent = available;
	if (reservedEl) reservedEl.textContent = reserved;
	if (soldEl) soldEl.textContent = sold;
}

function updateReportStatusChanges() {
	const tbody = document.querySelector('#report-status-changes-table tbody');
	if (!tbody) return;
	tbody.innerHTML = '';
	const recent = lotStatusHistory.filter(e => {
        const changeDate = new Date(e.date);
        return changeDate >= startDate && changeDate <= endDate;
    });
	if (recent.length === 0) {
		const tr = document.createElement('tr');
		tr.innerHTML = '<td colspan="4" style="text-align:center;color:#888;">No status changes in the selected date range.</td>';
		tbody.appendChild(tr);
		return;
	}
	for (const entry of recent) {
		const tr = document.createElement('tr');
		const date = new Date(entry.date);
		tr.innerHTML = `
			<td>${date.toLocaleDateString()} ${date.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</td>
			<td>${entry.lotNo}</td>
			<td>${entry.from}</td>
			<td>${entry.to}</td>
		`;
		tbody.appendChild(tr);
	}
}

// --- Download PDF of Report ---
document.addEventListener('DOMContentLoaded', function() {
	const pdfBtn = document.getElementById('download-report-pdf');
	if (pdfBtn) {
		pdfBtn.addEventListener('click', function() {
			generateReportPDF();
		});
	}
	const excelBtn = document.getElementById('download-excel');
	if (excelBtn) {
		excelBtn.addEventListener('click', function() {
			downloadLotsExcel();
		});
	}

    // Initialize date range for status changes
    const today = new Date();
    const weekAgo = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000);
    startDate = weekAgo;
    endDate = new Date(today.getTime() + 24 * 60 * 60 * 1000 - 1); // End of today

    const startInput = document.getElementById('status-start-date');
    const endInput = document.getElementById('status-end-date');
    if (startInput) startInput.value = weekAgo.toISOString().split('T')[0];
    if (endInput) endInput.value = today.toISOString().split('T')[0];

    // Event listener for apply button
    const applyBtn = document.getElementById('apply-status-filter');
    if (applyBtn) {
        applyBtn.addEventListener('click', () => {
            const startVal = startInput.value;
            const endVal = endInput.value;
            if (startVal) {
                startDate = new Date(startVal);
            }
            if (endVal) {
                endDate = new Date(endVal + 'T23:59:59');
            }
            updateReportStatusChanges();
        });
    }
});

function generateReportPDF() {
	// Simple PDF using jsPDF (must be included in HTML)
	if (typeof window.jspdf === 'undefined' && typeof window.jsPDF === 'undefined') {
		alert('PDF library not loaded.');
		return;
	}
	const doc = new (window.jsPDF || window.jspdf.jsPDF)();
	let y = 10;
	doc.setFontSize(16);
	doc.text('Sales Summary', 10, y);
	y += 10;
	doc.setFontSize(12);
	doc.text(`Available Lots: ${lotData.filter(l => l.status === 'Available').length}`, 10, y);
	y += 7;
	doc.text(`Reserved Lots: ${lotData.filter(l => l.status === 'Reserved').length}`, 10, y);
	y += 7;
	doc.text(`Sold Lots: ${lotData.filter(l => l.status === 'Sold').length}`, 10, y);
	y += 12;
	doc.setFontSize(14);
	doc.text(`Status Changes (${startDate.toLocaleDateString()} to ${endDate.toLocaleDateString()})`, 10, y);
	y += 8;
	doc.setFontSize(10);
	const recent = lotStatusHistory.filter(e => {
        const changeDate = new Date(e.date);
        return changeDate >= startDate && changeDate <= endDate;
    });
	if (recent.length === 0) {
		doc.text('No status changes in the selected date range.', 10, y);
	} else {
		doc.text('Date         Lot No.   From     To', 10, y);
		y += 6;
		for (const entry of recent) {
			const date = new Date(entry.date);
			const line = `${date.toLocaleDateString()} ${date.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}   ${entry.lotNo}   ${entry.from}   ${entry.to}`;
			doc.text(line, 10, y);
			y += 6;
			if (y > 270) { doc.addPage(); y = 10; }
		}
	}
	doc.save('sales_report.pdf');
}

// --- Download Excel of Latest Table ---
function downloadLotsExcel() {
	// Simple CSV export
	let csv = 'Lot No.,Class,Lot Size,Status\n';
	for (const row of lotData) {
		csv += `${row.lotNo},${row.lotClass},${row.lotSize},${row.status}\n`;
	}
	const blob = new Blob([csv], {type: 'text/csv'});
	const url = URL.createObjectURL(blob);
	const a = document.createElement('a');
	a.href = url;
	a.download = 'lots_table.csv';
	document.body.appendChild(a);
	a.click();
	setTimeout(() => {
		document.body.removeChild(a);
		URL.revokeObjectURL(url);
	}, 100);
}

// --- Update report page when data changes ---
function updateReportPageAll() {
	updateReportSummary();
	updateReportStatusChanges();
}

// Update report page on load and when data changes
window.addEventListener('DOMContentLoaded', updateReportPageAll);

// Drag and drop for map image upload
const uploadArea = document.getElementById('upload-area');
const mapFileInput = document.getElementById('map-file');

uploadArea.addEventListener('click', () => {
	mapFileInput.click();
});

uploadArea.addEventListener('dragover', (e) => {
	e.preventDefault();
	uploadArea.classList.add('dragover');
});

uploadArea.addEventListener('dragleave', () => {
	uploadArea.classList.remove('dragover');
});

uploadArea.addEventListener('drop', (e) => {
	e.preventDefault();
	uploadArea.classList.remove('dragover');
	const files = e.dataTransfer.files;
	handleMapFiles(files);
});

mapFileInput.addEventListener('change', (e) => {
	handleMapFiles(e.target.files);
});

// --- Map Upload ---
async function handleMapFiles(files) {
	if (files.length > 0) {
		const file = files[0];
		if (!file.type.startsWith('image/')) {
			uploadArea.innerHTML = `<p style='color:red;'>Only image files are allowed.</p>`;
			setTimeout(() => {
				uploadArea.innerHTML = `<p>Update map</p><input type='file' id='map-file' accept='image/*' style='display:none;' />`;
				rebindMapFileInput();
			}, 2000);
			return;
		}
		if (file.size > 50 * 1024 * 1024) {
			uploadArea.innerHTML = `<p style='color:red;'>File too large, max 50MB.</p>`;
			setTimeout(() => {
				uploadArea.innerHTML = `<p>Update map</p><input type='file' id='map-file' accept='image/*' style='display:none;' />`;
				rebindMapFileInput();
			}, 2000);
			return;
		}
		uploadArea.innerHTML = `<p>Uploading map...</p>`;
		try {
			// Delete previous map file if exists
			const { data: existingData, error: fetchError } = await supabaseClient
				.from('sales_map')
				.select('file_url')
				.eq('user_id', currentUser.id)
				.limit(1);
			if (fetchError) throw fetchError;
			if (existingData && existingData.length > 0) {
				const oldUrl = existingData[0].file_url;
				// Extract file path from URL: https://.../files/userid/map-timestamp.ext -> userid/map-timestamp.ext
				const urlParts = oldUrl.split('/files/');
				if (urlParts.length > 1) {
					const oldFilePath = urlParts[1];
					await supabaseClient.storage
						.from('files')
						.remove([oldFilePath]);
				}
			}

			// Upload to Supabase Storage
			const fileExt = file.name.split('.').pop();
			const filePath = `${currentUser.id}/map-${Date.now()}.${fileExt}`;
			const { data: uploadData, error: uploadError } = await supabaseClient.storage
				.from('files')
				.upload(filePath, file);
			if (uploadError) throw uploadError;

			// Get public URL
			const { data: urlData } = supabaseClient.storage
				.from('files')
				.getPublicUrl(filePath);
			const publicUrl = urlData.publicUrl;

			// Delete existing row if any, then insert new one to ensure single row
			const now = new Date();
			const uploadTimestamp = now.toISOString();
			// First, delete existing
			const { error: deleteError } = await supabaseClient
				.from('sales_map')
				.delete()
				.eq('user_id', currentUser.id);
			if (deleteError && deleteError.code !== 'PGRST116') { // Ignore if no row to delete
				throw deleteError;
			}
			// Then insert new
			const { error: insertError } = await supabaseClient
				.from('sales_map')
				.insert({ 
					user_id: currentUser.id, 
					file_url: publicUrl,
					uploaded_at: uploadTimestamp 
				});
			if (insertError) throw insertError;

			// Display the image
			displaySalesMap(publicUrl);

			// Add to recent updates
			const dateStr = now.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
			const timeStr = now.toLocaleTimeString('en-US', { hour: 'numeric' }).toLowerCase();
			const message = `New uploaded map: ${dateStr} | ${timeStr}`;
			const ul = document.getElementById('updates-list');
			// Remove existing map message
			const lis = ul.querySelectorAll('li');
			lis.forEach(li => {
				if (li.textContent.startsWith('New uploaded map:')) {
					ul.removeChild(li);
				}
			});
			const li = document.createElement('li');
			li.textContent = message;
			ul.insertBefore(li, ul.firstChild);

			uploadArea.innerHTML = `<p>Update map</p><input type='file' id='map-file' accept='image/*' style='display:none;' />`;
			rebindMapFileInput();
		} catch (error) {
			console.error('Map upload error:', error);
			uploadArea.innerHTML = `<p style='color:red;'>Upload failed: ${error.message}</p>`;
			setTimeout(() => {
				uploadArea.innerHTML = `<p>Update map</p><input type='file' id='map-file' accept='image/*' style='display:none;' />`;
				rebindMapFileInput();
			}, 3000);
		}
	}
}

// --- Load Map from DB ---
async function loadMapFromDB() {
	try {
		const { data, error } = await supabaseClient
			.from('sales_map')
			.select('file_url')
			.eq('user_id', currentUser.id)
			.limit(1);
		if (error) throw error;
		if (data && data.length > 0) {
			displaySalesMap(data[0].file_url);
		}
	} catch (error) {
		console.error('Load map error:', error);
	}
}

// --- Load Dev Media from DB ---
async function loadDevMediaFromDB() {
    if (!currentUser) {
        devMediaData = [];
        renderDevMediaMarquee();
        return;
    }
    try {
        const { data, error } = await supabaseClient
            .from('project_development_media')
            .select('file_url, file_type, uploaded_at')
            .eq('user_id', currentUser.id)
            .order('uploaded_at', { ascending: false });
        if (error) throw error;
        devMediaData = data || [];
        renderDevMediaMarquee();
    } catch (error) {
        console.error('Load dev media error:', error);
        devMediaData = [];
        renderDevMediaMarquee();
    }
}

// --- Load Fact Sheets from DB ---
async function loadFactSheetsFromDB() {
    if (!currentUser) return;
    try {
        const { data, error } = await supabaseClient
            .from('fact_sheets')
            .select('file_url')
            .eq('user_id', currentUser.id)
            .order('id', { ascending: false })
            .limit(1);
        if (error) throw error;
        if (data && data.length > 0) {
            renderPDFFromURL(data[0].file_url);
        } else {
            document.getElementById('fact-sheet-content-card').style.display = 'none';
        }
    } catch (error) {
        console.error('Load fact sheets error:', error);
        document.getElementById('fact-sheet-content-card').style.display = 'none';
    }
}

function displaySalesMap(dataUrl) {
	const img = document.getElementById('sales-map-image');
	const placeholder = document.getElementById('sales-map-placeholder');
	img.src = dataUrl;
	img.style.display = 'block';
	placeholder.style.display = 'none';
}

// Helper to rebind the file input after uploadArea.innerHTML is replaced
function rebindMapFileInput() {
	const newMapFileInput = document.getElementById('map-file');
	if (!newMapFileInput) return;
	newMapFileInput.addEventListener('change', (e) => {
		handleMapFiles(e.target.files);
	});
}

// --- Dev Media Upload ---
const devUploadArea = document.getElementById('dev-upload-area');
const devFilesInput = document.getElementById('dev-files');

devUploadArea.addEventListener('click', () => {
    devFilesInput.click();
});

devUploadArea.addEventListener('dragover', (e) => {
    e.preventDefault();
    devUploadArea.classList.add('dragover');
});

devUploadArea.addEventListener('dragleave', () => {
    devUploadArea.classList.remove('dragover');
});

devUploadArea.addEventListener('drop', (e) => {
    e.preventDefault();
    devUploadArea.classList.remove('dragover');
    const files = e.dataTransfer.files;
    handleDevFiles(files);
});

devFilesInput.addEventListener('change', (e) => {
    handleDevFiles(e.target.files);
});

// --- Dev Media Upload ---
let devMediaData = [];
async function handleDevFiles(files) {
    if (!currentUser) {
        devUploadArea.innerHTML = `<p style='color:red;'>Please log in to upload files.</p>`;
        setTimeout(() => {
            devUploadArea.innerHTML = `<p>Drag and drop images or videos here, or click to select files.</p><input type='file' id='dev-files' accept='image/*,video/*' multiple style='display:none;' />`;
            rebindDevFilesInput();
        }, 2000);
        return;
    }

    if (files.length > 0) {
        // Validate all files first
        for (let i = 0; i < files.length; i++) {
            const file = files[i];
            if (!(file.type.startsWith('image/') || file.type.startsWith('video/'))) {
                devUploadArea.innerHTML = `<p style='color:red;'>Only image and video files are allowed.</p>`;
                setTimeout(() => {
                    devUploadArea.innerHTML = `<p>Drag and drop images or videos here, or click to select files.</p><input type='file' id='dev-files' accept='image/*,video/*' multiple style='display:none;' />`;
                    rebindDevFilesInput();
                }, 2000);
                return;
            }
            if (file.size > 50 * 1024 * 1024) {
                devUploadArea.innerHTML = `<p style='color:red;'>File too large, max 50MB.</p>`;
                setTimeout(() => {
                    devUploadArea.innerHTML = `<p>Drag and drop images or videos here, or click to select files.</p><input type='file' id='dev-files' accept='image/*,video/*' multiple style='display:none;' />`;
                    rebindDevFilesInput();
                }, 2000);
                return;
            }
        }

        devUploadArea.innerHTML = `<p>Uploading ${files.length} files...</p>`;

        try {
            // Delete existing media files and rows
            const { data: existingData, error: fetchError } = await supabaseClient
                .from('project_development_media')
                .select('file_url')
                .eq('user_id', currentUser.id);
            if (fetchError) throw fetchError;
            if (existingData && existingData.length > 0) {
                // Delete files from storage
                for (const item of existingData) {
                    const oldUrl = item.file_url;
                    const urlParts = oldUrl.split('/files/');
                    if (urlParts.length > 1) {
                        const oldFilePath = urlParts[1];
                        await supabaseClient.storage
                            .from('files')
                            .remove([oldFilePath]);
                    }
                }
                // Delete all rows
                const { error: deleteError } = await supabaseClient
                    .from('project_development_media')
                    .delete()
                    .eq('user_id', currentUser.id);
                if (deleteError) throw deleteError;
            }

            const now = new Date();
            const uploadTimestamp = now.toISOString();
            const timestamp = Date.now();
            let successCount = 0;

            for (let i = 0; i < files.length; i++) {
                const file = files[i];
                const fileExt = file.name.split('.').pop();
                const filePath = `${currentUser.id}/dev-${timestamp}-${i}.${fileExt}`;

                // Upload to Supabase Storage
                const { data: uploadData, error: uploadError } = await supabaseClient.storage
                    .from('files')
                    .upload(filePath, file);

                if (uploadError) {
                    console.error(`Upload error for ${file.name}:`, uploadError);
                    continue;
                }

                // Get public URL
                const { data: urlData } = supabaseClient.storage
                    .from('files')
                    .getPublicUrl(filePath);
                const publicUrl = urlData.publicUrl;

                // Insert to DB
                const { error: insertError } = await supabaseClient
                    .from('project_development_media')
                    .insert({
                        user_id: currentUser.id,
                        file_url: publicUrl,
                        file_type: file.type,
                        uploaded_at: uploadTimestamp
                    });

                if (insertError) {
                    console.error(`DB insert error for ${file.name}:`, insertError);
                    // Optionally remove uploaded file if DB fails
                    await supabaseClient.storage.from('files').remove([filePath]);
                    continue;
                }

                successCount++;
            }

            if (successCount > 0) {
                // Refresh from DB
                await loadDevMediaFromDB();

                // Add to recent updates
                const dateStr = now.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
                const timeStr = now.toLocaleTimeString('en-US', { hour: 'numeric' }).toLowerCase();
                const message = `New project development media uploaded (${successCount} files): ${dateStr} | ${timeStr}`;
                const ul = document.getElementById('updates-list');
                // Remove existing dev media message
                const lis = ul.querySelectorAll('li');
                lis.forEach(li => {
                    if (li.textContent.startsWith('New project development media uploaded:')) {
                        ul.removeChild(li);
                    }
                });
                const li = document.createElement('li');
                li.textContent = message;
                ul.insertBefore(li, ul.firstChild);

                devUploadArea.innerHTML = `<p>Uploaded ${successCount} files successfully!</p><input type='file' id='dev-files' accept='image/*,video/*' multiple style='display:none;' />`;
                setTimeout(() => {
                    devUploadArea.innerHTML = `<p>Drag and drop images or videos here, or click to select files.</p><input type='file' id='dev-files' accept='image/*,video/*' multiple style='display:none;' />`;
                    rebindDevFilesInput();
                }, 2000);
            } else {
                throw new Error('No files uploaded successfully.');
            }
        } catch (error) {
            console.error('Dev media upload error:', error);
            devUploadArea.innerHTML = `<p style='color:red;'>Upload failed: ${error.message}</p><input type='file' id='dev-files' accept='image/*,video/*' multiple style='display:none;' />`;
            setTimeout(() => {
                devUploadArea.innerHTML = `<p>Drag and drop images or videos here, or click to select files.</p><input type='file' id='dev-files' accept='image/*,video/*' multiple style='display:none;' />`;
                rebindDevFilesInput();
            }, 3000);
        }
    }
}

function renderDevMediaMarquee() {
    const marquee = document.getElementById('dev-media-marquee');
    if (!marquee) return;
    marquee.innerHTML = '';
    if (!devMediaData.length) {
        marquee.innerHTML = '<div style="color:#aaa;padding:2rem;">No media uploaded yet.</div>';
        return;
    }
    const inner = document.createElement('div');
    inner.className = 'dev-media-marquee-inner';
    // Duplicate media for seamless loop
    const mediaList = devMediaData.concat(devMediaData);
    for (let item of mediaList) {
        const url = item.file_url;
        if (item.file_type.startsWith('image/')) {
            const img = document.createElement('img');
            img.src = url;
            img.alt = 'Development media';
            inner.appendChild(img);
        } else if (item.file_type.startsWith('video/')) {
            const video = document.createElement('video');
            video.src = url;
            video.controls = false;
            video.muted = true;
            video.loop = true;
            video.autoplay = true;
            video.playsInline = true;
            inner.appendChild(video);
        }
    }
    marquee.appendChild(inner);
}

// --- Class Prices Management ---
async function loadClassPrices() {
    if (!currentUser) return;
    try {
        const { data, error } = await supabaseClient
            .from('class_prices')
            .select('class_name, price_per_sqm')
            .eq('user_id', currentUser.id);
        if (error) throw error;
        const prices = {};
        (data || []).forEach(row => {
            prices[row.class_name] = row.price_per_sqm;
        });
        // Populate form inputs
        document.getElementById('price-regular').value = prices['regular'] || '';
        document.getElementById('price-regular-corner').value = prices['regular-corner'] || '';
        document.getElementById('price-prime').value = prices['prime'] || '';
        document.getElementById('price-prime-corner').value = prices['prime-corner'] || '';
        // Update summary
        document.getElementById('price-summary-regular').textContent = prices['regular'] ? `₱${prices['regular']}` : '-';
        document.getElementById('price-summary-regular-corner').textContent = prices['regular-corner'] ? `₱${prices['regular-corner']}` : '-';
        document.getElementById('price-summary-prime').textContent = prices['prime'] ? `₱${prices['prime']}` : '-';
        document.getElementById('price-summary-prime-corner').textContent = prices['prime-corner'] ? `₱${prices['prime-corner']}` : '-';
    } catch (error) {
        console.error('Load class prices error:', error);
    }
}

async function saveClassPrices() {
    if (!currentUser) {
        alert('Please log in to save prices.');
        return;
    }
    const regular = document.getElementById('price-regular').value.trim();
    const regularCorner = document.getElementById('price-regular-corner').value.trim();
    const prime = document.getElementById('price-prime').value.trim();
    const primeCorner = document.getElementById('price-prime-corner').value.trim();

    // Basic validation
    if (!regular || !regularCorner || !prime || !primeCorner) {
        alert('Please fill in all price fields.');
        return;
    }
    if (isNaN(regular) || isNaN(regularCorner) || isNaN(prime) || isNaN(primeCorner)) {
        alert('Prices must be valid numbers.');
        return;
    }

    try {
        // Delete existing prices for user
        const { error: deleteError } = await supabaseClient
            .from('class_prices')
            .delete()
            .eq('user_id', currentUser.id);
        if (deleteError && deleteError.code !== 'PGRST116') {
            throw deleteError;
        }

        // Prepare data for insert
        const prices = [
            { user_id: currentUser.id, class_name: 'regular', price_per_sqm: parseFloat(regular) },
            { user_id: currentUser.id, class_name: 'regular-corner', price_per_sqm: parseFloat(regularCorner) },
            { user_id: currentUser.id, class_name: 'prime', price_per_sqm: parseFloat(prime) },
            { user_id: currentUser.id, class_name: 'prime-corner', price_per_sqm: parseFloat(primeCorner) }
        ];

        const { error: insertError } = await supabaseClient
            .from('class_prices')
            .insert(prices);
        if (insertError) throw insertError;

        // Update summary
        loadClassPrices();

        // Add to recent updates
        const now = new Date();
        const dateStr = now.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
        const timeStr = now.toLocaleTimeString('en-US', { hour: 'numeric' }).toLowerCase();
        const message = `Class prices updated: ${dateStr} | ${timeStr}`;
        const ul = document.getElementById('updates-list');
        // Remove existing price update message
        const lis = ul.querySelectorAll('li');
        lis.forEach(li => {
            if (li.textContent.startsWith('Class prices updated:')) {
                ul.removeChild(li);
            }
        });
        const li = document.createElement('li');
        li.textContent = message;
        ul.insertBefore(li, ul.firstChild);

        alert('Prices saved successfully!');
    } catch (error) {
        console.error('Save class prices error:', error);
        alert('Failed to save prices: ' + error.message);
    }
}

// Event listener for class prices form
document.getElementById('class-prices-form').addEventListener('submit', function(e) {
    e.preventDefault();
    saveClassPrices();
});

// --- Fact Sheet Upload (Documents) ---
const factUploadArea = document.getElementById('fact-upload-area');
const factFileInput = document.getElementById('fact-file');

factUploadArea.addEventListener('click', () => {
    factFileInput.click();
});

factUploadArea.addEventListener('dragover', (e) => {
    e.preventDefault();
    factUploadArea.classList.add('dragover');
});

factUploadArea.addEventListener('dragleave', () => {
    factUploadArea.classList.remove('dragover');
});

factUploadArea.addEventListener('drop', (e) => {
    e.preventDefault();
    factUploadArea.classList.remove('dragover');
    const files = e.dataTransfer.files;
    handleFactFiles(files);
});

factFileInput.addEventListener('change', (e) => {
    handleFactFiles(e.target.files);
});

async function handleFactFiles(files) {
    if (!currentUser) {
        factUploadArea.innerHTML = `<p style='color:red;'>Please log in to upload files.</p>`;
        setTimeout(() => {
            factUploadArea.innerHTML = `<p>Drag and drop a PDF file here, or click to select a file.</p><input type='file' id='fact-file' accept='.pdf,application/pdf' style='display:none;' />`;
            rebindFactFileInput();
        }, 2000);
        return;
    }

    if (files.length > 0) {
        const file = files[0];
        if (!file.type.includes('pdf') && !file.name.endsWith('.pdf')) {
            factUploadArea.innerHTML = `<p style='color:red;'>Only PDF files are allowed.</p>`;
            setTimeout(() => {
                factUploadArea.innerHTML = `<p>Drag and drop a PDF file here, or click to select a file.</p><input type='file' id='fact-file' accept='.pdf,application/pdf' style='display:none;' />`;
                rebindFactFileInput();
            }, 2000);
            return;
        }
        if (file.size > 50 * 1024 * 1024) {
            factUploadArea.innerHTML = `<p style='color:red;'>File too large, max 50MB.</p>`;
            setTimeout(() => {
                factUploadArea.innerHTML = `<p>Drag and drop a PDF file here, or click to select a file.</p><input type='file' id='fact-file' accept='.pdf,application/pdf' style='display:none;' />`;
                rebindFactFileInput();
            }, 2000);
            return;
        }

        factUploadArea.innerHTML = `<p>Uploading PDF...</p>`;

        try {
            // Upload to Supabase Storage
            const fileExt = file.name.split('.').pop();
            const filePath = `${currentUser.id}/fact-${Date.now()}.${fileExt}`;
            const { data: uploadData, error: uploadError } = await supabaseClient.storage
                .from('files')
                .upload(filePath, file);
            if (uploadError) throw uploadError;

            // Get public URL
            const { data: urlData } = supabaseClient.storage
                .from('files')
                .getPublicUrl(filePath);
            const publicUrl = urlData.publicUrl;

            // Insert into fact_sheets table
            const { error: insertError } = await supabaseClient
                .from('fact_sheets')
                .insert({
                    user_id: currentUser.id,
                    file_url: publicUrl,
                    file_name: file.name
                });
            if (insertError) throw insertError;

            // Add to recent updates
            const now = new Date();
            const dateStr = now.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
            const timeStr = now.toLocaleTimeString('en-US', { hour: 'numeric' }).toLowerCase();
            const message = `New fact sheet uploaded: ${file.name} - ${dateStr} | ${timeStr}`;
            const ul = document.getElementById('updates-list');
            const li = document.createElement('li');
            li.textContent = message;
            ul.insertBefore(li, ul.firstChild);

            // Render the PDF from URL
            renderPDFFromURL(publicUrl);

            factUploadArea.innerHTML = `<p>Upload successful! Drag and drop another PDF file here, or click to select a file.</p><input type='file' id='fact-file' accept='.pdf,application/pdf' style='display:none;' />`;
            rebindFactFileInput();
        } catch (error) {
            console.error('Fact sheet upload error:', error);
            factUploadArea.innerHTML = `<p style='color:red;'>Upload failed: ${error.message}</p>`;
            setTimeout(() => {
                factUploadArea.innerHTML = `<p>Drag and drop a PDF file here, or click to select a file.</p><input type='file' id='fact-file' accept='.pdf,application/pdf' style='display:none;' />`;
                rebindFactFileInput();
            }, 3000);
        }
    }
}

function renderPDFFromURL(url) {
    pdfjsLib.getDocument(url).promise.then(function(pdf) {
        const contentCard = document.getElementById('fact-sheet-content-card');
        contentCard.innerHTML = '';
        contentCard.style.display = 'block';
        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
            pdf.getPage(pageNum).then(function(page) {
                const scale = 1.5;
                const viewport = page.getViewport({scale: scale});
                const canvas = document.createElement('canvas');
                canvas.className = 'pdf-canvas';
                const context = canvas.getContext('2d');
                canvas.height = viewport.height;
                canvas.width = viewport.width;
                const renderContext = {
                    canvasContext: context,
                    viewport: viewport
                };
                page.render(renderContext);
                contentCard.appendChild(canvas);
            });
        }
    }).catch(function(error) {
        console.error('Error loading PDF:', error);
        document.getElementById('fact-sheet-content-card').style.display = 'none';
    });
}

function rebindDevFilesInput() {
    const newDevFilesInput = document.getElementById('dev-files');
    if (!newDevFilesInput) return;
    newDevFilesInput.addEventListener('change', (e) => {
        handleDevFiles(e.target.files);
    });
}

function rebindFactFileInput() {
    const newFactFileInput = document.getElementById('fact-file');
    if (!newFactFileInput) return;
    newFactFileInput.addEventListener('change', (e) => {
        handleFactFiles(e.target.files);
    });
}

// Initial render for dev media marquee (in case no files uploaded yet)
document.addEventListener('DOMContentLoaded', () => {
    if (currentUser) {
        loadDevMediaFromDB();
    } else {
        renderDevMediaMarquee();
    }
    // Load class prices
    loadClassPrices();
});
