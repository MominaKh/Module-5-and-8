import mongoose from 'mongoose';

const userStreakSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: [true, 'User is required'],
        unique: true
    },
    currentStreak: {
        type: Number,
        default: 0,
        min: [0, 'Current streak cannot be negative']
    },
    longestStreak: {
        type: Number,
        default: 0,
        min: [0, 'Longest streak cannot be negative']
    },
    lastActivityDate: {
        type: Date,
        default: null
    },
    streakStartDate: {
        type: Date,
        default: null
    },
    totalActiveDays: {
        type: Number,
        default: 0,
        min: [0, 'Total active days cannot be negative']
    },
    activities: [{
        date: { type: Date, required: true },
        actions: [{
            type: { type: String, enum: ['read', 'like', 'comment', 'post', 'save'], required: true },
            count: { type: Number, default: 1, min: [1, 'Action count must be at least 1'] },
            timestamp: { type: Date, default: Date.now }
        }],
        totalActions: { type: Number, default: 0 }
    }],
    weeklyStats: [{
        weekStart: { type: Date, required: true },
        activeDays: { type: Number, default: 0, min: 0, max: 7 },
        totalActions: { type: Number, default: 0 }
    }],
    monthlyStats: [{
        month: { type: Number, required: true, min: 1, max: 12 },
        year: { type: Number, required: true },
        activeDays: { type: Number, default: 0 },
        totalActions: { type: Number, default: 0 }
    }],
    achievements: [{
        type: { type: String, enum: ['first_streak', 'week_warrior', 'month_champion', 'hundred_club', 'year_veteran'], required: true },
        unlockedAt: { type: Date, default: Date.now },
        streakAtUnlock: { type: Number, required: true }
    }]
}, {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
});

// Indexes for performance (keep non-duplicate ones)
userStreakSchema.index({ currentStreak: -1 });
userStreakSchema.index({ longestStreak: -1 });
userStreakSchema.index({ lastActivityDate: -1 });

// Virtual for streak status
userStreakSchema.virtual('streakStatus').get(function() {
    if (!this.lastActivityDate) return 'inactive';

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const lastActivity = new Date(this.lastActivityDate);
    lastActivity.setHours(0, 0, 0, 0);

    const diffDays = (today.getTime() - lastActivity.getTime()) / (1000 * 60 * 60 * 24);

    if (diffDays === 0) return 'active_today';
    if (diffDays === 1) return 'can_continue';
    return 'broken';
});

export default mongoose.model('UserStreak', userStreakSchema);
