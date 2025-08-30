import express from 'express';
import postsController from '../controllers/postsController.js';
import { authenticate, optionalAuth } from '../middleware/auth.js';

const router = express.Router();

// Public routes (no authentication required)
router.get('/', postsController.getAllPosts);
router.get('/trending', postsController.getTrendingPosts);
router.get('/categories', postsController.getCategories);
router.get('/tags', postsController.getPopularTags);
router.get('/author/:authorId', postsController.getPostsByAuthor);

// Routes that work with optional authentication
router.get('/:postId', optionalAuth, postsController.getPostById);

// Protected routes (authentication required)
router.use(authenticate);

router.post('/', postsController.createPost);
router.put('/:postId', postsController.updatePost);
router.delete('/:postId', postsController.deletePost);
router.post('/:postId/like', postsController.toggleLike);
router.post('/:postId/comments', postsController.addComment);
router.delete('/:postId/comments/:commentId', postsController.deleteComment);

export default router;