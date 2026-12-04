# Dokumentasi Perubahan Belum Di-Commit

- **Tanggal & Waktu**: 4 Desember 2026, 16:55 WITA
- **Ringkasan**: Penyempurnaan Login, PO List (tanpa harga & pesan bahan baru dari kategori supplier), Fitur Reset Data, Perbaikan Tanggal PDF, Urutan Menu Sidebar, dan Penghapusan Fitur Panduan.

---

## 1. Cara Kerja Fitur (Bahasa Sederhana)

1. **Login Menggunakan Nama User**:
   - Di halaman login, pengguna cukup memasukkan **Nama User** dan password (tidak harus mengetik alamat email).
2. **Pembuatan PO Tanpa Harus Terdaftar di Master Bahan Baku & Tanpa Harga**:
   - Menu **PO List (Restok)** kini berada tepat di bawah **Data Supplier**.
   - Saat membuat PO, tampilan harga/estimasi biaya sudah dihilangkan (di tabel, form, detail, pesan WhatsApp, dan PDF).
   - Pengguna cukup memilih **Supplier**, lalu langsung memilih kategori bahan yang disediakan supplier tersebut (mis. `Tepung`, `Gula Pasir`, `Kanji`), menentukan jumlah (**Qty**), dan **Satuan** — bahan tidak perlu ada di Master Bahan Baku terlebih dahulu.
   - Saat PO ditandai **Diterima**, bahan baru tersebut otomatis dibuatkan datanya di **Master Bahan Baku** dan stoknya langsung bertambah.
3. **Tanggal PDF Konsisten dengan Web**:
   - Tanggal pada dokumen PDF Purchase Order kini selalu sama persis dengan tanggal yang tampil di halaman web.
4. **Reset Data di Pengaturan**:
   - Di halaman **Pengaturan**, tersedia bagian **Zona Berbahaya — Reset Data Inventaris**.
   - Saat diklik, muncul peringatan dan pengguna wajib memasukkan **password akun** terlebih dahulu sebelum seluruh data bahan baku, supplier, transaksi, PO, dan peramalan dihapus.
5. **Penghapusan Fitur Panduan**:
   - Tombol dan pop-up **Panduan** (tur interaktif) telah dihapus agar tampilan lebih bersih.

---

## 2. Penjelasan Teknis (Untuk Developer)

### Daftar File yang Belum Di-Commit
- `backend/prisma/schema.prisma`
- `backend/src/controllers/authController.js`
- `backend/src/controllers/purchaseOrderController.js`
- `backend/src/routes/authRoutes.js`
- `frontend/src/App.jsx`
- `frontend/src/components/layout/Navbar.jsx`
- `frontend/src/components/layout/Sidebar.jsx`
- `frontend/src/pages/LoginPage.jsx`
- `frontend/src/pages/PurchaseOrdersPage.jsx`
- `frontend/src/pages/SettingsPage.jsx`

### Detail Implementasi
1. **Login Nama User (`authController.js`, `authRoutes.js`, `LoginPage.jsx`)**:
   - Validasi `.isEmail()` pada `/api/auth/login` dihapus di `authRoutes.js`.
   - `login()` di `authController.js` menggunakan `prisma.user.findFirst` dengan `OR: [{ name: identifier }, { email: identifier }]`.
   - `LoginPage.jsx` mengubah input menjadi `type="text"` dengan label **Nama User**.
2. **PO List & Auto-Create Material (`schema.prisma`, `purchaseOrderController.js`, `PurchaseOrdersPage.jsx`)**:
   - `PurchaseOrderItem` di `schema.prisma` kini memiliki `materialId Int?` (opsional) serta `itemName`, `category`, dan `unit`.
   - `updatePurchaseOrderStatus` (`RECEIVED`) di `purchaseOrderController.js` otomatis membuat record `Material` baru jika `item.materialId` kosong, lalu mencatat `StockIn` di dalam `prisma.$transaction`.
   - `PurchaseOrdersPage.jsx` menghapus seluruh kolom/elemen harga, menggunakan helper `formatDateIndo()` untuk konsistensi tanggal web & PDF, dan menampilkan dropdown kategori dari `supplier.categories`.
3. **Reset Data (`authController.js`, `authRoutes.js`, `SettingsPage.jsx`)**:
   - Endpoint `POST /api/auth/reset-data` memverifikasi password via `bcrypt.compare`, lalu menghapus `PurchaseOrder`, `StockIn`, `StockOut`, `Forecast`, `Material`, dan `Supplier` (difilter per `umkmId` jika ada) dalam `prisma.$transaction`.
   - `SettingsPage.jsx` menggunakan `Swal.fire` dengan `input: 'password'` sebelum memanggil endpoint reset.
4. **Sidebar & Penghapusan Panduan (`Sidebar.jsx`, `App.jsx`, `Navbar.jsx`)**:
   - `Sidebar.jsx` memindahkan item `PO List (Restok)` tepat di bawah `Data Supplier`.
   - `App.jsx` dan `Navbar.jsx` menghapus `TourProvider`, `TourOverlay`, `useTour`, dan tombol `#tour-start-btn`.
