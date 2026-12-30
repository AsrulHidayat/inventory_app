import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const normalizeCategoryItems = (categories) => {
  let rawList = [];

  if (Array.isArray(categories)) {
    rawList = categories;
  } else if (typeof categories === 'string') {
    try {
      const parsed = JSON.parse(categories);
      if (Array.isArray(parsed)) {
        rawList = parsed;
      } else {
        rawList = categories.split(',').map(c => c.trim()).filter(Boolean);
      }
    } catch {
      rawList = categories.split(',').map(c => c.trim()).filter(Boolean);
    }
  }

  const dedupedMap = new Map();
  for (const item of rawList) {
    if (typeof item === 'string') {
      const name = item.trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (!dedupedMap.has(key)) {
        dedupedMap.set(key, { name, price: 0, unit: 'Kg' });
      }
    } else if (item && typeof item === 'object') {
      const name = String(item.name || item.category || '').trim();
      if (!name) continue;
      const price = Math.max(0, Number(item.price) || 0);
      const unit = String(item.unit || 'Kg').trim() || 'Kg';
      dedupedMap.set(name.toLowerCase(), { name, price, unit });
    }
  }

  return Array.from(dedupedMap.values());
};

const formatSupplierResponse = (supplier) => {
  const categoryDetails = normalizeCategoryItems(supplier.categories);
  return {
    ...supplier,
    categoryDetails,
    categoriesList: categoryDetails.map(c => c.name)
  };
};

export const getSuppliers = async (req, res) => {
  try {
    const { umkmId } = req.query;
    const userRole = typeof req.user?.role === 'object' ? req.user?.role?.name : req.user?.role;
    
    const where = {};
    if (umkmId) {
      where.OR = [
        { umkmId: Number(umkmId) },
        { umkmId: null }
      ];
    } else if (userRole === 'PEMILIK' && req.user?.umkmId) {
      where.OR = [
        { umkmId: req.user.umkmId },
        { umkmId: null }
      ];
    }

    const suppliers = await prisma.supplier.findMany({
      where,
      orderBy: { name: 'asc' },
      include: { _count: { select: { materials: true } } }
    });

    const formatted = suppliers.map(formatSupplierResponse);

    return res.json({ success: true, data: formatted });
  } catch (error) {
    console.error('getSuppliers error:', error);
    return res.status(500).json({ success: false, message: 'Gagal mengambil data supplier.' });
  }
};

export const createSupplier = async (req, res) => {
  const { code, name, address, phone, email, notes, categories, umkmId } = req.body;
  try {
    const normalizedCategories = normalizeCategoryItems(categories);
    if (normalizedCategories.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Kategori supplier wajib diisi.'
      });
    }

    const targetUmkmId = umkmId ? Number(umkmId) : (req.user?.umkmId || null);

    let validUmkmId = null;
    if (targetUmkmId) {
      const umkmExists = await prisma.umkm.findUnique({ where: { id: targetUmkmId } });
      if (umkmExists) {
        validUmkmId = targetUmkmId;
      } else if (req.user?.umkmId) {
        const userUmkmExists = await prisma.umkm.findUnique({ where: { id: req.user.umkmId } });
        if (userUmkmExists) validUmkmId = req.user.umkmId;
      }
    }

    let supCode = code;
    if (!supCode) {
      const count = await prisma.supplier.count();
      supCode = `SUP-${String(count + 1).padStart(3, '0')}`;
    }

    const catString = JSON.stringify(normalizedCategories);

    const supplier = await prisma.supplier.create({
      data: {
        code: supCode,
        name,
        address: address || null,
        phone: phone || null,
        email: email || null,
        notes: notes || null,
        categories: catString,
        umkmId: validUmkmId
      }
    });

    return res.status(201).json({ 
      success: true, 
      message: 'Supplier berhasil ditambahkan.', 
      data: formatSupplierResponse(supplier)
    });
  } catch (error) {
    console.error('createSupplier error:', error);
    return res.status(500).json({ success: false, message: error.message || 'Gagal menambahkan supplier.' });
  }
};

export const updateSupplier = async (req, res) => {
  const { id } = req.params;
  const { code, name, address, phone, email, notes, categories, umkmId } = req.body;
  try {
    const normalizedCategories = normalizeCategoryItems(categories);
    if (normalizedCategories.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Kategori supplier wajib diisi.'
      });
    }

    const catString = JSON.stringify(normalizedCategories);

    const targetId = Number(id);

    let validUmkmId = undefined;
    if (umkmId !== undefined) {
      if (umkmId === null) {
        validUmkmId = null;
      } else {
        const umkmExists = await prisma.umkm.findUnique({ where: { id: Number(umkmId) } });
        if (umkmExists) {
          validUmkmId = Number(umkmId);
        }
      }
    }

    const updateData = {
      code,
      name,
      address: address || null,
      phone: phone || null,
      email: email || null,
      notes: notes || null,
      categories: catString,
    };

    if (validUmkmId !== undefined) {
      updateData.umkmId = validUmkmId;
    }

    const updated = await prisma.supplier.update({
      where: { id: targetId },
      data: updateData
    });

    return res.json({ 
      success: true, 
      message: 'Supplier berhasil diperbarui.', 
      data: formatSupplierResponse(updated)
    });
  } catch (error) {
    console.error('updateSupplier error:', error);
    return res.status(500).json({ success: false, message: error.message || 'Gagal memperbarui supplier.' });
  }
};

export const deleteSupplier = async (req, res) => {
  const { id } = req.params;
  try {
    await prisma.supplier.delete({ where: { id: Number(id) } });
    return res.json({ success: true, message: 'Supplier berhasil dihapus.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Gagal menghapus supplier.' });
  }
};
