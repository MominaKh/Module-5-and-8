// controllers/postsController.js
import Post from '../models/Post.js';
import User from '../models/User.js';
import { validateMongoId, validatePagination, validateSortOptions } from '../utils/validators.js';

class PostsController {
    
    // Create a new post
    async createPost(req, res, next) {
        try {
            const { title, content, excerpt, tags, category, featuredImage } = req.body;
            const userId = req.user._id;

            // Validate required fields
            if (!title || !content || !category) {
                return res.status(400).json({
                    success: false,
                    message: 'Title, content, and category are required'
                });
            }

            const post = new Post({
                title,
                content,
                excerpt: excerpt || content.substring(0, 200) + '...',
                author: userId,
                tags: tags || [],
                category,
                featuredImage,
                publishedAt: new Date()
            });

            await post.save();
            await post.populate('author', 'username avatar');

            res.status(201).json({
                success: true,
                message: 'Post created successfully',
                data: post
            });

        } catch (error) {
            next(error);
        }
    }

    // Get all posts with filtering and pagination
    async getAllPosts(req, res, next) {
        try {
            const { 
                page = 1, 
                limit = 10, 
                category, 
                tags, 
                author, 
                search,
                sort = 'publishedAt:desc',
                status = 'published'
            } = req.query;

            // Validate pagination
            const { page: validPage, limit: validLimit } = validatePagination(page, limit);

            // Build filter
            const filter = { status };

            if (category) {
                filter.category = category;
            }

            if (tags) {
                const tagArray = Array.isArray(tags) ? tags : tags.split(',');
                filter.tags = { $in: tagArray };
            }

            if (author && validateMongoId(author)) {
                filter.author = author;
            }

            // Build sort
            const sortOptions = validateSortOptions(sort, ['publishedAt', 'createdAt', 'views', 'title']);
            const sortObj = Object.keys(sortOptions).length > 0 ? sortOptions : { publishedAt: -1 };

            // Build aggregation pipeline
            let pipeline = [
                { $match: filter },
                {
                    $lookup: {
                        from: 'users',
                        localField: 'author',
                        foreignField: '_id',
                        as: 'author'
                    }
                },
                { $unwind: '$author' },
                {
                    $project: {
                        title: 1,
                        excerpt: 1,
                        content: 1,
                        category: 1,
                        tags: 1,
                        featuredImage: 1,
                        readTime: 1,
                        views: 1,
                        likeCount: { $size: { $ifNull: ['$likes', []] } },
                        commentCount: { $size: { $ifNull: ['$comments', []] } },
                        publishedAt: 1,
                        createdAt: 1,
                        updatedAt: 1,
                        'author._id': 1,
                        'author.username': 1,
                        'author.avatar': 1
                    }
                }
            ];

            // Add search stage if needed
            if (search && search.trim()) {
                pipeline.push({
                    $match: {
                        $or: [
                            { title: { $regex: search, $options: 'i' } },
                            { content: { $regex: search, $options: 'i' } },
                            { tags: { $in: [new RegExp(search, 'i')] } }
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
            const [posts, totalCount] = await Promise.all([
                Post.aggregate(pipeline),
                Post.countDocuments(filter)
            ]);

            res.status(200).json({
                success: true,
                data: posts,
                pagination: {
                    currentPage: validPage,
                    totalPages: Math.ceil(totalCount / validLimit),
                    totalItems: totalCount,
                    itemsPerPage: validLimit,
                    hasNextPage: validPage < Math.ceil(totalCount / validLimit),
                    hasPrevPage: validPage > 1
                },
                filters: {
                    category,
                    tags: tags ? (Array.isArray(tags) ? tags : tags.split(',')) : [],
                    author,
                    search,
                    status
                }
            });

        } catch (error) {
            next(error);
        }
    }

    // Get single post by ID
    async getPostById(req, res, next) {
        try {
            const { postId } = req.params;

            if (!validateMongoId(postId)) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid post ID format'
                });
            }

            const post = await Post.findById(postId)
                .populate('author', 'username avatar bio')
                .populate('comments.user', 'username avatar')
                .populate('likes.user', 'username avatar');

            if (!post) {
                return res.status(404).json({
                    success: false,
                    message: 'Post not found'
                });
            }

            res.status(200).json({
                success: true,
                data: post
            });

        } catch (error) {
            next(error);
        }
    }

    // Update post
    async updatePost(req, res, next) {
        try {
            const { postId } = req.params;
            const updates = req.body;
            const userId = req.user._id;

            if (!validateMongoId(postId)) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid post ID format'
                });
            }

            // Find post and check ownership
            const post = await Post.findById(postId);
            if (!post) {
                return res.status(404).json({
                    success: false,
                    message: 'Post not found'
                });
            }

            if (post.author.toString() !== userId.toString()) {
                return res.status(403).json({
                    success: false,
                    message: 'You can only update your own posts'
                });
            }

            // Update allowed fields
            const allowedUpdates = ['title', 'content', 'excerpt', 'tags', 'category', 'featuredImage', 'status'];
            const updateFields = {};

            allowedUpdates.forEach(field => {
                if (updates[field] !== undefined) {
                    updateFields[field] = updates[field];
                }
            });

            const updatedPost = await Post.findByIdAndUpdate(
                postId,
                updateFields,
                { new: true, runValidators: true }
            ).populate('author', 'username avatar');

            res.status(200).json({
                success: true,
                message: 'Post updated successfully',
                data: updatedPost
            });

        } catch (error) {
            next(error);
        }
    }

    // Delete post
    async deletePost(req, res, next) {
        try {
            const { postId } = req.params;
            const userId = req.user._id;

            if (!validateMongoId(postId)) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid post ID format'
                });
            }

            // Find post and check ownership
            const post = await Post.findById(postId);
            if (!post) {
                return res.status(404).json({
                    success: false,
                    message: 'Post not found'
                });
            }

            if (post.author.toString() !== userId.toString()) {
                return res.status(403).json({
                    success: false,
                    message: 'You can only delete your own posts'
                });
            }

            await Post.findByIdAndDelete(postId);

            res.status(200).json({
                success: true,
                message: 'Post deleted successfully'
            });

        } catch (error) {
            next(error);
        }
    }

    // Like/Unlike post
    async toggleLike(req, res, next) {
        try {
            const { postId } = req.params;
            const userId = req.user._id;

            if (!validateMongoId(postId)) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid post ID format'
                });
            }

            const post = await Post.findById(postId);
            if (!post) {
                return res.status(404).json({
                    success: false,
                    message: 'Post not found'
                });
            }

            // Check if user already liked the post
            const likeIndex = post.likes.findIndex(
                like => like.user.toString() === userId.toString()
            );

            let action;
            if (likeIndex >= 0) {
                // Unlike: remove like
                post.likes.splice(likeIndex, 1);
                action = 'unliked';
            } else {
                // Like: add like
                post.likes.push({
                    user: userId,
                    createdAt: new Date()
                });
                action = 'liked';
            }

            await post.save();

            res.status(200).json({
                success: true,
                message: `Post ${action} successfully`,
                data: {
                    likeCount: post.likes.length,
                    isLiked: action === 'liked',
                    action
                }
            });

        } catch (error) {
            next(error);
        }
    }

    // Add comment to post
    async addComment(req, res, next) {
        try {
            const { postId } = req.params;
            const { content } = req.body;
            const userId = req.user._id;

            if (!validateMongoId(postId)) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid post ID format'
                });
            }

            if (!content || content.trim().length === 0) {
                return res.status(400).json({
                    success: false,
                    message: 'Comment content is required'
                });
            }

            const post = await Post.findById(postId);
            if (!post) {
                return res.status(404).json({
                    success: false,
                    message: 'Post not found'
                });
            }

            const newComment = {
                user: userId,
                content: content.trim(),
                createdAt: new Date()
            };

            post.comments.push(newComment);
            await post.save();

            // Populate the new comment
            await post.populate('comments.user', 'username avatar');
            const addedComment = post.comments[post.comments.length - 1];

            res.status(201).json({
                success: true,
                message: 'Comment added successfully',
                data: {
                    comment: addedComment,
                    commentCount: post.comments.length
                }
            });

        } catch (error) {
            next(error);
        }
    }

    // Delete comment
    async deleteComment(req, res, next) {
        try {
            const { postId, commentId } = req.params;
            const userId = req.user._id;

            if (!validateMongoId(postId) || !validateMongoId(commentId)) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid post or comment ID format'
                });
            }

            const post = await Post.findById(postId);
            if (!post) {
                return res.status(404).json({
                    success: false,
                    message: 'Post not found'
                });
            }

            const commentIndex = post.comments.findIndex(
                comment => comment._id.toString() === commentId && 
                          comment.user.toString() === userId.toString()
            );

            if (commentIndex === -1) {
                return res.status(404).json({
                    success: false,
                    message: 'Comment not found or you are not authorized to delete it'
                });
            }

            post.comments.splice(commentIndex, 1);
            await post.save();

            res.status(200).json({
                success: true,
                message: 'Comment deleted successfully',
                data: {
                    commentCount: post.comments.length
                }
            });

        } catch (error) {
            next(error);
        }
    }

    // Get posts by specific author
    async getPostsByAuthor(req, res, next) {
        try {
            const { authorId } = req.params;
            const { page = 1, limit = 10, sort = 'publishedAt:desc' } = req.query;

            if (!validateMongoId(authorId)) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid author ID format'
                });
            }

            // Check if author exists
            const author = await User.findById(authorId);
            if (!author) {
                return res.status(404).json({
                    success: false,
                    message: 'Author not found'
                });
            }

            const { page: validPage, limit: validLimit } = validatePagination(page, limit);
            const sortOptions = validateSortOptions(sort, ['publishedAt', 'createdAt', 'views', 'title']);
            const sortObj = Object.keys(sortOptions).length > 0 ? sortOptions : { publishedAt: -1 };

            const filter = { 
                author: authorId, 
                status: 'published' 
            };

            const [posts, totalCount] = await Promise.all([
                Post.find(filter)
                    .populate('author', 'username avatar')
                    .select('-comments -likes') // Exclude comments and likes for performance
                    .sort(sortObj)
                    .skip((validPage - 1) * validLimit)
                    .limit(validLimit),
                Post.countDocuments(filter)
            ]);

            res.status(200).json({
                success: true,
                data: posts,
                author: {
                    id: author._id,
                    username: author.username,
                    avatar: author.avatar,
                    bio: author.bio
                },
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

    // Get trending posts (based on views and recent activity)
    async getTrendingPosts(req, res, next) {
        try {
            const { limit = 10, timeframe = '7d' } = req.query;
            const validLimit = Math.min(Math.max(1, parseInt(limit)), 50);

            // Calculate date range for trending
            const endDate = new Date();
            const startDate = new Date();
            
            switch (timeframe) {
                case '1d':
                    startDate.setDate(startDate.getDate() - 1);
                    break;
                case '7d':
                    startDate.setDate(startDate.getDate() - 7);
                    break;
                case '30d':
                    startDate.setDate(startDate.getDate() - 30);
                    break;
                default:
                    startDate.setDate(startDate.getDate() - 7);
            }

            const trendingPosts = await Post.aggregate([
                {
                    $match: {
                        status: 'published',
                        publishedAt: { $gte: startDate, $lte: endDate }
                    }
                },
                {
                    $addFields: {
                        likeCount: { $size: { $ifNull: ['$likes', []] } },
                        commentCount: { $size: { $ifNull: ['$comments', []] } },
                        trendingScore: {
                            $add: [
                                { $multiply: ['$views', 1] },
                                { $multiply: [{ $size: { $ifNull: ['$likes', []] } }, 5] },
                                { $multiply: [{ $size: { $ifNull: ['$comments', []] } }, 10] }
                            ]
                        }
                    }
                },
                {
                    $lookup: {
                        from: 'users',
                        localField: 'author',
                        foreignField: '_id',
                        as: 'author'
                    }
                },
                { $unwind: '$author' },
                {
                    $project: {
                        title: 1,
                        excerpt: 1,
                        category: 1,
                        tags: 1,
                        featuredImage: 1,
                        readTime: 1,
                        views: 1,
                        likeCount: 1,
                        commentCount: 1,
                        trendingScore: 1,
                        publishedAt: 1,
                        'author._id': 1,
                        'author.username': 1,
                        'author.avatar': 1
                    }
                },
                { $sort: { trendingScore: -1 } },
                { $limit: validLimit }
            ]);

            res.status(200).json({
                success: true,
                data: trendingPosts,
                timeframe,
                generatedAt: new Date()
            });

        } catch (error) {
            next(error);
        }
    }

    // Get post categories with counts
    async getCategories(req, res, next) {
        try {
            const categories = await Post.aggregate([
                {
                    $match: { status: 'published' }
                },
                {
                    $group: {
                        _id: '$category',
                        count: { $sum: 1 },
                        latestPost: { $max: '$publishedAt' }
                    }
                },
                {
                    $project: {
                        category: '$_id',
                        count: 1,
                        latestPost: 1,
                        _id: 0
                    }
                },
                { $sort: { count: -1 } }
            ]);

            res.status(200).json({
                success: true,
                data: categories
            });

        } catch (error) {
            next(error);
        }
    }

    // Get popular tags
    async getPopularTags(req, res, next) {
        try {
            const { limit = 20 } = req.query;
            const validLimit = Math.min(Math.max(1, parseInt(limit)), 100);

            const popularTags = await Post.aggregate([
                {
                    $match: { status: 'published' }
                },
                { $unwind: '$tags' },
                {
                    $group: {
                        _id: '$tags',
                        count: { $sum: 1 },
                        latestUse: { $max: '$publishedAt' }
                    }
                },
                {
                    $project: {
                        tag: '$_id',
                        count: 1,
                        latestUse: 1,
                        _id: 0
                    }
                },
                { $sort: { count: -1 } },
                { $limit: validLimit }
            ]);

            res.status(200).json({
                success: true,
                data: popularTags
            });

        } catch (error) {
            next(error);
        }
    }
}

export default new PostsController();