const USER_COLORS = ["#1f3f7a", "#2c625c", "#7b3b5c", "#655232", "#554a78", "#3e4751"];

export function colorForUser(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash << 5) - hash + id.charCodeAt(i);
    hash |= 0;
  }
  return USER_COLORS[Math.abs(hash) % USER_COLORS.length];
}
