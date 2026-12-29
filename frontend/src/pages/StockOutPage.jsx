import React, { useState, useEffect } from 'react';
import { Plus, Search, ArrowUpRight, Trash2, AlertCircle, ArrowUpDown, ArrowUp, ArrowDown } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import Modal from '../components/common/Modal';
import Swal from 'sweetalert2';

export default function StockOutPage() {
  const { activeUmkmId, user } = useAuth();
  const [materials, setMaterials] = useState([]);
  const [stockOuts, setStockOuts] = useState([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [materialFilter, setMaterialFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState('date-desc');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formData, setFormData] = useState({
    materialId: '',
    quantity: 5,
    productionPurpose: 'Produksi Kue Harian',
    date: new Date().toISOString().split('T')[0],
    notes: '',
  });

  const fetchStockOuts = async () => {
    try {
      setLoading(true);
      const res = await api.get('/transactions/out', {
        params: activeUmkmId ? { umkmId: activeUmkmId } : {}
      });
      if (res.data?.success) {
        setStockOuts(res.data.data.map(item => ({
          id: item.id,
          transactionCode: item.transactionCode,
          materialId: item.materialId,
          materialName: item.material?.name || '-',
          productionPurpose: item.productionPurpose || 'Produksi',
          quantity: item.quantity,
          unit: item.material?.unit || 'Kg',
          date: new Date(item.date).toISOString().split('T')[0],
          notes: item.notes,
          userName: item.user?.name || 'Petugas',
        })));
      }
    } catch (err) {
      console.error('Error fetching stock outs from API:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchMaterials = async () => {
    try {
      const res = await api.get('/materials', { params: activeUmkmId ? { umkmId: activeUmkmId } : {} });
      if (res.data?.success) {
        setMaterials(res.data.data);
        if (res.data.data.length > 0 && !formData.materialId) {
          setFormData(prev => ({
            ...prev,
            materialId: res.data.data[0].id
          }));
        }
      }
    } catch (err) {
      console.error('Error fetching materials for stockOut:', err);
    }
  };

  useEffect(() => {
    fetchStockOuts();
    fetchMaterials();
  }, [activeUmkmId]);

  const availableMaterials = materials.filter(m => !activeUmkmId || Number(m.umkmId) === Number(activeUmkmId));

  const filteredTransactions = stockOuts
    .filter(t => {
      const normalizedSearch = search.trim().toLowerCase();
      const matchesSearch = !normalizedSearch ||
        (t.materialName || '').toLowerCase().includes(normalizedSearch) ||
        (t.transactionCode || '').toLowerCase().includes(normalizedSearch) ||
        (t.productionPurpose || '').toLowerCase().includes(normalizedSearch);
      return matchesSearch &&
        (!materialFilter || t.materialName === materialFilter) &&
        (!dateFrom || t.date >= dateFrom) &&
        (!dateTo || t.date <= dateTo);
    })
    .sort((a, b) => {
      if (sortBy === 'date-asc') return a.date.localeCompare(b.date);
      if (sortBy === 'code-asc') return a.transactionCode.localeCompare(b.transactionCode);
      if (sortBy === 'code-desc') return b.transactionCode.localeCompare(a.transactionCode);
      if (sortBy === 'material-asc') return a.materialName.localeCompare(b.materialName, 'id');
      if (sortBy === 'material-desc') return b.materialName.localeCompare(a.materialName, 'id');
      if (sortBy === 'purpose-asc') return a.productionPurpose.localeCompare(b.productionPurpose, 'id');
      if (sortBy === 'purpose-desc') return b.productionPurpose.localeCompare(a.productionPurpose, 'id');
      if (sortBy === 'quantity-desc') return b.quantity - a.quantity;
      if (sortBy === 'quantity-asc') return a.quantity - b.quantity;
      if (sortBy === 'user-asc') return a.userName.localeCompare(b.userName, 'id');
      if (sortBy === 'user-desc') return b.userName.localeCompare(a.userName, 'id');
      return b.date.localeCompare(a.date);
    });

  const materialFilterOptions = [...new Set(stockOuts.map(t => t.materialName).filter(name => name && name !== '-'))]
    .sort((a, b) => a.localeCompare(b, 'id'));

  const toggleSort = (field) => {
    const pairs = {
      date: ['date-asc', 'date-desc'],
      code: ['code-asc', 'code-desc'],
      material: ['material-asc', 'material-desc'],
      purpose: ['purpose-asc', 'purpose-desc'],
      quantity: ['quantity-asc', 'quantity-desc'],
      user: ['user-asc', 'user-desc']
    };
    const [ascending, descending] = pairs[field];
    setSortBy(current => current === ascending ? descending : ascending);
  };

  const sortIcon = (field) => {
    const pairs = {
      date: ['date-asc', 'date-desc'],
      code: ['code-asc', 'code-desc'],
      material: ['material-asc', 'material-desc'],
      purpose: ['purpose-asc', 'purpose-desc'],
      quantity: ['quantity-asc', 'quantity-desc'],
      user: ['user-asc', 'user-desc']
    };
    if (sortBy === pairs[field][0]) return <ArrowUp className="w-3 h-3" />;
    if (sortBy === pairs[field][1]) return <ArrowDown className="w-3 h-3" />;
    return <ArrowUpDown className="w-3 h-3 opacity-60" />;
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        materialId: Number(formData.materialId),
        quantity: Number(formData.quantity),
        productionPurpose: formData.productionPurpose,
        date: formData.date,
        notes: formData.notes
      };

      const res = await api.post('/transactions/out', payload);
      if (res.data?.success) {
        window.dispatchEvent(new CustomEvent('stockUpdated'));
        Swal.fire({
          icon: 'success',
          title: 'Barang Keluar Dicatat!',
          text: res.data.message || 'Transaksi berhasil disimpan ke database MySQL.',
          timer: 1500,
          showConfirmButton: false,
        });
        fetchStockOuts();
        fetchMaterials();
        setIsModalOpen(false);
      }
    } catch (err) {
      console.error('Error saving stock out:', err);
      Swal.fire('Gagal', err.response?.data?.message || 'Gagal mencatat transaksi barang keluar.', 'error');
    }
  };

  const handleDelete = (id) => {
    Swal.fire({
      title: 'Hapus Transaksi?',
      text: 'Transaksi barang keluar ini akan dihapus dari database & stok akan dikembalikan.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#EF4444',
      confirmButtonText: 'Ya, Hapus!',
      cancelButtonText: 'Batal'
    }).then(async (res) => {
      if (res.isConfirmed) {
        try {
          const apiRes = await api.delete(`/transactions/out/${id}`);
          if (apiRes.data?.success) {
            window.dispatchEvent(new CustomEvent('stockUpdated'));
            Swal.fire('Terhapus!', 'Transaksi berhasil dihapus dari database.', 'success');
            fetchStockOuts();
            fetchMaterials();
          }
        } catch (err) {
          console.error('Error deleting stockOut:', err);
          Swal.fire('Gagal Hapus', err.response?.data?.message || 'Gagal menghapus transaksi.', 'error');
        }
      }
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <ArrowUpRight className="w-6 h-6 text-rose-500" /> Transaksi Barang Keluar
          </h1>
          <p className="text-xs text-slate-400 mt-1">Pencatatan penggunaan bahan baku untuk keperluan produksi kue/kuliner</p>
        </div>

        <button
          onClick={() => setIsModalOpen(true)}
          className="px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold shadow-md flex items-center gap-1.5 transition-all self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" /> Input Barang Keluar
        </button>
      </div>

      <div className="glass-panel p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari kode transaksi, bahan baku, atau keperluan produksi..."
            className="w-full pl-10 pr-4 py-2 text-xs bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-200 rounded-xl border border-transparent focus:border-rose-500 focus:outline-none"
          />
        </div>
        <select
          value={materialFilter}
          onChange={(e) => setMaterialFilter(e.target.value)}
          aria-label="Filter transaksi berdasarkan bahan baku"
          className="w-full px-3 py-2 text-xs rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
        >
          <option value="">Semua Bahan Baku</option>
          {materialFilterOptions.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
        <input
          type="date"
          value={dateFrom}
          max={dateTo || undefined}
          onChange={(e) => setDateFrom(e.target.value)}
          aria-label="Tanggal barang keluar mulai"
          className="w-full px-3 py-2 text-xs rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
        />
        <input
          type="date"
          value={dateTo}
          min={dateFrom || undefined}
          onChange={(e) => setDateTo(e.target.value)}
          aria-label="Tanggal barang keluar sampai"
          className="w-full px-3 py-2 text-xs rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
        />
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          aria-label="Urutkan transaksi barang keluar"
          className="w-full px-3 py-2 text-xs rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
        >
          <option value="date-desc">Tanggal terbaru</option>
          <option value="date-asc">Tanggal terlama</option>
          <option value="code-asc">Kode transaksi A-Z</option>
          <option value="code-desc">Kode transaksi Z-A</option>
          <option value="material-asc">Bahan baku A-Z</option>
          <option value="material-desc">Bahan baku Z-A</option>
          <option value="purpose-asc">Keperluan A-Z</option>
          <option value="purpose-desc">Keperluan Z-A</option>
          <option value="quantity-desc">Jumlah terbesar</option>
          <option value="quantity-asc">Jumlah terkecil</option>
          <option value="user-asc">Petugas A-Z</option>
          <option value="user-desc">Petugas Z-A</option>
        </select>
      </div>

      {/* Table */}
      <div className="glass-panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/80 dark:bg-slate-900/60 border-b border-slate-200/80 dark:border-slate-800 text-slate-500 font-bold uppercase text-[10px]">
              <tr>
                <th className="py-3 px-4"><button type="button" onClick={() => toggleSort('date')} className="inline-flex items-center gap-1">Tanggal {sortIcon('date')}</button></th>
                <th className="py-3 px-4"><button type="button" onClick={() => toggleSort('code')} className="inline-flex items-center gap-1">Kode Transaksi {sortIcon('code')}</button></th>
                <th className="py-3 px-4"><button type="button" onClick={() => toggleSort('material')} className="inline-flex items-center gap-1">Bahan Baku {sortIcon('material')}</button></th>
                <th className="py-3 px-4"><button type="button" onClick={() => toggleSort('purpose')} className="inline-flex items-center gap-1">Keperluan Produksi {sortIcon('purpose')}</button></th>
                <th className="py-3 px-4"><button type="button" onClick={() => toggleSort('quantity')} className="inline-flex items-center gap-1">Jumlah Keluar {sortIcon('quantity')}</button></th>
                <th className="py-3 px-4"><button type="button" onClick={() => toggleSort('user')} className="inline-flex items-center gap-1">Petugas {sortIcon('user')}</button></th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {filteredTransactions.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-900/40 transition-colors">
                  <td className="py-3 px-4 text-slate-500 font-medium">{t.date}</td>
                  <td className="py-3 px-4 font-mono font-bold text-rose-600 dark:text-rose-400">{t.transactionCode}</td>
                  <td className="py-3 px-4 font-bold text-slate-800 dark:text-slate-100">{t.materialName}</td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{t.productionPurpose}</td>
                  <td className="py-3 px-4 font-black text-rose-600 dark:text-rose-400">-{t.quantity} {t.unit}</td>
                  <td className="py-3 px-4 text-slate-500">{t.userName}</td>
                  <td className="py-3 px-4 text-right">
                    <button
                      onClick={() => handleDelete(t.id)}
                      className="p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-lg transition-colors"
                      title="Hapus"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
              {filteredTransactions.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Tidak ada transaksi barang keluar yang sesuai filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Input Barang Keluar */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Input Transaksi Barang Keluar (Produksi)"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Pilih Bahan Baku</label>
            <select
              value={formData.materialId}
              onChange={(e) => setFormData({ ...formData, materialId: Number(e.target.value) })}
              className="w-full px-3 py-2 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold"
            >
              {availableMaterials.map(m => (
                <option key={m.id} value={m.id}>
                  {m.code} - {m.name} (Tersedia: {m.currentStock} {m.unit})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Jumlah Pengeluaran</label>
              <input
                type="number"
                min="1"
                required
                value={formData.quantity}
                onChange={(e) => setFormData({ ...formData, quantity: e.target.value })}
                className="w-full px-3 py-2 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-rose-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Tanggal Keluar</label>
              <input
                type="date"
                required
                value={formData.date}
                onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                className="w-full px-3 py-2 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Keperluan Produksi</label>
            <input
              type="text"
              required
              value={formData.productionPurpose}
              onChange={(e) => setFormData({ ...formData, productionPurpose: e.target.value })}
              placeholder="Contoh: Produksi Cireng Original 500 Pcs"
              className="w-full px-3 py-2 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Catatan Tambahan</label>
            <textarea
              rows={2}
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              className="w-full px-3 py-2 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs"
            />
          </div>

          <div className="pt-4 flex items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-xl text-xs font-bold"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold shadow-md"
            >
              Simpan Barang Keluar
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
