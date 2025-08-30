import express from 'express';
import contentLibraryController from '../controllers/contentLibraryController.js';
import { authenticate } from '../middleware/auth.js';

const router = express.Router();

// All routes require authentication
router.use(authenticate);

// Save/Unsave posts routes
router.post('/save', contentLibraryController.savePost);
router.delete('/save/:postId', contentLibraryController.unsavePost);
router.get('/saved', contentLibraryController.getSavedPosts);
router.patch('/saved/:postId/read', contentLibraryController.markAsRead);
router.patch('/saved/:postId', contentLibraryController.updateSavedPost);

// View history routes
router.get('/history', contentLibraryController.getViewHistory);
router.post('/history/:postId', contentLibraryController.recordView);

// Search and stats
router.get('/search', contentLibraryController.searchSavedContent);
router.get('/stats', contentLibraryController.getLibraryStats);

export default router;