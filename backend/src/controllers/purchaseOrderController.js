import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// Helper generate nomor PO unik: PO-YYYYMMDD-XXX
const generatePoNumber = async () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const prefix = `PO-${y}${m}${d}`;

  const existingPos = await prisma.purchaseOrder.findMany({
    where: {
      poNumber: { startsWith: `${prefix}-` }
    },
    select: { poNumber: true }
  });

  let maxSeq = 0;
  for (const po of existingPos) {
    const seqPart = Number(po.poNumber.slice(prefix.length + 1));
    if (Number.isInteger(seqPart) && seqPart > maxSeq) {
      maxSeq = seqPart;
    }
  }

  return `${prefix}-${String(maxSeq + 1).padStart(3, '0')}`;
};

// Gabungkan item PO yang produk/kategorinya sama agar tidak terduplikasi
const mergePoItems = (items = []) => {
  const mergedMap = new Map();

  for (const item of items) {
    const qty = Math.max(1, Number(item.quantity) || 1);
    const unitPrice = Math.max(0, Number(item.unitPrice) || 0);
    const matId = item.materialId ? Number(item.materialId) : null;
    const itemName = item.itemName ? String(item.itemName).trim() : null;
    const category = item.category ? String(item.category).trim() : null;
    const unit = (item.unit ? String(item.unit).trim() : 'Kg') || 'Kg';

    const key = matId
      ? `mat:${matId}`
      : `cat:${(category || itemName || '').toLowerCase()}|${unit.toLowerCase()}`;

    if (mergedMap.has(key)) {
      const existing = mergedMap.get(key);
      const nextQty = existing.quantity + qty;
      const nextPrice = existing.unitPrice > 0 ? existing.unitPrice : unitPrice;
      mergedMap.set(key, {
        ...existing,
        quantity: nextQty,
        unitPrice: nextPrice,
        subtotal: nextQty * nextPrice
      });
    } else {
      mergedMap.set(key, {
        materialId: matId,
        itemName: itemName || category,
        category: category || itemName,
        unit,
        quantity: qty,
        unitPrice,
        subtotal: qty * unitPrice
      });
    }
  }

  return Array.from(mergedMap.values());
};

