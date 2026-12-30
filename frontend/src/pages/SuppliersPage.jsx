import React, { useState, useEffect } from 'react';
import { Plus, Users, Search, Edit, Trash2, Phone, Mail, MapPin, Tag, Check, X } from 'lucide-react';
import api from '../services/api';
import Modal from '../components/common/Modal';
import { useAuth } from '../context/AuthContext';
import Swal from 'sweetalert2';

const CATEGORY_SUGGESTIONS = ['Tepung', 'Dairy & Lemak', 'Minyak & Bumbu', 'Isian & Toping', 'Kemasan & Packaging'];
const UNIT_OPTIONS = ['Kg', 'Liter', 'Pcs', 'Bungkus', 'Kaleng', 'Sak', 'Dus', 'Gram', 'Botol', 'Pack'];

const normalizeCategoryDetails = (sup) => {
  if (Array.isArray(sup?.categoryDetails) && sup.categoryDetails.length > 0) {
    return sup.categoryDetails.map(c => ({
      name: String(c.name || '').trim(),
      price: Number(c.price) || 0,
      unit: c.unit || 'Kg'
    })).filter(c => c.name);
  }
  return (sup?.categoriesList || []).map(c => ({
    name: typeof c === 'string' ? c : String(c?.name || ''),
    price: typeof c === 'object' ? (Number(c?.price) || 0) : 0,
    unit: typeof c === 'object' ? (c?.unit || 'Kg') : 'Kg'
  })).filter(c => c.name);
};

