// controllers/userRetentionController.js
import UserStreak from '../models/UserStreak.js';
import User from '../models/User.js';
import { 
    getStartOfDay, 
    getEndOfDay, 
    getDaysDifference, 
    isToday,
    getWeekStart,
    getMonthStart 
} from '../utils/dateHelpers.js';

// ---------------- Helper functions ----------------
async function updateWeeklyStats(userStreak, date) {
    const weekStart = getWeekStart(date);
    const weekStartStr = weekStart.toISOString();
    const existingWeekIndex = userStreak.weeklyStats.findIndex(
        stat => stat.weekStart.toISOString() === weekStartStr
    );

    const weekActivities = userStreak.activities.filter(activity => {
        const activityDate = new Date(activity.date);
        const weekEnd = new Date(weekStart);
        weekEnd.setDate(weekEnd.getDate() + 7);
        return activityDate >= weekStart && activityDate < weekEnd;
    });

    const activeDays = weekActivities.length;
    const totalActions = weekActivities.reduce((sum, activity) => sum + activity.totalActions, 0);

    if (existingWeekIndex >= 0) {
        userStreak.weeklyStats[existingWeekIndex].activeDays = activeDays;
        userStreak.weeklyStats[existingWeekIndex].totalActions = totalActions;
    } else {
        userStreak.weeklyStats.push({ weekStart, activeDays, totalActions });
    }

    userStreak.weeklyStats = userStreak.weeklyStats
        .sort((a, b) => new Date(b.weekStart) - new Date(a.weekStart))
        .slice(0, 12);
}

async function updateMonthlyStats(userStreak, date) {
    const month = date.getMonth() + 1;
    const year = date.getFullYear();
    const existingMonthIndex = userStreak.monthlyStats.findIndex(
        stat => stat.month === month && stat.year === year
    );

    const monthActivities = userStreak.activities.filter(activity => {
        const activityDate = new Date(activity.date);
        return activityDate.getMonth() + 1 === month && activityDate.getFullYear() === year;
    });

    const activeDays = monthActivities.length;
    const totalActions = monthActivities.reduce((sum, activity) => sum + activity.totalActions, 0);

    if (existingMonthIndex >= 0) {
        userStreak.monthlyStats[existingMonthIndex].activeDays = activeDays;
        userStreak.monthlyStats[existingMonthIndex].totalActions = totalActions;
    } else {
        userStreak.monthlyStats.push({ month, year, activeDays, totalActions });
    }

    userStreak.monthlyStats = userStreak.monthlyStats
        .sort((a, b) => (b.year !== a.year ? b.year - a.year : b.month - a.month))
        .slice(0, 12);
}

async function checkAchievements(userStreak) {
    const newAchievements = [];
    const existingAchievements = userStreak.achievements.map(a => a.type);

    if (userStreak.currentStreak >= 1 && !existingAchievements.includes('first_streak')) {
        newAchievements.push({ type: 'first_streak', unlockedAt: new Date(), streakAtUnlock: userStreak.currentStreak });
    }
    if (userStreak.currentStreak >= 7 && !existingAchievements.includes('week_warrior')) {
        newAchievements.push({ type: 'week_warrior', unlockedAt: new Date(), streakAtUnlock: userStreak.currentStreak });
    }
    if (userStreak.currentStreak >= 30 && !existingAchievements.includes('month_champion')) {
        newAchievements.push({ type: 'month_champion', unlockedAt: new Date(), streakAtUnlock: userStreak.currentStreak });
    }
    if (userStreak.currentStreak >= 100 && !existingAchievements.includes('hundred_club')) {
        newAchievements.push({ type: 'hundred_club', unlockedAt: new Date(), streakAtUnlock: userStreak.currentStreak });
    }
    if (userStreak.currentStreak >= 365 && !existingAchievements.includes('year_veteran')) {
        newAchievements.push({ type: 'year_veteran', unlockedAt: new Date(), streakAtUnlock: userStreak.currentStreak });
    }

    userStreak.achievements.push(...newAchievements);
    return newAchievements;
}