// Ambil semua daftar PO (filter umkmId jika ada)
export const getPurchaseOrders = async (req, res) => {
  try {
    const userRole = typeof req.user?.role === 'object' ? req.user.role?.name : req.user?.role;
    const targetUmkmId = req.query.umkmId ? Number(req.query.umkmId) : (userRole === 'PEMILIK' ? req.user.umkmId : null);

    const where = {};
    if (targetUmkmId) {
      where.umkmId = targetUmkmId;
    }
    if (req.query.status && req.query.status !== 'ALL') {
      where.status = req.query.status;
    }

    const pos = await prisma.purchaseOrder.findMany({
      where,
      include: {
        supplier: true,
        umkm: true,
        user: { select: { id: true, name: true, email: true } },
        items: {
          include: {
            material: true
          }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    return res.json({ success: true, data: pos });
  } catch (error) {
    console.error('Error getPurchaseOrders:', error);
    return res.status(500).json({ success: false, message: 'Gagal mengambil daftar Purchase Order.' });
  }
};

// Ambil bahan baku kritis (stok <= minStock) untuk saran restok cepat
export const getRestockCandidates = async (req, res) => {
  try {
    const userRole = typeof req.user?.role === 'object' ? req.user.role?.name : req.user?.role;
    const targetUmkmId = req.query.umkmId ? Number(req.query.umkmId) : (userRole === 'PEMILIK' ? req.user.umkmId : null);

    const where = {};
    if (targetUmkmId) {
      where.umkmId = targetUmkmId;
    }

    const materials = await prisma.material.findMany({
      where,
      include: {
        supplier: true,
        umkm: true
      },
      orderBy: { currentStock: 'asc' }
    });

    const criticalMaterials = materials
      .filter(m => m.currentStock <= m.minStock)
      .map(m => ({
        ...m,
        suggestedQty: Math.max(1, (m.minStock * 2) - m.currentStock)
      }));

    return res.json({ success: true, data: criticalMaterials });
  } catch (error) {
    console.error('Error getRestockCandidates:', error);
    return res.status(500).json({ success: false, message: 'Gagal mengambil daftar bahan baku kritis.' });
  }
};

// Buat PO baru
export const createPurchaseOrder = async (req, res) => {
  const { supplierId, umkmId, notes, items, status } = req.body;

  if (!supplierId || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({
      success: false,
      message: 'Supplier dan minimal 1 bahan baku wajib dipilih.'
    });
  }

  try {
    const supplier = await prisma.supplier.findUnique({ where: { id: Number(supplierId) } });
    if (!supplier) {
      return res.status(404).json({ success: false, message: 'Supplier tidak ditemukan.' });
    }

    const userRole = typeof req.user?.role === 'object' ? req.user.role?.name : req.user?.role;
    const resolvedUmkmId = umkmId
      ? Number(umkmId)
      : (supplier.umkmId || (userRole === 'PEMILIK' ? req.user.umkmId : null));

    if (!resolvedUmkmId) {
      return res.status(400).json({ success: false, message: 'UMKM tidak valid untuk pembuatan PO.' });
    }

    const formattedItems = mergePoItems(items);

    const initialStatus = status === 'SENT' ? 'SENT' : 'DRAFT';

    // Jika sudah ada PO DRAFT untuk supplier dan UMKM yang sama, gabungkan ke kode PO yang sama
    const existingDraftPo = await prisma.purchaseOrder.findFirst({
      where: {
        supplierId: Number(supplierId),
        umkmId: resolvedUmkmId,
        status: 'DRAFT'
      },
      include: { items: true },
      orderBy: { createdAt: 'desc' }
    });

    if (existingDraftPo) {
      const mergedItems = mergePoItems([...existingDraftPo.items, ...formattedItems]);
      const totalEstimatedCost = mergedItems.reduce((sum, item) => sum + item.subtotal, 0);
      const combinedNotes = [existingDraftPo.notes, notes]
        .map(n => (n || '').trim())
        .filter(Boolean)
        .filter((v, idx, arr) => arr.indexOf(v) === idx)
        .join(' | ');

      const mergedPo = await prisma.$transaction(async (tx) => {
        await tx.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: existingDraftPo.id } });

        return tx.purchaseOrder.update({
          where: { id: existingDraftPo.id },
          data: {
            status: initialStatus,
            sentAt: initialStatus === 'SENT' ? new Date() : existingDraftPo.sentAt,
            totalEstimatedCost,
            notes: combinedNotes,
            items: {
              create: mergedItems
            }
          },
          include: {
            supplier: true,
            umkm: true,
            user: { select: { id: true, name: true } },
            items: { include: { material: true } }
          }
        });
      });

      return res.status(200).json({
        success: true,
        message: `Item digabungkan ke Purchase Order ${existingDraftPo.poNumber} (supplier sama).`,
        data: mergedPo
      });
    }

    const totalEstimatedCost = formattedItems.reduce((sum, item) => sum + item.subtotal, 0);
    const poNumber = await generatePoNumber();

    const createdPo = await prisma.purchaseOrder.create({
      data: {
        poNumber,
        supplierId: Number(supplierId),
        umkmId: resolvedUmkmId,
        userId: req.user.id,
        status: initialStatus,
        totalEstimatedCost,
        notes: notes || '',
        sentAt: initialStatus === 'SENT' ? new Date() : null,
        items: {
          create: formattedItems
        }
      },
      include: {
        supplier: true,
        umkm: true,
        user: { select: { id: true, name: true } },
        items: { include: { material: true } }
      }
    });

    return res.status(201).json({
      success: true,
      message: `Purchase Order ${poNumber} berhasil dibuat.`,
      data: createdPo
    });
  } catch (error) {
    console.error('Error createPurchaseOrder:', error);
    return res.status(500).json({ success: false, message: 'Gagal membuat Purchase Order.' });
  }
};

// Update status PO (DRAFT -> SENT -> RECEIVED / CANCELLED)
// Jika RECEIVED, otomatis catat Barang Masuk (StockIn) dan tambah stok bahan baku
export const updatePurchaseOrderStatus = async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;

  const allowedStatuses = ['DRAFT', 'SENT', 'RECEIVED', 'CANCELLED'];
  if (!allowedStatuses.includes(status)) {
    return res.status(400).json({ success: false, message: 'Status PO tidak valid.' });
  }

  try {
    const existingPo = await prisma.purchaseOrder.findUnique({
      where: { id: Number(id) },
      include: {
        supplier: true,
        items: { include: { material: true } }
      }
    });

    if (!existingPo) {
      return res.status(404).json({ success: false, message: 'Purchase Order tidak ditemukan.' });
    }

    if (existingPo.status === 'RECEIVED') {
      return res.status(400).json({ success: false, message: 'PO yang sudah diterima tidak dapat diubah statusnya.' });
    }

    // Jika status diubah menjadi RECEIVED, lakukan pencatatan StockIn otomatis dalam transaksi
    if (status === 'RECEIVED') {
      const baseCount = await prisma.stockIn.count();

      const updatedPo = await prisma.$transaction(async (tx) => {
        for (let i = 0; i < existingPo.items.length; i++) {
          const item = existingPo.items[i];
          const txCode = `IN-PO-${Date.now().toString().slice(-5)}-${String(baseCount + i + 1).padStart(3, '0')}`;

          let targetMaterialId = item.materialId;

          // Jika item PO belum terhubung ke Master Bahan Baku, cari dulu bahan dengan UMKM, supplier, dan kategori/nama yang sama
          if (!targetMaterialId) {
            const itemCategory = (item.category || 'Lainnya').trim();
            const itemName = (item.itemName || `Bahan PO ${i + 1}`).trim();

            const existingMaterial = await tx.material.findFirst({
              where: {
                umkmId: existingPo.umkmId,
                supplierId: existingPo.supplierId,
                OR: [
                  { category: itemCategory },
                  { name: itemName }
                ]
              }
            });

            if (existingMaterial) {
              targetMaterialId = existingMaterial.id;
              await tx.material.update({
                where: { id: targetMaterialId },
                data: {
                  currentStock: { increment: item.quantity },
                  price: item.unitPrice > 0 ? item.unitPrice : existingMaterial.price
                }
              });
            } else {
              const newMatCode = `BHN-${Date.now().toString().slice(-4)}-${String(i + 1).padStart(2, '0')}`;
              const createdMat = await tx.material.create({
                data: {
                  code: newMatCode,
                  name: itemName,
                  category: itemCategory,
                  unit: item.unit || 'Kg',
                  minStock: 10,
                  price: item.unitPrice || 0,
                  currentStock: item.quantity,
                  supplierId: existingPo.supplierId,
                  umkmId: existingPo.umkmId
                }
              });
              targetMaterialId = createdMat.id;
            }
          } else {
            await tx.material.update({
              where: { id: targetMaterialId },
              data: { currentStock: { increment: item.quantity } }
            });
          }

          await tx.stockIn.create({
            data: {
              transactionCode: txCode,
              materialId: targetMaterialId,
              supplierId: existingPo.supplierId,
              quantity: item.quantity,
              price: item.unitPrice,
              totalPrice: item.subtotal,
              date: new Date(),
              notes: `Penerimaan PO ${existingPo.poNumber} dari ${existingPo.supplier?.name || 'Supplier'}`,
              userId: req.user.id
            }
          });
        }

        return tx.purchaseOrder.update({
          where: { id: Number(id) },
          data: {
            status: 'RECEIVED',
            receivedAt: new Date()
          },
          include: {
            supplier: true,
            umkm: true,
            user: { select: { id: true, name: true } },
            items: { include: { material: true } }
          }
        });
      });

      return res.json({
        success: true,
        message: `PO ${existingPo.poNumber} diterima! Stok bahan baku dan transaksi Barang Masuk otomatis diperbarui.`,
        data: updatedPo
      });
    }

    const updateData = { status };
    if (status === 'SENT' && !existingPo.sentAt) {
      updateData.sentAt = new Date();
    }

    const updatedPo = await prisma.purchaseOrder.update({
      where: { id: Number(id) },
      data: updateData,
      include: {
        supplier: true,
        umkm: true,
        user: { select: { id: true, name: true } },
        items: { include: { material: true } }
      }
    });

    return res.json({
      success: true,
      message: `Status PO ${existingPo.poNumber} berhasil diperbarui menjadi ${status}.`,
      data: updatedPo
    });
  } catch (error) {
    console.error('Error updatePurchaseOrderStatus:', error);
    return res.status(500).json({ success: false, message: 'Gagal memperbarui status Purchase Order.' });
  }
};

