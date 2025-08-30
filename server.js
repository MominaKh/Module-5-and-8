// server.js
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import helmet from 'helmet';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import connectDB from './config/database.js';
import errorHandler from './middleware/errorHandler.js';

// Route imports
import contentLibraryRoutes from './routes/contentLibrary.js';
import userRetentionRoutes from './routes/userRetention.js';
import postsRoutes from './routes/posts.js';

// Load environment variables
dotenv.config();

// Initialize Express app
const app = express();

// Connect to MongoDB
connectDB();

// Security middleware
app.use(helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" }
}));

// Rate limiting
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 1000, // Limit each IP to 1000 requests per windowMs
    message: {
        error: 'Too many requests from this IP, please try again later.',
        retryAfter: '15 minutes'
    }
});

app.use(limiter);

// Compression middleware
app.use(compression());

// Body parsing middleware
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// CORS configuration
const corsOptions = {
    origin: process.env.NODE_ENV === 'production' 
        ? ['https://yourdomain.com'] 
        : ['http://localhost:3000', 'http://localhost:3001'],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-user-id']
};

app.use(cors(corsOptions));

// Health check endpoint
app.get('/api/health', (req, res) => {
    res.status(200).json({
        success: true,
        message: 'ByteHive Backend Server is running',
        timestamp: new Date().toISOString(),
        environment: process.env.NODE_ENV || 'development'
    });
});

// API Routes
app.use('/api/content', contentLibraryRoutes);
app.use('/api/retention', userRetentionRoutes);
app.use('/api/posts', postsRoutes);

// 404 handler for undefined routes
app.use(/.*/, (req, res) => {
    res.status(404).json({
        success: false,
        message: `Route ${req.originalUrl} not found`,
        availableRoutes: {
            content: '/api/content',
            retention: '/api/retention',
            posts: '/api/posts',
            health: '/api/health'
        }
    });
});


// Global error handler (must be last)
app.use(errorHandler);

// Start server
const PORT = process.env.PORT || 5000;

const server = app.listen(PORT, () => {
    console.log(`
    🚀 ByteHive Backend Server is running!
    📱 Environment: ${process.env.NODE_ENV || 'development'}
    🌐 Port: ${PORT}
    📊 Database: ${process.env.MONGODB_URI ? 'Connected' : 'Not configured'}
    🔗 Health Check: http://localhost:${PORT}/api/health
    
    Available Routes:
    📚 Content Library: http://localhost:${PORT}/api/content
    📈 User Retention: http://localhost:${PORT}/api/retention
    📝 Posts: http://localhost:${PORT}/api/posts
    `);
});

// Graceful shutdown
process.on('SIGTERM', () => {
    console.log('SIGTERM received, shutting down gracefully');
    server.close(() => {
        console.log('Process terminated');
    });
});

process.on('uncaughtException', (error) => {
    console.log('Uncaught Exception:', error.message);
    process.exit(1);
});

process.on('unhandledRejection', (error) => {
    console.log('Unhandled Rejection:', error.message);
    server.close(() => {
        process.exit(1);
    });
});

export default app;