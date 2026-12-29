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

    const formattedItems = items.map(item => {
      const qty = Math.max(1, Number(item.quantity) || 1);
      const unitPrice = Number(item.unitPrice) || 0;
      const matId = item.materialId ? Number(item.materialId) : null;
      return {
        materialId: matId,
        itemName: item.itemName || null,
        category: item.category || null,
        unit: item.unit || 'Kg',
        quantity: qty,
        unitPrice,
        subtotal: qty * unitPrice
      };
    });

    const totalEstimatedCost = formattedItems.reduce((sum, item) => sum + item.subtotal, 0);
    const poNumber = await generatePoNumber();
    const initialStatus = status === 'SENT' ? 'SENT' : 'DRAFT';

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

          // Jika item PO adalah bahan baru (belum ada di Master Bahan Baku), buat otomatis sekarang
          if (!targetMaterialId) {
            const newMatCode = `BHN-${Date.now().toString().slice(-4)}-${String(i + 1).padStart(2, '0')}`;
            const createdMat = await tx.material.create({
              data: {
                code: newMatCode,
                name: item.itemName || `Bahan PO ${i + 1}`,
                category: item.category || 'Lainnya',
                unit: item.unit || 'Kg',
                minStock: 10,
                price: item.unitPrice || 0,
                currentStock: item.quantity,
                supplierId: existingPo.supplierId,
                umkmId: existingPo.umkmId
              }
            });
            targetMaterialId = createdMat.id;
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

    const formattedItems = items.map(item => {
      const quantity = Math.max(1, Number(item.quantity) || 1);
      const unitPrice = Number(item.unitPrice) || 0;
      return {
        materialId: item.materialId ? Number(item.materialId) : null,
        itemName: item.itemName || null,
        category: item.category || null,
        unit: item.unit || 'Kg',
        quantity,
        unitPrice,
        subtotal: quantity * unitPrice
      };
    });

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
