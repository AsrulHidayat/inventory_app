# Dokumentasi Perubahan & Cara Kerja Fitur

Dokumen ini mencatat setiap pembaruan yang telah dilakukan pada aplikasi **Sistem Informasi Persediaan Bahan Baku (UMKM Toko Kue)** beserta penjelasan teknis mengenai bagaimana masing-masing fitur/program bekerja.

---

## 1. Perbaikan Tampilan Ikon pada Panduan Tur Interaktif (1 Ikon per Langkah)

### File Terkait
- `frontend/src/context/TourContext.jsx`
- `frontend/src/components/common/TourOverlay.jsx`

### Apa yang Diubah
- Menghapus emoji duplikat di dalam properti `title` pada array `TOUR_STEPS` di `frontend/src/context/TourContext.jsx` (misalnya dari `'👋 Selamat Datang di Sistem Inventaris!'` menjadi `'Selamat Datang di Sistem Inventaris!'`).

### Bagaimana Fitur Berjalan
1. Daftar langkah panduan disimpan di `TOUR_STEPS` (`TourContext.jsx`), di mana setiap objek langkah memiliki properti `icon` (emoji) dan `title` (teks judul).
2. Komponen `TourTooltip` di `TourOverlay.jsx` merender `<span className="text-xl">{step.icon}</span>` dan `<h3 className="tour-tooltip-title">{step.title}</h3>` secara berdampingan.
3. Dengan menghapus emoji dari `title`, setiap langkah panduan kini hanya menampilkan **1 ikon** yang berasal dari properti `step.icon`.

---

## 2. Sinkronisasi Notifikasi Persediaan & Data Stok Secara Real-Time

### File Terkait
- `frontend/src/components/layout/Navbar.jsx`
- `frontend/src/pages/StockInPage.jsx`
- `frontend/src/pages/StockOutPage.jsx`
- `frontend/src/pages/MaterialsPage.jsx`
- `frontend/src/pages/DashboardPage.jsx`
- `frontend/src/pages/StockPage.jsx`
- `backend/src/controllers/notificationController.js`

### Masalah Sebelumnya
Sebelumnya, komponen `Navbar` hanya memanggil API `/notifications` satu kali saat pertama kali dimuat (ketika login atau refresh browser) dan saat `activeUmkmId` berubah. Akibatnya, ketika pengguna menambah stok (Barang Masuk) atau mengurangi stok (Barang Keluar), status lonceng notifikasi tidak ikut berubah hingga halaman di-refresh.

### Apa yang Diubah
1. **Event-Driven Update (`stockUpdated`)**:
   - Menambahkan `window.dispatchEvent(new CustomEvent('stockUpdated'))` setiap kali transaksi atau data bahan baku berhasil diubah di database:
     - `StockInPage.jsx`: saat tambah (`POST /transactions/in`) dan hapus (`DELETE /transactions/in/:id`) barang masuk.
     - `StockOutPage.jsx`: saat tambah (`POST /transactions/out`) dan hapus (`DELETE /transactions/out/:id`) barang keluar.
     - `MaterialsPage.jsx`: saat tambah (`POST /materials`), ubah (`PUT /materials/:id`), dan hapus (`DELETE /materials/:id`) bahan baku.
2. **Listener & Auto-Sync di `Navbar.jsx`**:
   - Mendengarkan event `stockUpdated` untuk langsung memanggil `fetchNotifications()`.
   - Memanggil `fetchNotifications()` setiap kali berpindah halaman/rute (`location.pathname` via `useLocation()`).
   - Memanggil `fetchNotifications()` saat tab browser kembali aktif (`window` event `focus`).
   - Menjalankan *auto-polling* berkala setiap 15 detik (`setInterval(fetchNotifications, 15000)`).
3. **Listener di `DashboardPage.jsx` & `StockPage.jsx`**:
   - Kedua halaman juga mendengarkan event `stockUpdated` agar ringkasan stok, tabel stok kritis, dan daftar stok langsung terbarui tanpa refresh.

### Bagaimana Fitur Berjalan
1. Backend `getNotifications` (`backend/src/controllers/notificationController.js`) membaca data `material` dari database (difilter berdasarkan `umkmId` jika ada) dan mengelompokkan bahan baku bermasalah:
   - `currentStock === 0` $\rightarrow$ Notifikasi bertipe `DANGER` (*Peringatan Stok HABIS!*).
   - `currentStock <= minStock` $\rightarrow$ Notifikasi bertipe `WARNING` (*Peringatan Stok Minimal*).
