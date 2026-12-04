/** Fixed synthetic inputs. A preview and both delivery tests use the same calendar dates. */
export function deliveryTestWeek(localDate: string) {
  const today = new Date(localDate + "T12:00:00Z");
  const end = new Date(today);
  end.setUTCDate(end.getUTCDate() - ((end.getUTCDay() + 6) % 7) - 1);
  const samples = [
    ["calm", "I walked for ten minutes before work."],
    ["neutral", "I read a chapter after dinner."],
    ["tense", "My meeting ran late and I missed my walk."],
    ["calm", "I read another chapter on the train."],
    ["joyful", "I took my ten-minute walk with a friend."],
    ["low", "I felt tired and left my book on the shelf."],
    ["joyful", "I finished a song and played it for a friend."],
  ] as const;
  const days = samples.map(([mood, note], index) => {
    const date = new Date(end);
    date.setUTCDate(date.getUTCDate() + index - 6);
    return { date: date.toISOString().slice(0, 10), pages: 1, moods: [mood], notes: [note] };
  });
  const dates = (...indices: number[]) => indices.map(i => days[i]!.date);
  const habits = [
    { id: "12ea086f-53b1-4a72-ad2e-055b632de351", title: "Ten-minute walk", planned: dates(0,2,4), done: dates(0,4) },
    { id: "70ae26c0-c856-4933-bf3e-2918f27c9363", title: "Read a chapter", planned: dates(1,3,5), done: dates(1,3) },
  ];
  return { days, habits };
}
