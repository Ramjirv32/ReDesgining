export const formatTime12Hr = (timeStr: string): string => {
  if (!timeStr) return "08:00 PM";
  
  // Check if it already contains AM/PM
  if (timeStr.includes("AM") || timeStr.includes("PM")) return timeStr;

  const [hours, minutes] = timeStr.split(':').map(Number);
  if (isNaN(hours) || isNaN(minutes)) return timeStr;

  const ampm = hours >= 12 ? 'PM' : 'AM';
  const hours12 = hours % 12 || 12;
  return `${hours12.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')} ${ampm}`;
};
