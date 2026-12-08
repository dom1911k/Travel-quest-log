/** How Today is ordered through the day. Pure, so it can be tested. */

export type PartOfDay = 'morning' | 'day' | 'evening';
export type TodaySection = 'thisEvening' | 'habits' | 'thing' | 'window' | 'tomorrow' | 'facts';

/** Morning 04:00–11:00, daytime until 18:00, evening from 18:00 until the 04:00 reset. */
export function partOfDay(hour: number): PartOfDay {
  if (hour >= 4 && hour < 11) return 'morning';
  if (hour >= 11 && hour < 18) return 'day';
  return 'evening';
}

/**
 * Morning: the sit first, then today's one thing. Daytime: the one thing first. Evening: the
 * journal, tomorrow's pick and starring the photo together at the top, as "This evening".
 */
export function todaySections(hour: number): TodaySection[] {
  switch (partOfDay(hour)) {
    case 'morning':
      return ['habits', 'thing', 'window', 'tomorrow', 'facts'];
    case 'day':
      return ['thing', 'habits', 'window', 'tomorrow', 'facts'];
    case 'evening':
      return ['thisEvening', 'thing', 'habits', 'window', 'facts'];
  }
}
