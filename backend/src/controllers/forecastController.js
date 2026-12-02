import { PrismaClient } from '@prisma/client';
import { calculateSingleMovingAverage } from '../utils/movingAverage.js';

const prisma = new PrismaClient();

export const calculateForecast = async (req, res) => {
  const { materialId, periodN = 3 } = req.query;

  if (!materialId) {
    return res.status(400).json({ success: false, message: 'Parameter materialId wajib diisi.' });
  }

  try {
    const material = await prisma.material.findUnique({
      where: { id: Number(materialId) },
      include: { supplier: true, umkm: true }
    });

    if (!material) {
      return res.status(404).json({ success: false, message: 'Bahan baku tidak ditemukan.' });
    }

    const n = Number(periodN) || 3;

    // Helper untuk mendapatkan tanggal Senin (awal minggu) dari suatu tanggal
    const getWeekStart = (dateInput) => {
      const d = new Date(dateInput);
      d.setHours(0, 0, 0, 0);
      const day = d.getDay(); // 0 = Minggu, 1 = Senin, ...
      const diff = day === 0 ? -6 : 1 - day;
      d.setDate(d.getDate() + diff);
      return d;
    };

    const formatDateKey = (d) => {
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };

    const monthsName = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const formatWeekLabel = (weekStartKey) => {
      const [year, month, day] = weekStartKey.split('-').map(Number);
      const start = new Date(year, month - 1, day);
      const end = new Date(start);
      end.setDate(start.getDate() + 6);

      const startDay = start.getDate();
      const startMonth = monthsName[start.getMonth()];
      const endDay = end.getDate();
      const endMonth = monthsName[end.getMonth()];

      if (start.getMonth() === end.getMonth()) {
        return `${startDay}-${endDay} ${endMonth}`;
      }
      return `${startDay} ${startMonth}-${endDay} ${endMonth}`;
    };

    // Ambil histori pengeluaran barang (StockOut)
    const stockOuts = await prisma.stockOut.findMany({
      where: { materialId: Number(materialId) },
      orderBy: { date: 'asc' },
    });

    // Kelompokkan pemakaian berdasarkan minggu (Senin - Minggu)
    const weeklyUsage = {};
    stockOuts.forEach(item => {
      const weekStart = getWeekStart(item.date);
      const key = formatDateKey(weekStart);
      weeklyUsage[key] = (weeklyUsage[key] || 0) + item.quantity;
    });

    let keys = Object.keys(weeklyUsage).sort();

    // Jika histori transaksi belum cukup 3 minggu, buatkan sampel histori 6 minggu terakhir berbasis data saat ini agar user dapat langsung mensimulasikan peramalan SMA
    if (keys.length < 3) {
      const currentWeekStart = getWeekStart(new Date());
      for (let i = 5; i >= 0; i--) {
        const d = new Date(currentWeekStart);
        d.setDate(currentWeekStart.getDate() - i * 7);
        const k = formatDateKey(d);
        if (!weeklyUsage[k]) {
          // Buat sampel variasi logis diseputar minStock & pemakaian normal mingguan
          const base = Math.max(10, material.minStock * 1.5);
          const variation = Math.floor(Math.sin(i + material.id) * 8);
          weeklyUsage[k] = Math.max(5, Math.round(base + variation));
        }
      }
      keys = Object.keys(weeklyUsage).sort();
    }

    const historicalValues = keys.map(k => weeklyUsage[k]);

    // Hitung SMA
    const forecastResultObj = calculateSingleMovingAverage(
      historicalValues,
      n,
      material.currentStock,
      material.minStock
    );

    // Format data untuk Recharts Chart
    const chartData = keys.map((key, idx) => {
      const label = formatWeekLabel(key);

      let dynamicForecast = null;
      if (idx > 0) {
        const sliceStart = Math.max(0, idx - n);
        const subData = historicalValues.slice(sliceStart, idx);
        const sumSub = subData.reduce((acc, val) => acc + val, 0);
        dynamicForecast = Number((sumSub / subData.length).toFixed(2));
      }

      return {
        periode: label,
        pemakaianHistoris: historicalValues[idx],
        forecast: dynamicForecast
      };
    });

    // Tambahkan titik minggu depan yang diprediksi
    const lastWeekKey = keys[keys.length - 1];
    const [ly, lm, ld] = lastWeekKey.split('-').map(Number);
    const nextWeekDate = new Date(ly, lm - 1, ld);
    nextWeekDate.setDate(nextWeekDate.getDate() + 7);
    const nextLabel = `Prediksi (${formatWeekLabel(formatDateKey(nextWeekDate))})`;

    chartData.push({
      periode: nextLabel,
      pemakaianHistoris: null,
      forecast: forecastResultObj.forecastResult,
      isPrediction: true
    });

    // Rincian n minggu terakhir untuk penjelasan transparan
    const lastNKeys = keys.slice(keys.length - Math.min(n, keys.length));
    const lastNPeriods = lastNKeys.map((k, idx) => {
      const label = formatWeekLabel(k);
      const val = historicalValues[keys.length - lastNKeys.length + idx];
      return { label, value: val };
    });

    // Simpan/update record peramalan
    await prisma.forecast.create({
      data: {
        materialId: Number(materialId),
        periodN: n,
        forecastResult: forecastResultObj.forecastResult,
        suggestedOrder: forecastResultObj.suggestedOrder,
        calculationDetails: forecastResultObj.calculationDetails,
      }
    });

    return res.json({
      success: true,
      data: {
        material,
        periodN: n,
        forecastResult: forecastResultObj.forecastResult,
        suggestedOrder: forecastResultObj.suggestedOrder,
        calculationDetails: forecastResultObj.calculationDetails,
        historicalValues,
        lastNPeriods,
        chartData,
        recommendation: forecastResultObj.suggestedOrder > 0
          ? `Disarankan melakukan pembelian ${forecastResultObj.suggestedOrder} ${material.unit} dari supplier "${material.supplier?.name || 'Toko Langganan'}" agar stok tidak kehabisan.`
          : `Stok saat ini (${material.currentStock} ${material.unit}) masih aman untuk memenuhi kebutuhan periode berikutnya (${forecastResultObj.forecastResult} ${material.unit}).`
      }
    });
  } catch (error) {
    console.error('Forecast calculation error:', error);
    return res.status(500).json({ success: false, message: 'Gagal menghitung peramalan Single Moving Average.' });
  }
};
