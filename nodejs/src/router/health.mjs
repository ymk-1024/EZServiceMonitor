import { Router } from 'express';
import healthHandler from '../handler/healthHandler.mjs';

const router = Router();
router.get('/', healthHandler.getHealth);

export default router;