2. Saat pengguna mencatat **Barang Keluar** sehingga stok turun ke $\le \text{minStock}$, `StockOutPage.jsx` memicu event `stockUpdated`. `Navbar.jsx` langsung mengambil ulang data dari `/notifications` sehingga badge merah dan pesan peringatan muncul seketika.
3. Sebaliknya, saat pengguna mencatat **Barang Masuk** hingga stok kembali aman ($> \text{minStock}$), event `stockUpdated` memicu `Navbar.jsx` mengambil ulang data terbaru dan peringatan tersebut otomatis hilang.

---

## 3. Perubahan Peramalan (Forecasting) SMA dari Tren Bulanan ke Mingguan

### File Terkait
- `backend/src/controllers/forecastController.js`
- `backend/src/utils/movingAverage.js`
- `frontend/src/pages/ForecastPage.jsx`

### Apa yang Diubah
1. **Backend (`forecastController.js`)**:
   - Mengubah pengelompokan histori `stockOut` dari basis **bulan** (`YYYY-MM`) menjadi basis **minggu kalender (Senin–Minggu)** (`YYYY-MM-DD` tanggal hari Senin pada minggu tersebut).
   - Menambahkan fungsi helper:
     - `getWeekStart(dateInput)`: mencari tanggal hari Senin (`00:00:00`) dari suatu tanggal transaksi.
     - `formatDateKey(d)`: memformat tanggal menjadi `YYYY-MM-DD` untuk kunci pengelompokan yang urut secara kronologis.
     - `formatWeekLabel(weekStartKey)`: memformat rentang 7 hari menjadi label yang ringkas untuk grafik (contoh: `23-29 Nov` atau `30 Nov-6 Des` jika lintas bulan).
   - Mengubah logika sampel cadangan: jika histori transaksi kurang dari 3 minggu (`keys.length < 3`), sistem membuatkan sampel data logis untuk **6 minggu terakhir** berdasarkan `minStock` bahan baku agar simulasi SMA tetap dapat dijalankan.
   - Titik prediksi masa depan (`isPrediction: true`) kini menghitung rentang **1 minggu setelah minggu terakhir** (`Prediksi (DD-DD Bln)`).
2. **Frontend (`ForecastPage.jsx`)**:
   - Mengubah label opsi periode Moving Average menjadi `n = 3 Minggu (Direkomendasikan)`, `n = 4 Minggu`, dan `n = 5 Minggu`.
   - Memperbarui judul grafik menjadi *"Grafik Tren Pemakaian Mingguan vs Hasil Prediksi SMA"* dan keterangan menjadi *"Periode moving average n = {periodN} minggu"*.
   - Memperbarui teks penjelasan dan kartu hasil prediksi dari *"Bulan Depan"* menjadi *"Minggu Depan"*.

### Bagaimana Fitur Berjalan
1. Pengguna memilih bahan baku dan jumlah periode mingguan (`n` = 3, 4, atau 5 minggu) pada halaman **Forecasting** (`ForecastPage.jsx`).
2. Frontend mengirim request `GET /forecast/calculate?materialId=...&periodN=...` ke backend.
3. Backend (`calculateForecast` di `forecastController.js`) mengambil seluruh histori `stockOut` bahan tersebut, lalu menjumlahkan total kuantitas keluar per minggu (Senin–Minggu).
4. Data pemakaian mingguan (`historicalValues`) diproses oleh `calculateSingleMovingAverage` (`backend/src/utils/movingAverage.js`):
   - **Nilai Prediksi (`forecastResult`)**: rata-rata dari `n` minggu terakhir:
     $$\text{SMA}_{t+1} = \frac{X_t + X_{t-1} + \dots + X_{t-n+1}}{n}$$
   - **Rekomendasi Pembelian (`suggestedOrder`)**:
     $$\text{suggestedOrder} = \max\big(0,\; (\lceil \text{forecastResult} \rceil + \text{minStock}) - \text{currentStock}\big)$$
5. Backend juga menghitung nilai `forecast` historis secara bertahap untuk setiap titik di `chartData` agar garis tren historis dan garis prediksi SMA dapat dibandingkan secara visual di `LineChart` (Recharts), lalu menyimpan hasil perhitungan ke tabel `forecast` melalui Prisma.
6. Frontend menampilkan grafik tren mingguan, rincian `n` minggu terakhir (`lastNPeriods`), rumus perhitungan, estimasi kebutuhan minggu depan, rekomendasi kuantitas restok, serta estimasi total biaya pembelian (`suggestedOrder * price`).