export default function SuppliersPage() {
  const { activeUmkmId } = useAuth();
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState(null);
  const [newCatInput, setNewCatInput] = useState('');
  const [newCatPrice, setNewCatPrice] = useState('');
  const [newCatUnit, setNewCatUnit] = useState('Kg');

  const [formData, setFormData] = useState({
    code: '',
    name: '',
    phone: '',
    email: '',
    address: '',
    notes: '',
    selectedCategories: [],
  });

  const fetchSuppliers = async () => {
    try {
      setLoading(true);
      const res = await api.get('/suppliers', {
        params: activeUmkmId ? { umkmId: activeUmkmId } : {}
      });
      if (res.data?.success) {
        setSuppliers(res.data.data);
      }
    } catch (err) {
      console.error('Error fetching suppliers from API:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSuppliers();
  }, [activeUmkmId]);

  const filteredSuppliers = suppliers.filter(s =>
    (s.name || '').toLowerCase().includes(search.toLowerCase()) ||
    (s.code || '').toLowerCase().includes(search.toLowerCase()) ||
    (s.address || '').toLowerCase().includes(search.toLowerCase())
  );

  const handleOpenModal = (sup = null) => {
    if (sup) {
      setEditingSupplier(sup);
      setFormData({
        code: sup.code || '',
        name: sup.name || '',
        phone: sup.phone || '',
        email: sup.email || '',
        address: sup.address || '',
        notes: sup.notes || '',
        selectedCategories: normalizeCategoryDetails(sup),
      });
    } else {
      setEditingSupplier(null);
      setFormData({
        code: `SUP-${String(suppliers.length + 1).padStart(3, '0')}`,
        name: '',
        phone: '',
        email: '',
        address: '',
        notes: '',
        selectedCategories: [],
      });
    }
    setNewCatInput('');
    setNewCatPrice('');
    setNewCatUnit('Kg');
    setIsModalOpen(true);
  };

  const removeCategory = (catName) => {
    setFormData(prev => ({
      ...prev,
      selectedCategories: prev.selectedCategories.filter(
        c => c.name.toLowerCase() !== catName.toLowerCase()
      )
    }));
  };

  const handleCategoryFieldChange = (idx, field, value) => {
    setFormData(prev => ({
      ...prev,
      selectedCategories: prev.selectedCategories.map((c, i) =>
        i === idx
          ? { ...c, [field]: field === 'price' ? Math.max(0, Number(value) || 0) : value }
          : c
      )
    }));
  };

  const handleAddCustomCategoryTag = () => {
    if (!newCatInput.trim()) return;
    const catName = newCatInput.trim();
    const catPrice = Math.max(0, Number(newCatPrice) || 0);
    const catUnit = newCatUnit || 'Kg';

    setFormData(prev => {
      const existsIdx = prev.selectedCategories.findIndex(
        c => c.name.toLowerCase() === catName.toLowerCase()
      );
      if (existsIdx >= 0) {
        const updated = [...prev.selectedCategories];
        updated[existsIdx] = { name: catName, price: catPrice, unit: catUnit };
        return { ...prev, selectedCategories: updated };
      }
      return {
        ...prev,
        selectedCategories: [...prev.selectedCategories, { name: catName, price: catPrice, unit: catUnit }]
      };
    });
    setNewCatInput('');
    setNewCatPrice('');
    setNewCatUnit('Kg');
  };

  const handleSave = async (e) => {
    e.preventDefault();
    let categoriesToSave = [...formData.selectedCategories];
    if (newCatInput.trim()) {
      const catName = newCatInput.trim();
      const exists = categoriesToSave.some(c => c.name.toLowerCase() === catName.toLowerCase());
      if (!exists) {
        categoriesToSave.push({
          name: catName,
          price: Math.max(0, Number(newCatPrice) || 0),
          unit: newCatUnit || 'Kg'
        });
      }
    }

    if (categoriesToSave.length === 0) {
      Swal.fire('Perhatian', 'Tambahkan minimal 1 kategori beserta harga dan satuannya.', 'warning');
      return;
    }

    try {
      const payload = {
        code: formData.code,
        name: formData.name,
        phone: formData.phone,
        email: formData.email,
        address: formData.address,
        notes: formData.notes,
        categories: categoriesToSave,
        umkmId: activeUmkmId
      };

      if (editingSupplier) {
        const res = await api.put(`/suppliers/${editingSupplier.id}`, payload);
        if (res.data?.success) {
          Swal.fire('Berhasil!', 'Data supplier dan kategori berhasil diperbarui!', 'success');
          fetchSuppliers();
        }
      } else {
        const res = await api.post('/suppliers', payload);
        if (res.data?.success) {
          Swal.fire('Berhasil!', 'Supplier baru dan daftar kategorinya berhasil ditambahkan!', 'success');
          fetchSuppliers();
        }
      }
      setIsModalOpen(false);
    } catch (err) {
      console.error('Error saving supplier:', err);
      Swal.fire('Gagal', err.response?.data?.message || 'Gagal menyimpan supplier.', 'error');
    }
  };

  const handleDelete = (id, name) => {
    Swal.fire({
      title: 'Hapus Supplier?',
      text: `Yakin ingin menghapus supplier "${name}" dari database?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#EF4444',
      confirmButtonText: 'Hapus',
    }).then(async (res) => {
      if (res.isConfirmed) {
        try {
          const apiRes = await api.delete(`/suppliers/${id}`);
          if (apiRes.data?.success) {
            Swal.fire('Terhapus!', 'Supplier berhasil dihapus dari database.', 'success');
            fetchSuppliers();
          }
        } catch (err) {
          console.error('Error deleting supplier:', err);
          Swal.fire('Gagal Hapus', err.response?.data?.message || 'Gagal menghapus supplier.', 'error');
        }
      }
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <Users className="w-6 h-6 text-amber-500" /> Data Supplier / Pemasok
          </h1>
          <p className="text-xs text-slate-400 mt-1">Atur daftar pemasok dan spesifikasi kategori bahan baku yang disediakan</p>
        </div>

        <button
          onClick={() => handleOpenModal()}
          className="px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-bold shadow-md shadow-amber-500/20 flex items-center gap-1.5 transition-all self-start sm:self-auto cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Tambah Supplier Baru
        </button>
      </div>

      <div className="glass-panel p-4">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, kode, atau alamat supplier..."
            className="w-full pl-10 pr-4 py-2 text-xs bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-200 rounded-xl border border-transparent focus:border-amber-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Grid Supplier Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredSuppliers.map((s) => {
          const cats = normalizeCategoryDetails(s);

          return (
            <div key={s.id} className="glass-card p-5 space-y-3 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-mono font-bold text-amber-600 dark:text-amber-400">{s.code}</span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleOpenModal(s)}
                      className="p-1 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/50 rounded-lg cursor-pointer"
                      title="Edit Supplier"
                    >
                      <Edit className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(s.id, s.name)}
                      className="p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-lg cursor-pointer"
                      title="Hapus Supplier"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">{s.name}</h3>

                {/* Categories Badges */}
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  {cats.length > 0 ? (
                    cats.map(c => (
                      <span key={c.name} className="px-2 py-0.5 rounded-md bg-amber-500/10 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[10px] font-bold border border-amber-500/20">
                        {c.name}
                        {c.price > 0 && ` • Rp ${Number(c.price).toLocaleString('id-ID')}/${c.unit}`}
                        {c.price === 0 && c.unit ? ` (${c.unit})` : ''}
                      </span>
                    ))
                  ) : (
                    <span className="text-[10px] text-slate-400 italic">Kategori belum ditentukan</span>
                  )}
                </div>

                <div className="space-y-1.5 mt-3 text-xs text-slate-600 dark:text-slate-400">
                  <div className="flex items-center gap-2">
                    <Phone className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span>{s.phone || '-'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Mail className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span>{s.email || '-'}</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <MapPin className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                    <span className="leading-snug">{s.address || '-'}</span>
                  </div>
                </div>
              </div>

              {s.notes && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 text-[11px] text-slate-500 italic">
                  "{s.notes}"
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Modal CRUD Supplier */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingSupplier ? 'Edit Data Supplier' : 'Tambah Supplier Baru'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Kode Supplier</label>
              <input
                type="text"
                required
                value={formData.code}
                onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                className="w-full px-3 py-2 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-mono font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Nama Supplier</label>
              <input
                type="text"
                required
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="UD Sumber Terigu..."
                className="w-full px-3 py-2 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold"
              />
            </div>
          </div>

          {/* Kategori Bahan Baku, Harga Paten & Satuan */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Kategori, Harga & Satuan Paten
            </label>
            <div className="p-3 bg-slate-100 dark:bg-slate-900/60 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
              {/* Selected Categories List with Fixed Price & Unit */}
              <div className="space-y-2 min-h-[28px]">
                {formData.selectedCategories.length === 0 ? (
                  <span className="text-xs text-slate-400 italic block">Belum ada kategori yang ditambahkan.</span>
                ) : (
                  formData.selectedCategories.map((cat, idx) => (
                    <div
                      key={cat.name}
                      className="grid grid-cols-12 gap-2 items-center p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                    >
                      <div className="col-span-5">
                        <span className="text-xs font-bold text-amber-600 dark:text-amber-400 block truncate">
                          {cat.name}
                        </span>
                      </div>
                      <div className="col-span-4">
                        <div className="relative">
                          <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] text-slate-400 font-semibold">Rp</span>
                          <input
                            type="number"
                            min="0"
                            value={cat.price}
                            onChange={(e) => handleCategoryFieldChange(idx, 'price', e.target.value)}
                            className="w-full pl-6 pr-2 py-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-xs font-bold"
                            placeholder="Harga"
                          />
                        </div>
                      </div>
                      <div className="col-span-2">
                        <select
                          value={cat.unit || 'Kg'}
                          onChange={(e) => handleCategoryFieldChange(idx, 'unit', e.target.value)}
                          className="w-full px-1.5 py-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-xs font-semibold"
                        >
                          {UNIT_OPTIONS.map(u => (
                            <option key={u} value={u}>{u}</option>
                          ))}
                        </select>
                      </div>
                      <div className="col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => removeCategory(cat.name)}
                          className="p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md transition-colors cursor-pointer"
                          title="Hapus Kategori"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Add Custom Category Input with Price & Unit */}
              <div className="grid grid-cols-12 gap-2 items-center pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="col-span-5">
                  <input
                    type="text"
                    list="supplier-category-suggestions"
                    required={formData.selectedCategories.length === 0}
                    value={newCatInput}
                    onChange={(e) => setNewCatInput(e.target.value)}
                    placeholder="Kategori (mis: Tepung)"
                    className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs focus:border-amber-500 focus:outline-none"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustomCategoryTag();
                      }
                    }}
                  />
                  <datalist id="supplier-category-suggestions">
                    {CATEGORY_SUGGESTIONS.map(cat => (
                      <option key={cat} value={cat} />
                    ))}
                  </datalist>
                </div>
                <div className="col-span-3">
                  <input
                    type="number"
                    min="0"
                    value={newCatPrice}
                    onChange={(e) => setNewCatPrice(e.target.value)}
                    placeholder="Harga (Rp)"
                    className="w-full px-2 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs focus:border-amber-500 focus:outline-none"
                  />
                </div>
                <div className="col-span-2">
                  <select
                    value={newCatUnit}
                    onChange={(e) => setNewCatUnit(e.target.value)}
                    className="w-full px-1.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs font-semibold"
                  >
                    {UNIT_OPTIONS.map(u => (
                      <option key={u} value={u}>{u}</option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2">
                  <button
                    type="button"
                    onClick={handleAddCustomCategoryTag}
                    className="w-full px-2 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-bold cursor-pointer"
                  >
                    + Tambah
                  </button>
                </div>
              </div>
            </div>
          </div>



          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">No. HP / WhatsApp</label>
              <input
                type="text"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                placeholder="0812..."
                className="w-full px-3 py-2 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Email</label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                placeholder="supplier@email.com"
                className="w-full px-3 py-2 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Alamat Lengkap</label>
            <textarea
              rows={2}
              value={formData.address}
              onChange={(e) => setFormData({ ...formData, address: e.target.value })}
              placeholder="Jl. Poros..."
              className="w-full px-3 py-2 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Catatan</label>
            <input
              type="text"
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              placeholder="Spesialis tepung terigu..."
              className="w-full px-3 py-2 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs"
            />
          </div>

          <div className="pt-4 flex items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-xl text-xs font-bold cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-bold shadow-md cursor-pointer"
            >
              Simpan Supplier
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
