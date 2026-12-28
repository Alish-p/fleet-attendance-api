const addMonths = (date, months) => {
  const d = date.getDate();
  date.setMonth(date.getMonth() + +months);
  if (date.getDate() !== d) {
    date.setDate(0);
  }

  // 25th may ends on 24th june
  date.setDate(date.getDate() - 1);

  return date;
};

const addDays = (date, days) => {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
};

const MONTH_PARAM_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

const getMonthDateRange = (month) => {
  if (typeof month !== 'string' || !MONTH_PARAM_REGEX.test(month)) return null;
  const [year, monthNum] = month.split('-').map(Number);
  return {
    start: new Date(Date.UTC(year, monthNum - 1, 1, 0, 0, 0, 0)),
    end: new Date(Date.UTC(year, monthNum, 0, 23, 59, 59, 999)),
  };
};

export { addDays, addMonths, getMonthDateRange };