// ---------------- Controller functions ----------------
export async function recordActivity(req, res, next) {
    try {
        const userId = req.user._id;
        const { actionType, actionCount = 1 } = req.body;
        const validActions = ['read', 'like', 'comment', 'post', 'save'];
        if (!validActions.includes(actionType)) {
            return res.status(400).json({ success: false, message: `Invalid action type: ${actionType}` });
        }

        const today = getStartOfDay(new Date());
        const now = new Date();

        let userStreak = await UserStreak.findOne({ user: userId });

        if (!userStreak) {
            userStreak = new UserStreak({
                user: userId,
                currentStreak: 1,
                longestStreak: 1,
                lastActivityDate: today,
                streakStartDate: today,
                totalActiveDays: 1,
                activities: [{ date: today, actions: [{ type: actionType, count: actionCount, timestamp: now }], totalActions: actionCount }]
            });
        } else {
            const daysSinceLastActivity = getDaysDifference(today, userStreak.lastActivityDate);
            const todayIndex = userStreak.activities.findIndex(a => isToday(a.date));

            if (todayIndex >= 0) {
                const todayActivity = userStreak.activities[todayIndex];
                const actionIndex = todayActivity.actions.findIndex(a => a.type === actionType);
                if (actionIndex >= 0) {
                    todayActivity.actions[actionIndex].count += actionCount;
                    todayActivity.actions[actionIndex].timestamp = now;
                } else {
                    todayActivity.actions.push({ type: actionType, count: actionCount, timestamp: now });
                }
                todayActivity.totalActions = todayActivity.actions.reduce((sum, a) => sum + a.count, 0);
            } else {
                userStreak.activities.push({ date: today, actions: [{ type: actionType, count: actionCount, timestamp: now }], totalActions: actionCount });
                if (daysSinceLastActivity === 1) {
                    userStreak.currentStreak += 1;
                    userStreak.totalActiveDays += 1;
                    if (userStreak.currentStreak > userStreak.longestStreak) userStreak.longestStreak = userStreak.currentStreak;
                } else if (daysSinceLastActivity > 1) {
                    userStreak.currentStreak = 1;
                    userStreak.streakStartDate = today;
                    userStreak.totalActiveDays += 1;
                }
                userStreak.lastActivityDate = today;
            }
        }

        await updateWeeklyStats(userStreak, today);
        await updateMonthlyStats(userStreak, today);
        await checkAchievements(userStreak);

        userStreak.activities = userStreak.activities.sort((a, b) => b.date - a.date).slice(0, 30);
        await userStreak.save();
        await User.findByIdAndUpdate(userId, { lastActive: now });

        res.status(200).json({
            success: true,
            message: 'Activity recorded successfully',
            data: {
                currentStreak: userStreak.currentStreak,
                longestStreak: userStreak.longestStreak,
                totalActiveDays: userStreak.totalActiveDays,
                streakStatus: userStreak.streakStatus || 'active_today',
                todayActions: userStreak.activities.find(a => isToday(a.date))?.totalActions || 0,
                achievements: userStreak.achievements
            }
        });
    } catch (err) { next(err); }
}

export async function getUserStreak(req, res, next) {
    try {
        const userId = req.user._id;
        let userStreak = await UserStreak.findOne({ user: userId }).populate('user', 'username avatar');
        if (!userStreak) {
            userStreak = {
                user: req.user,
                currentStreak: 0,
                longestStreak: 0,
                totalActiveDays: 0,
                activities: [],
                weeklyStats: [],
                monthlyStats: [],
                achievements: [],
                streakStatus: 'inactive'
            };
        }
        res.status(200).json({ success: true, data: userStreak });
    } catch (err) { next(err); }
}

export async function getStreakAnalytics(req, res, next) {
    try {
        const userId = req.user._id;
        const userStreak = await UserStreak.findOne({ user: userId });
        if (!userStreak) return res.status(200).json({ success: true, data: {} });
        res.status(200).json({ success: true, data: userStreak });
    } catch (err) { next(err); }
}

export async function resetStreak(req, res, next) {
    try {
        const userId = req.user._id;
        const { confirmReset } = req.body;
        if (!confirmReset) return res.status(400).json({ success: false, message: 'Confirmation required' });

        const userStreak = await UserStreak.findOne({ user: userId });
        if (!userStreak) return res.status(404).json({ success: false, message: 'No streak record found' });

        userStreak.currentStreak = 0;
        userStreak.lastActivityDate = null;
        userStreak.streakStartDate = null;

        await userStreak.save();
        res.status(200).json({ success: true, message: 'Streak reset successfully', data: userStreak });
    } catch (err) { next(err); }
}

export async function getStreakLeaderboard(req, res, next) {
    try {
        const { type = 'current', limit = 10 } = req.query;
        let sortField = 'currentStreak';
        if (type === 'longest') sortField = 'longestStreak';
        const leaderboard = await UserStreak.find()
            .sort({ [sortField]: -1 })
            .limit(parseInt(limit))
            .populate('user', 'username avatar');
        res.status(200).json({ success: true, data: leaderboard });
    } catch (err) { next(err); }
}

export async function getPlatformStats(req, res, next) {
    try {
        const totalUsers = await User.countDocuments();
        const totalActiveUsers = await UserStreak.countDocuments({ currentStreak: { $gt: 0 } });
        const avgStreak = await UserStreak.aggregate([
            { $group: { _id: null, avgStreak: { $avg: "$currentStreak" } } }
        ]);
        res.status(200).json({
            success: true,
            data: {
                totalUsers,
                totalActiveUsers,
                averageCurrentStreak: avgStreak[0]?.avgStreak || 0
            }
        });
    } catch (err) { next(err); }
}
