import express from 'express';
import {
  getPurchaseOrders,
  getRestockCandidates,
  createPurchaseOrder,
  updatePurchaseOrder,
  updatePurchaseOrderStatus,
  deletePurchaseOrder
} from '../controllers/purchaseOrderController.js';
import { authenticateToken } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(authenticateToken);

router.get('/', getPurchaseOrders);
router.get('/restock-candidates', getRestockCandidates);
router.post('/', createPurchaseOrder);
router.put('/:id', updatePurchaseOrder);
router.patch('/:id/status', updatePurchaseOrderStatus);
router.delete('/:id', deletePurchaseOrder);

export default router;
