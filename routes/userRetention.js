import express from 'express';
import { authenticate } from '../middleware/auth.js';
import { 
    recordActivity,
    getUserStreak,
    getStreakAnalytics,
    resetStreak,
    getStreakLeaderboard,
    getPlatformStats
} from '../controllers/userRetentionController.js';

const router = express.Router();

// All routes require authentication
router.use(authenticate);

// Streak tracking routes
router.post('/activity', recordActivity);
router.get('/streak', getUserStreak);
router.get('/streak/analytics', getStreakAnalytics);
router.post('/streak/reset', resetStreak);

// Leaderboard and platform stats
router.get('/leaderboard', getStreakLeaderboard);
router.get('/platform-stats', getPlatformStats);

export default router;
