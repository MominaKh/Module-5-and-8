import mongoose from 'mongoose';

const viewHistorySchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: [true, 'User is required']
    },
    post: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Post',
        required: [true, 'Post is required']
    },
    viewDuration: {
        type: Number,
        default: 0,
        min: [0, 'View duration cannot be negative']
    },
    scrollPercentage: {
        type: Number,
        default: 0,
        min: [0, 'Scroll percentage cannot be negative'],
        max: [100, 'Scroll percentage cannot exceed 100']
    },
    deviceType: {
        type: String,
        enum: ['desktop', 'mobile', 'tablet'],
        default: 'desktop'
    },
    referrer: {
        type: String,
        default: 'direct'
    },
    isCompleteRead: {
        type: Boolean,
        default: false
    }
}, {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
});

// Compound index to prevent duplicate entries for same user-post combination
viewHistorySchema.index({ user: 1, post: 1, createdAt: -1 });
viewHistorySchema.index({ user: 1, createdAt: -1 });
viewHistorySchema.index({ post: 1, createdAt: -1 });

// TTL index to automatically delete old view history (optional, keeps last 6 months)
viewHistorySchema.index({ createdAt: 1 }, { expireAfterSeconds: 15552000 });

export default mongoose.model('ViewHistory', viewHistorySchema);