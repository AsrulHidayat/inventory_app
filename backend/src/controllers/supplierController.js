import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const normalizeCategories = (categories) => {
  if (Array.isArray(categories)) {
    return categories
      .filter(category => typeof category === 'string')
      .map(category => category.trim())
      .filter(Boolean);
  }

  if (typeof categories !== 'string') {
    return [];
  }

  try {
    const parsed = JSON.parse(categories);
    if (Array.isArray(parsed)) {
      return normalizeCategories(parsed);
    }
  } catch (error) {
    // Treat plain text as a comma-separated category list.
  }

  return categories
    .split(',')
    .map(category => category.trim())
    .filter(Boolean);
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

    const formatted = suppliers.map(s => {
      let categoriesList = [];
      if (s.categories) {
        try {
          const parsed = JSON.parse(s.categories);
          if (Array.isArray(parsed)) categoriesList = parsed;
          else if (typeof s.categories === 'string') categoriesList = s.categories.split(',').map(c => c.trim()).filter(Boolean);
        } catch (e) {
          if (typeof s.categories === 'string') {
            categoriesList = s.categories.split(',').map(c => c.trim()).filter(Boolean);
          }
        }
      }
      return {
        ...s,
        categoriesList
      };
    });

    return res.json({ success: true, data: formatted });
  } catch (error) {
    console.error('getSuppliers error:', error);
    return res.status(500).json({ success: false, message: 'Gagal mengambil data supplier.' });
  }
};

export const createSupplier = async (req, res) => {
  const { code, name, address, phone, email, notes, categories, umkmId } = req.body;
  try {
    const normalizedCategories = normalizeCategories(categories);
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

    let categoriesList = normalizedCategories;

    return res.status(201).json({ 
      success: true, 
      message: 'Supplier berhasil ditambahkan.', 
      data: { ...supplier, categoriesList } 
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
    const normalizedCategories = normalizeCategories(categories);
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

    let categoriesList = normalizedCategories;

    return res.json({ 
      success: true, 
      message: 'Supplier berhasil diperbarui.', 
      data: { ...updated, categoriesList } 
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