// Perbarui detail PO Draft/Sent tanpa mengubah status
export const updatePurchaseOrder = async (req, res) => {
  const { id } = req.params;
  const { supplierId, umkmId, notes, items, status } = req.body;

  if (!supplierId || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({
      success: false,
      message: 'Supplier dan minimal 1 bahan baku wajib dipilih.'
    });
  }

  try {
    const existingPo = await prisma.purchaseOrder.findUnique({
      where: { id: Number(id) }
    });

    if (!existingPo) {
      return res.status(404).json({ success: false, message: 'Purchase Order tidak ditemukan.' });
    }

    if (!['DRAFT', 'SENT'].includes(existingPo.status)) {
      return res.status(400).json({
        success: false,
        message: 'PO yang sudah diterima atau dibatalkan tidak dapat diedit.'
      });
    }

    const supplier = await prisma.supplier.findUnique({ where: { id: Number(supplierId) } });
    if (!supplier) {
      return res.status(404).json({ success: false, message: 'Supplier tidak ditemukan.' });
    }

    const formattedItems = mergePoItems(items);

    const totalEstimatedCost = formattedItems.reduce((sum, item) => sum + item.subtotal, 0);
    const resolvedUmkmId = umkmId ? Number(umkmId) : existingPo.umkmId;
    const nextStatus = status === 'SENT' ? 'SENT' : existingPo.status;

    const updatedPo = await prisma.$transaction(async (tx) => {
      await tx.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: Number(id) } });

      return tx.purchaseOrder.update({
        where: { id: Number(id) },
        data: {
          supplierId: Number(supplierId),
          umkmId: resolvedUmkmId,
          notes: notes || '',
          totalEstimatedCost,
          status: nextStatus,
          sentAt: nextStatus === 'SENT' && !existingPo.sentAt ? new Date() : existingPo.sentAt,
          items: {
            create: formattedItems
          }
        },
        include: {
          supplier: true,
          umkm: true,
          user: { select: { id: true, name: true } },
          items: { include: { material: true } }
        }
      });
    });

    return res.json({
      success: true,
      message: `Purchase Order ${existingPo.poNumber} berhasil diperbarui.`,
      data: updatedPo
    });
  } catch (error) {
    console.error('Error updatePurchaseOrder:', error);
    return res.status(500).json({ success: false, message: 'Gagal memperbarui Purchase Order.' });
  }
};

// Hapus PO
export const deletePurchaseOrder = async (req, res) => {
  const { id } = req.params;
  try {
    const existingPo = await prisma.purchaseOrder.findUnique({ where: { id: Number(id) } });
    if (!existingPo) {
      return res.status(404).json({ success: false, message: 'Purchase Order tidak ditemukan.' });
    }

    await prisma.purchaseOrder.delete({ where: { id: Number(id) } });

    return res.json({
      success: true,
      message: `Purchase Order ${existingPo.poNumber} berhasil dihapus.`
    });
  } catch (error) {
    console.error('Error deletePurchaseOrder:', error);
    return res.status(500).json({ success: false, message: 'Gagal menghapus Purchase Order.' });
  }
};
