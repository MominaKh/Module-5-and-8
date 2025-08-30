import validator from 'validator';

export const validateEmail = (email) => {
    return validator.isEmail(email);
};

export const validateMongoId = (id) => {
    return validator.isMongoId(id);
};

export const validateSearchQuery = (query) => {
    if (!query || typeof query !== 'string') return false;
    if (query.trim().length === 0) return false;
    if (query.length > 100) return false;
    return true;
};

export const sanitizeString = (str) => {
    if (typeof str !== 'string') return '';
    return validator.escape(str.trim());
};

export const validatePagination = (page, limit) => {
    const pageNum = parseInt(page) || 1;
    const limitNum = parseInt(limit) || 10;
    
    return {
        page: Math.max(1, pageNum),
        limit: Math.min(Math.max(1, limitNum), 50) // Max 50 items per page
    };
};

export const validateSortOptions = (sort, allowedFields = []) => {
    if (!sort || typeof sort !== 'string') return {};
    
    const [field, order] = sort.split(':');
    
    if (!allowedFields.includes(field)) return {};
    if (!['asc', 'desc'].includes(order)) return {};
    
    return { [field]: order === 'desc' ? -1 : 1 };
};