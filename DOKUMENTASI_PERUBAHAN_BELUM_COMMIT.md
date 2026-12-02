# Dokumentasi Perubahan Belum Di-Commit

- **Tanggal & Waktu**: 2 Desember 2026, 14:42 WITA
- **Fitur**: **PO List (Purchase Order) Restok Bahan Baku ke Supplier**

---

## 1. Cara Kerja Fitur (Bahasa Sederhana)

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
     - **WhatsApp**: Sistem otomatis menyusun pesan berisi daftar bahan, jumlah, dan estimasi total harga, lalu membuka WhatsApp ke nomor supplier. Status PO otomatis berubah menjadi *Dikirim ke Supplier*.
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
   - `ForecastPage.jsx` mengirim query `?materialId=...&qty=...` ke `/purchase-orders` untuk *auto-fill* form PO.
   - `PurchaseOrdersPage.jsx` menggunakan `jsPDF` + `jspdf-autotable` untuk ekspor PDF, URL `https://wa.me/` untuk kirim WhatsApp, dan memicu `window.dispatchEvent(new CustomEvent('stockUpdated'))` saat PO berstatus `RECEIVED` agar `Navbar`, `DashboardPage`, dan `StockPage` ikut sinkron.
