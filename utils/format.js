function formatDuration(totalSeconds) {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  if (h > 0) return `${h}시간 ${m}분 ${s}초`;
  if (m > 0) return `${m}분 ${s}초`;
  return `${s}초`;
}

function formatRelativeTime(timestamp) {
  if (!timestamp) return '기록 없음';
  return `<t:${Math.floor(timestamp / 1000)}:R>`;
}

module.exports = { formatDuration, formatRelativeTime };
