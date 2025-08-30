import moment from 'moment';

export const getStartOfDay = (date = new Date()) => {
    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);
    return startOfDay;
};

export const getEndOfDay = (date = new Date()) => {
    const endOfDay = new Date(date);
    endOfDay.setHours(23, 59, 59, 999);
    return endOfDay;
};

export const getDaysDifference = (date1, date2) => {
    const oneDay = 24 * 60 * 60 * 1000; // hours*minutes*seconds*milliseconds
    const firstDate = getStartOfDay(new Date(date1));
    const secondDate = getStartOfDay(new Date(date2));
    
    return Math.round((firstDate - secondDate) / oneDay);
};

export const isToday = (date) => {
    const today = getStartOfDay(new Date());
    const checkDate = getStartOfDay(new Date(date));
    return today.getTime() === checkDate.getTime();
};

export const isYesterday = (date) => {
    const yesterday = getStartOfDay(new Date());
    yesterday.setDate(yesterday.getDate() - 1);
    const checkDate = getStartOfDay(new Date(date));
    return yesterday.getTime() === checkDate.getTime();
};

export const getWeekStart = (date = new Date()) => {
    const start = getStartOfDay(new Date(date));
    const day = start.getDay();
    const diff = start.getDate() - day; // First day of the week (Sunday)
    return new Date(start.setDate(diff));
};

export const getMonthStart = (date = new Date()) => {
    const start = getStartOfDay(new Date(date));
    return new Date(start.getFullYear(), start.getMonth(), 1);
};

export const formatDateForStreak = (date) => {
    return moment(date).format('YYYY-MM-DD');
};

export const getDateRange = (startDate, endDate) => {
    const dates = [];
    const current = new Date(startDate);
    const end = new Date(endDate);
    
    while (current <= end) {
        dates.push(new Date(current));
        current.setDate(current.getDate() + 1);
    }
    
    return dates;
};