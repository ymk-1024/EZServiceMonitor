import { Router } from "express";
import testHundler from "../handler/testHundler.mjs";

const router = Router();

router.get('/v1.0',testHundler.test);

export default router;