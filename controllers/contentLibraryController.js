// controllers/contentLibraryController.js
import SavedPost from '../models/SavedPost.js';
import ViewHistory from '../models/ViewHistory.js';
import Post from '../models/Post.js';
import User from '../models/User.js';
import { validateMongoId, validatePagination, validateSortOptions, validateSearchQuery } from '../utils/validators.js';

class ContentLibraryController {
    
    // Save a post to user's library
    async savePost(req, res, next) {
        try {
            const { postId, folder = 'default', notes = '', tags = [], priority = 'medium' } = req.body;
            const userId = req.user._id;

            // Validate required fields
            if (!postId) {
                return res.status(400).json({
                    success: false,
                    message: 'Post ID is required'
                });
            }

            if (!validateMongoId(postId)) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid post ID format'
                });
            }

            // Check if post exists
            const post = await Post.findById(postId);
            if (!post) {
                return res.status(404).json({
                    success: false,
                    message: 'Post not found'
                });
            }

            // Check if already saved
            const existingSavedPost = await SavedPost.findOne({
                user: userId,
                post: postId
            });

            if (existingSavedPost) {
                // Update existing saved post
                existingSavedPost.folder = folder;
                existingSavedPost.notes = notes;
                existingSavedPost.tags = tags;
                existingSavedPost.priority = priority;
                await existingSavedPost.save();

                await existingSavedPost.populate([
                    {
                        path: 'post',
                        populate: {
                            path: 'author',
                            select: 'username avatar'
                        }
                    }
                ]);

                return res.status(200).json({
                    success: true,
                    message: 'Saved post updated successfully',
                    data: existingSavedPost
                });
            }

            // Create new saved post
            const savedPost = new SavedPost({
                user: userId,
                post: postId,
                folder,
                notes,
                tags,
                priority
            });

            await savedPost.save();
            await savedPost.populate([
                {
                    path: 'post',
                    populate: {
                        path: 'author',
                        select: 'username avatar'
                    }
                }
            ]);

            res.status(201).json({
                success: true,
                message: 'Post saved successfully',
                data: savedPost
            });

        } catch (error) {
            next(error);
        }
    }

    // Remove post from saved list
    async unsavePost(req, res, next) {
        try {
            const { postId } = req.params;
            const userId = req.user._id;

            if (!validateMongoId(postId)) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid post ID format'
                });
            }

            const savedPost = await SavedPost.findOneAndDelete({
                user: userId,
                post: postId
            });

            if (!savedPost) {
                return res.status(404).json({
                    success: false,
                    message: 'Saved post not found'
                });
            }

            res.status(200).json({
                success: true,
                message: 'Post removed from saved list successfully'
            });

        } catch (error) {
            next(error);
        }
    }

    // Get user's saved posts with filtering and pagination
    async getSavedPosts(req, res, next) {
        try {
            const userId = req.user._id;
            const { 
                page = 1, 
                limit = 10, 
                folder, 
                priority, 
                isRead, 
                search, 
                sort = 'createdAt:desc',
                tags 
            } = req.query;

            // Validate pagination
            const { page: validPage, limit: validLimit } = validatePagination(page, limit);

            // Build filter object
            const filter = { user: userId };

            if (folder && folder !== 'all') {
                filter.folder = folder;
            }

            if (priority) {
                filter.priority = priority;
            }

            if (isRead !== undefined) {
                filter.isRead = isRead === 'true';
            }

            if (tags) {
                const tagArray = Array.isArray(tags) ? tags : tags.split(',');
                filter.tags = { $in: tagArray };
            }

            // Build sort object
            const sortOptions = validateSortOptions(sort, ['createdAt', 'updatedAt', 'priority']);
            const sortObj = Object.keys(sortOptions).length > 0 ? sortOptions : { createdAt: -1 };

            // Build aggregation pipeline
            const pipeline = [
                { $match: filter },
                {
                    $lookup: {
                        from: 'posts',
                        localField: 'post',
                        foreignField: '_id',
                        as: 'post'
                    }
                },
                { $unwind: '$post' },
                {
                    $lookup: {
                        from: 'users',
                        localField: 'post.author',
                        foreignField: '_id',
                        as: 'post.author'
                    }
                },
                { $unwind: '$post.author' },
                {
                    $project: {
                        folder: 1,
                        notes: 1,
                        tags: 1,
                        isRead: 1,
                        readAt: 1,
                        priority: 1,
                        createdAt: 1,
                        updatedAt: 1,
                        'post._id': 1,
                        'post.title': 1,
                        'post.excerpt': 1,
                        'post.content': 1,
                        'post.featuredImage': 1,
                        'post.category': 1,
                        'post.tags': 1,
                        'post.readTime': 1,
                        'post.views': 1,
                        'post.likeCount': 1,
                        'post.commentCount': 1,
                        'post.publishedAt': 1,
                        'post.author.username': 1,
                        'post.author.avatar': 1
                    }
                }
            ];

            // Add search stage if search query provided
            if (search && validateSearchQuery(search)) {
                pipeline.push({
                    $match: {
                        $or: [
                            { 'post.title': { $regex: search, $options: 'i' } },
                            { 'post.content': { $regex: search, $options: 'i' } },
                            { 'post.tags': { $in: [new RegExp(search, 'i')] } },
                            { notes: { $regex: search, $options: 'i' } }
                        ]
                    }
                });
            }

            // Add sort and pagination
            pipeline.push(
                { $sort: sortObj },
                { $skip: (validPage - 1) * validLimit },
                { $limit: validLimit }
            );

            // Execute aggregation
            const [savedPosts, totalCount] = await Promise.all([
                SavedPost.aggregate(pipeline),
                SavedPost.countDocuments(filter)
            ]);

            // Get folder statistics
            const folderStats = await SavedPost.aggregate([
                { $match: { user: userId } },
                {
                    $group: {
                        _id: '$folder',
                        count: { $sum: 1 },
                        unreadCount: {
                            $sum: { $cond: [{ $eq: ['$isRead', false] }, 1, 0] }
                        }
                    }
                },
                { $sort: { count: -1 } }
            ]);

            const readStats = await SavedPost.aggregate([
                { $match: { user: userId } },
                {
                    $group: {
                        _id: '$isRead',
                        count: { $sum: 1 }
                    }
                }
            ]);

            const stats = {
                total: totalCount,
                unread: readStats.find(stat => stat._id === false)?.count || 0,
                read: readStats.find(stat => stat._id === true)?.count || 0,
                folders: folderStats
            };

            res.status(200).json({
                success: true,
                data: savedPosts,
                pagination: {
                    currentPage: validPage,
                    totalPages: Math.ceil(totalCount / validLimit),
                    totalItems: totalCount,
                    itemsPerPage: validLimit,
                    hasNextPage: validPage < Math.ceil(totalCount / validLimit),
                    hasPrevPage: validPage > 1
                },
                stats,
                filters: {
                    folder: folder || 'all',
                    priority,
                    isRead,
                    search,
                    tags: tags ? (Array.isArray(tags) ? tags : tags.split(',')) : []
                }
            });

        } catch (error) {
            next(error);
        }
    }

    // Mark saved post as read/unread
    async markAsRead(req, res, next) {
        try {
            const { postId } = req.params;
            const { isRead = true } = req.body;
            const userId = req.user._id;

            if (!validateMongoId(postId)) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid post ID format'
                });
            }

            const savedPost = await SavedPost.findOneAndUpdate(
                { user: userId, post: postId },
                { 
                    isRead: Boolean(isRead),
                    readAt: Boolean(isRead) ? new Date() : null
                },
                { new: true }
            ).populate([
                {
                    path: 'post',
                    populate: {
                        path: 'author',
                        select: 'username avatar'
                    }
                }
            ]);

            if (!savedPost) {
                return res.status(404).json({
                    success: false,
                    message: 'Saved post not found'
                });
            }

            res.status(200).json({
                success: true,
                message: `Post marked as ${isRead ? 'read' : 'unread'} successfully`,
                data: savedPost
            });

        } catch (error) {
            next(error);
        }
    }

    // Update saved post details (folder, notes, tags, priority)
    async updateSavedPost(req, res, next) {
        try {
            const { postId } = req.params;
            const { folder, notes, tags, priority } = req.body;
            const userId = req.user._id;

            if (!validateMongoId(postId)) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid post ID format'
                });
            }

            const updateFields = {};
            if (folder !== undefined) updateFields.folder = folder;
            if (notes !== undefined) updateFields.notes = notes;
            if (tags !== undefined) updateFields.tags = tags;
            if (priority !== undefined) updateFields.priority = priority;

            const savedPost = await SavedPost.findOneAndUpdate(
                { user: userId, post: postId },
                updateFields,
                { new: true }
            ).populate([
                {
                    path: 'post',
                    populate: {
                        path: 'author',
                        select: 'username avatar'
                    }
                }
            ]);

            if (!savedPost) {
                return res.status(404).json({
                    success: false,
                    message: 'Saved post not found'
                });
            }

            res.status(200).json({
                success: true,
                message: 'Saved post updated successfully',
                data: savedPost
            });

        } catch (error) {
            next(error);
        }
    }

    // Get user's view history
    async getViewHistory(req, res, next) {
        try {
            const userId = req.user._id;
            const { 
                page = 1, 
                limit = 20, 
                sort = 'createdAt:desc',
                dateFrom,
                dateTo,
                search
            } = req.query;

            // Validate pagination
            const { page: validPage, limit: validLimit } = validatePagination(page, limit);

            // Build filter
            const filter = { user: userId };

            // Date range filter
            if (dateFrom || dateTo) {
                filter.createdAt = {};
                if (dateFrom) filter.createdAt.$gte = new Date(dateFrom);
                if (dateTo) filter.createdAt.$lte = new Date(dateTo);
            }

            // Build sort
            const sortOptions = validateSortOptions(sort, ['createdAt', 'viewDuration']);
            const sortObj = Object.keys(sortOptions).length > 0 ? sortOptions : { createdAt: -1 };

            // Build aggregation pipeline
            const pipeline = [
                { $match: filter },
                {
                    $lookup: {
                        from: 'posts',
                        localField: 'post',
                        foreignField: '_id',
                        as: 'post'
                    }
                },
                { $unwind: '$post' },
                {
                    $lookup: {
                        from: 'users',
                        localField: 'post.author',
                        foreignField: '_id',
                        as: 'post.author'
                    }
                },
                { $unwind: '$post.author' },
                {
                    $project: {
                        viewDuration: 1,
                        scrollPercentage: 1,
                        deviceType: 1,
                        referrer: 1,
                        isCompleteRead: 1,
                        createdAt: 1,
                        'post._id': 1,
                        'post.title': 1,
                        'post.excerpt': 1,
                        'post.featuredImage': 1,
                        'post.category': 1,
                        'post.tags': 1,
                        'post.readTime': 1,
                        'post.publishedAt': 1,
                        'post.author.username': 1,
                        'post.author.avatar': 1
                    }
                }
            ];

            // Add search if provided
            if (search && validateSearchQuery(search)) {
                pipeline.push({
                    $match: {
                        $or: [
                            { 'post.title': { $regex: search, $options: 'i' } },
                            { 'post.tags': { $in: [new RegExp(search, 'i')] } }
                        ]
                    }
                });
            }

            // Add sort and pagination
            pipeline.push(
                { $sort: sortObj },
                { $skip: (validPage - 1) * validLimit },
                { $limit: validLimit }
            );

            // Execute queries
            const [viewHistory, totalCount] = await Promise.all([
                ViewHistory.aggregate(pipeline),
                ViewHistory.countDocuments(filter)
            ]);

            // Get reading statistics
            const readingStats = await ViewHistory.aggregate([
                { $match: { user: userId } },
                {
                    $group: {
                        _id: null,
                        totalViews: { $sum: 1 },
                        totalReadingTime: { $sum: '$viewDuration' },
                        averageScrollPercentage: { $avg: '$scrollPercentage' },
                        completeReads: {
                            $sum: { $cond: [{ $eq: ['$isCompleteRead', true] }, 1, 0] }
                        }
                    }
                }
            ]);

            const stats = readingStats[0] || {
                totalViews: 0,
                totalReadingTime: 0,
                averageScrollPercentage: 0,
                completeReads: 0
            };

            res.status(200).json({
                success: true,
                data: viewHistory,
                pagination: {
                    currentPage: validPage,
                    totalPages: Math.ceil(totalCount / validLimit),
                    totalItems: totalCount,
                    itemsPerPage: validLimit,
                    hasNextPage: validPage < Math.ceil(totalCount / validLimit),
                    hasPrevPage: validPage > 1
                },
                stats
            });

        } catch (error) {
            next(error);
        }
    }

    // Record view history
    async recordView(req, res, next) {
        try {
            const { postId } = req.params;
            const { 
                viewDuration = 0, 
                scrollPercentage = 0, 
                deviceType = 'desktop',
                referrer = 'direct'
            } = req.body;
            const userId = req.user._id;

            if (!validateMongoId(postId)) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid post ID format'
                });
            }

            // Check if post exists
            const post = await Post.findById(postId);
            if (!post) {
                return res.status(404).json({
                    success: false,
                    message: 'Post not found'
                });
            }

            // Check if view already recorded today
            const today = new Date();
            today.setHours(0, 0, 0, 0);
            const tomorrow = new Date(today);
            tomorrow.setDate(tomorrow.getDate() + 1);

            const existingView = await ViewHistory.findOne({
                user: userId,
                post: postId,
                createdAt: {
                    $gte: today,
                    $lt: tomorrow
                }
            });

            if (existingView) {
                // Update existing view with better metrics
                existingView.viewDuration = Math.max(existingView.viewDuration, viewDuration);
                existingView.scrollPercentage = Math.max(existingView.scrollPercentage, scrollPercentage);
                existingView.isCompleteRead = scrollPercentage > 80 && viewDuration > (post.readTime * 60 * 0.7);
                await existingView.save();

                return res.status(200).json({
                    success: true,
                    message: 'View history updated',
                    data: existingView
                });
            }

            // Create new view history entry
            const viewHistory = new ViewHistory({
                user: userId,
                post: postId,
                viewDuration,
                scrollPercentage,
                deviceType,
                referrer,
                isCompleteRead: scrollPercentage > 80 && viewDuration > (post.readTime * 60 * 0.7)
            });

            await viewHistory.save();

            // Increment post view count
            await Post.findByIdAndUpdate(postId, { $inc: { views: 1 } });

            res.status(201).json({
                success: true,
                message: 'View recorded successfully',
                data: viewHistory
            });

        } catch (error) {
            next(error);
        }
    }

    // Search within saved content
    async searchSavedContent(req, res, next) {
        try {
            const userId = req.user._id;
            const { query, page = 1, limit = 10 } = req.query;

            if (!validateSearchQuery(query)) {
                return res.status(400).json({
                    success: false,
                    message: 'Valid search query is required'
                });
            }

            const { page: validPage, limit: validLimit } = validatePagination(page, limit);

            const searchResults = await SavedPost.aggregate([
                { $match: { user: userId } },
                {
                    $lookup: {
                        from: 'posts',
                        localField: 'post',
                        foreignField: '_id',
                        as: 'post'
                    }
                },
                { $unwind: '$post' },
                {
                    $match: {
                        $or: [
                            { 'post.title': { $regex: query, $options: 'i' } },
                            { 'post.content': { $regex: query, $options: 'i' } },
                            { 'post.tags': { $in: [new RegExp(query, 'i')] } },
                            { notes: { $regex: query, $options: 'i' } },
                            { tags: { $in: [new RegExp(query, 'i')] } }
                        ]
                    }
                },
                {
                    $lookup: {
                        from: 'users',
                        localField: 'post.author',
                        foreignField: '_id',
                        as: 'post.author'
                    }
                },
                { $unwind: '$post.author' },
                {
                    $project: {
                        folder: 1,
                        notes: 1,
                        tags: 1,
                        isRead: 1,
                        priority: 1,
                        createdAt: 1,
                        'post._id': 1,
                        'post.title': 1,
                        'post.excerpt': 1,
                        'post.featuredImage': 1,
                        'post.category': 1,
                        'post.tags': 1,
                        'post.readTime': 1,
                        'post.publishedAt': 1,
                        'post.author.username': 1,
                        'post.author.avatar': 1
                    }
                },
                { $sort: { createdAt: -1 } },
                { $skip: (validPage - 1) * validLimit },
                { $limit: validLimit }
            ]);

            const totalResults = await SavedPost.aggregate([
                { $match: { user: userId } },
                {
                    $lookup: {
                        from: 'posts',
                        localField: 'post',
                        foreignField: '_id',
                        as: 'post'
                    }
                },
                { $unwind: '$post' },
                {
                    $match: {
                        $or: [
                            { 'post.title': { $regex: query, $options: 'i' } },
                            { 'post.content': { $regex: query, $options: 'i' } },
                            { 'post.tags': { $in: [new RegExp(query, 'i')] } },
                            { notes: { $regex: query, $options: 'i' } },
                            { tags: { $in: [new RegExp(query, 'i')] } }
                        ]
                    }
                },
                { $count: 'total' }
            ]);

            const totalCount = totalResults[0]?.total || 0;

            res.status(200).json({
                success: true,
                data: searchResults,
                query,
                pagination: {
                    currentPage: validPage,
                    totalPages: Math.ceil(totalCount / validLimit),
                    totalItems: totalCount,
                    itemsPerPage: validLimit,
                    hasNextPage: validPage < Math.ceil(totalCount / validLimit),
                    hasPrevPage: validPage > 1
                }
            });

        } catch (error) {
            next(error);
        }
    }

    // Get library statistics
    async getLibraryStats(req, res, next) {
        try {
            const userId = req.user._id;

            const stats = await SavedPost.aggregate([
                { $match: { user: userId } },
                {
                    $facet: {
                        folderStats: [
                            {
                                $group: {
                                    _id: '$folder',
                                    count: { $sum: 1 },
                                    unreadCount: {
                                        $sum: { $cond: [{ $eq: ['$isRead', false] }, 1, 0] }
                                    }
                                }
                            },
                            { $sort: { count: -1 } }
                        ],
                        priorityStats: [
                            {
                                $group: {
                                    _id: '$priority',
                                    count: { $sum: 1 }
                                }
                            }
                        ],
                        readStats: [
                            {
                                $group: {
                                    _id: '$isRead',
                                    count: { $sum: 1 }
                                }
                            }
                        ],
                        totalStats: [
                            {
                                $group: {
                                    _id: null,
                                    total: { $sum: 1 },
                                    oldestSave: { $min: '$createdAt' },
                                    newestSave: { $max: '$createdAt' }
                                }
                            }
                        ]
                    }
                }
            ]);

            const result = stats[0];
            
            res.status(200).json({
                success: true,
                data: {
                    total: result.totalStats[0]?.total || 0,
                    unread: result.readStats.find(stat => stat._id === false)?.count || 0,
                    read: result.readStats.find(stat => stat._id === true)?.count || 0,
                    folders: result.folderStats,
                    priorities: result.priorityStats,
                    oldestSave: result.totalStats[0]?.oldestSave || null,
                    newestSave: result.totalStats[0]?.newestSave || null
                }
            });

        } catch (error) {
            next(error);
        }
    }
}

export default new ContentLibraryController();