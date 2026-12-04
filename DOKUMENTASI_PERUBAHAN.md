# Dokumentasi Perubahan & Cara Kerja Fitur

Dokumen ini mencatat setiap pembaruan yang telah dilakukan pada aplikasi **Sistem Informasi Persediaan Bahan Baku (UMKM Toko Kue)** beserta penjelasan teknis mengenai bagaimana masing-masing fitur/program bekerja.

- **Tanggal & Waktu**: 2 Desember 2026, 14:42 WITA

## 1. Perubahan Peramalan (Forecasting) SMA dari Tren Bulanan ke Mingguan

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
   - Memperbarui judul grafik menjadi _"Grafik Tren Pemakaian Mingguan vs Hasil Prediksi SMA"_ dan keterangan menjadi _"Periode moving average n = {periodN} minggu"_.
   - Memperbarui teks penjelasan dan kartu hasil prediksi dari _"Bulan Depan"_ menjadi _"Minggu Depan"_.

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

## 1. Fitur Pre-Order

Fitur ini membantu pemilik/admin toko membuat daftar pesanan pembelian (**Purchase Order / PO**) untuk bahan baku yang stoknya menipis, lalu mengirimkannya ke supplier.

### Alur Penggunaan:

1. **Saran Restok Otomatis**:
   - Buka menu **PO List (Restok)** di sidebar.
   - Jika ada bahan baku yang stoknya hampir habis atau habis, sistem otomatis menampilkannya di kotak paling atas dan mengelompokkannya per **Supplier**.
   - Klik **"Buat PO untuk Supplier Ini"** untuk langsung membuat daftar pesanan tanpa perlu mengetik satu per satu.
2. **Buat PO Manual atau dari Forecasting**:
   - Bisa juga klik **"Buat PO Baru"** untuk memilih supplier dan bahan baku secara manual.
   - Atau dari halaman **Forecasting SMA**, klik **"Buat PO Restok ke Supplier"** agar jumlah pesanan otomatis mengikuti hasil hitungan prediksi.
3. **Kirim Pesanan ke Supplier**:
   - Setelah PO dibuat, Anda bisa langsung mengirimkannya ke supplier melalui:
     - **WhatsApp**: Sistem otomatis menyusun pesan berisi daftar bahan, jumlah, dan estimasi total harga, lalu membuka WhatsApp ke nomor supplier. Status PO otomatis berubah menjadi _Dikirim ke Supplier_.
     - **Download PDF**: Mengunduh surat PO resmi dalam format PDF untuk dicetak atau dikirim.
4. **Terima Barang & Stok Bertambah Otomatis**:
   - Saat barang dari supplier sudah datang, klik tombol **Terima** pada PO tersebut.
   - Stok bahan baku akan **otomatis bertambah** dan langsung tercatat di riwayat **Barang Masuk** (tanpa perlu input ulang secara manual).

---

## 2. Penjelasan Teknis (Untuk Developer)

### Daftar File yang Belum Di-Commit

- **File Baru**:
  - `backend/src/controllers/purchaseOrderController.js`
  - `backend/src/routes/purchaseOrderRoutes.js`
  - `frontend/src/pages/PurchaseOrdersPage.jsx`
- **File Dimodifikasi**:
  - `backend/prisma/schema.prisma`
  - `backend/src/server.js`
  - `frontend/src/App.jsx`
  - `frontend/src/components/layout/Sidebar.jsx`
  - `frontend/src/pages/ForecastPage.jsx`

### Detail Implementasi

1. **Database (`backend/prisma/schema.prisma`)**:
   - Menambahkan model `PurchaseOrder` (`poNumber`, `status`: `DRAFT | SENT | RECEIVED | CANCELLED`, `totalEstimatedCost`, `notes`, `orderDate`, `sentAt`, `receivedAt`) dan `PurchaseOrderItem` (`materialId`, `quantity`, `unitPrice`, `subtotal`).
2. **Backend API (`/api/purchase-orders` di `server.js`, `purchaseOrderRoutes.js`, `purchaseOrderController.js`)**:
   - `GET /` : Ambil daftar PO (filter opsional `umkmId` & `status`).
   - `GET /restock-candidates` : Ambil bahan baku dengan `currentStock <= minStock` beserta `suggestedQty`.
   - `POST /` : Buat PO baru dengan nomor otomatis `PO-YYYYMMDD-XXX`.
   - `PATCH /:id/status` : Ubah status PO. Jika diubah ke `RECEIVED`, backend menjalankan `prisma.$transaction` untuk membuat record `StockIn` dan melakukan `increment` pada `material.currentStock`.
   - `DELETE /:id` : Hapus PO.
3. **Frontend (`PurchaseOrdersPage.jsx`, `Sidebar.jsx`, `App.jsx`, `ForecastPage.jsx`)**:
   - Rute `/purchase-orders` didaftarkan di `App.jsx` dan menu ditambahkan di `Sidebar.jsx`.
   - `ForecastPage.jsx` mengirim query `?materialId=...&qty=...` ke `/purchase-orders` untuk _auto-fill_ form PO.
   - `PurchaseOrdersPage.jsx` menggunakan `jsPDF` + `jspdf-autotable` untuk ekspor PDF, URL `https://wa.me/` untuk kirim WhatsApp, dan memicu `window.dispatchEvent(new CustomEvent('stockUpdated'))` saat PO berstatus `RECEIVED` agar `Navbar`, `DashboardPage`, dan `StockPage` ikut sinkron.
