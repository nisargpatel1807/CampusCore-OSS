const MIN_ATTENDANCE_PERCENT = (() => {
  const value = Number(process.env.ATTENDANCE_MIN_PERCENT || 80);
  return Number.isFinite(value) && value > 0 && value <= 100 ? value : 80;
})();

const attendanceStats = (total, attended) => {
  const percentage = total > 0 ? Number(((attended / total) * 100).toFixed(2)) : 0;
  const minimum = MIN_ATTENDANCE_PERCENT;

  let lecturesNeeded = 0;
  if (percentage < minimum && minimum < 100) {
    const threshold = minimum / 100;
    lecturesNeeded = Math.ceil((threshold * total - attended) / (1 - threshold));
    lecturesNeeded = Math.max(0, lecturesNeeded);
  }

  let maxFutureAbsences = 0;
  if (minimum > 0 && total > 0) {
    maxFutureAbsences = Math.max(0, Math.floor(attended / (minimum / 100) - total));
  }

  return {
    totalLectures: total,
    attended,
    absent: Math.max(0, total - attended),
    percentage,
    requiredPercent: minimum,
    belowRequired: percentage < minimum,
    lecturesNeeded,
    maxFutureAbsences,
  };
};

module.exports = { attendanceStats, MIN_ATTENDANCE_PERCENT };
