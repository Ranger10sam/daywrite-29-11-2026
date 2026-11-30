import { uuid } from "./engine";
import { addDays } from "./schedule";
import {
  RoadmapNodeSchema,
  type Companion,
  type Proposal,
  type Operation,
} from "./companion-schema";
export function makeProposal(
  c: Companion,
  ownerId: string,
  operations: Operation[],
  summary: string,
  source: Proposal["source"] = "manual",
  text = "",
): Proposal {
  return {
    id: uuid(),
    ownerId,
    baseRevision: c.revision,
    source,
    text,
    summary,
    questions: [],
    operations,
  };
}
const words: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  sixteen: 16,
  seventeen: 17,
  nineteen: 19,
  fifteen: 15,
  eighteen: 18,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};
export function normalizedNumbers(text: string): string {
  const compounds = text.replace(
    /\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[ -](one|two|three|four|five|six|seven|eight|nine)\b/gi,
    (_match, tens: string, ones: string) =>
      String(words[tens.toLowerCase()]! + words[ones.toLowerCase()]!),
  );
  return compounds.replace(
    /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)\b/gi,
    (x) => String(words[x.toLowerCase()]),
  );
}
/** Deliberately bounded local development interpreter, never described as remote AI. */
export function interpretMock(
  raw: string,
  c: Companion,
  ownerId: string,
  today: string,
  selectedId?: string,
): Proposal {
  const text = normalizedNumbers(raw).trim();
  const p = makeProposal(
    c,
    ownerId,
    [],
    "Review the extracted details.",
    "mock",
    raw,
  );
  const question = (q: string) => {
    p.questions.push(q);
    return p;
  };
  if (!text)
    return question("Tell me what you would like to record or achieve.");
  if (/\b(cancel|never mind|don't save|do not save)\b/i.test(text))
    return { ...p, summary: "Nothing will be saved." };
  if (
    /\b(didn't|did not|haven't|have not|never|intended to|meant to|hoped to)\b/i.test(
      text,
    )
  )
    return question(
      "This does not clearly describe completed work. No activity will be added; use a reflection or clarify what you actually did.",
    );
  if (/\b(if|might|would|could)\b/i.test(text))
    return question(
      "Is this a plan, a question, or something you already did? You can also save a reflection manually.",
    );
  if (
    /\b(want to|plan to|going to|will)\b/i.test(text) &&
    /read\s+\d+\s+books/i.test(text)
  ) {
    const count = Number(text.match(/read\s+(\d+)\s+books/i)![1]);
    const year = Number(today.slice(0, 4)) + (/next year/i.test(text) ? 1 : 0);
    const root = RoadmapNodeSchema.parse({
      id: uuid(),
      title: `Read ${count} books in ${year}`,
      kind: "journey",
      metric: "children",
      aggregation: "completed_books",
      unit: "books",
      baseline: 0,
      target: count,
      deadline: `${year}-12-31`,
      startDate: `${year}-01-01`,
    });
    p.operations.push({ type: "node", value: root });
    p.summary = `Read ${count} books by ${year}-12-31. Suggested pace: approximately ${Math.round((count / 12) * 10) / 10} books per month, not rigid monthly deadlines. Add each book with its total pages after saving.`;
    return p;
  }
  if (
    /\b(want to|plan to|going to|will|tomorrow|need to|should|hope to|intend to|planning to|next week)\b/i.test(
      text,
    )
  )
    return question(
      "This sounds like a future intention. Use roadmap creation or add an action; no completed activity has been recorded.",
    );
  const explicitDate = text.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
  const date =
    explicitDate ?? (/yesterday/i.test(text) ? addDays(today, -1) : today);
  if (
    /\b(last week|last month|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(
      text,
    ) &&
    !explicitDate
  )
    return question(
      "Please include the exact date as YYYY-MM-DD so I do not guess.",
    );
  const minutesMatch = text.match(/(\d+(?:\.\d+)?)\s*(minutes?|mins?)\b/i);
  const hoursMatch = text.match(/(\d+(?:\.\d+)?)\s*hours?\b/i);
  const minutes =
    minutesMatch || hoursMatch
      ? (minutesMatch ? Number(minutesMatch[1]) : 0) +
        (hoursMatch ? Number(hoursMatch[1]) * 60 : 0)
      : undefined;
  if (
    [...text.matchAll(/\d+(?:\.\d+)?\s*(?:minutes?|mins?)\b/gi)].length > 1 ||
    [...text.matchAll(/\d+(?:\.\d+)?\s*hours?\b/gi)].length > 1
  )
    return question(
      "This message may contain several activities. Local mock mode cannot safely split them; log each activity separately or use configured AI interpretation.",
    );
  const mood = /\b(feel|feeling|felt|mood)\b/i.test(text)
    ? /\b(sad|low|down)\b/i.test(text)
      ? "low"
      : /\b(good|happy|great)\b/i.test(text)
        ? "good"
        : undefined
    : undefined;
  const energy = /\b(exhausted|low energy|tired)\b/i.test(text)
    ? "low"
    : /\b(high energy|energetic)\b/i.test(text)
      ? "high"
      : undefined;
  if (mood || energy)
    p.operations.push({
      type: "checkin",
      value: { id: uuid(), date, mood, energy, note: "" },
    });
  const matches = c.nodes.filter((n) =>
    text.toLowerCase().includes(n.title.toLowerCase()),
  );
  const node = selectedId
    ? c.nodes.find((n) => n.id === selectedId)
    : matches.length === 1
      ? matches[0]
      : undefined;
  if (/\b(away|break|pause)\b/i.test(text)) {
    if (!node) return question("Choose the journey to pause.");
    const dates = text.match(/\b\d{4}-\d{2}-\d{2}\b/g) ?? [];
    if (!dates.length)
      return question(
        "What is the break start date (YYYY-MM-DD)? Include an end date, or say ongoing.",
      );
    if (dates.length === 1 && !/ongoing/i.test(text))
      return question("Add a return/end date, or say ongoing.");
    p.operations.push({
      type: "break",
      value: { id: uuid(), nodeId: node.id, start: dates[0]!, end: dates[1] },
    });
    p.summary =
      "Review your planned unavailability. Existing progress is preserved.";
    return p;
  }
  const pageDelta = text.match(
    /(?:read|reread|re-read)\s+(?:another\s+)?(\d+)\s+pages?/i,
  );
  const position = text.match(/(?:on|reached|at)\s+page\s+(\d+)/i);
  const numeric = text.match(
    /(?:did|ran|walked|completed|logged)\s+(\d+(?:\.\d+)?)\s*([a-z]+)/i,
  );
  const completed = /\b(finished|completed)\b/i.test(text);
  const hasWork =
    !!pageDelta || !!position || !!minutes || !!numeric || completed;
  if (hasWork && !node)
    return question(
      "Choose which book or goal this activity belongs to. I will keep the details you already entered.",
    );
  if (node && hasWork) {
    let mode: "delta" | "absolute" | "reread" | "observation" | "complete" =
      "delta";
    let value = 0;
    if (node.metric === "position") {
      if (position) {
        mode = "absolute";
        value = Number(position[1]);
      } else if (pageDelta) {
        mode = /reread|re-read/i.test(text) ? "reread" : "delta";
        value = Number(pageDelta[1]);
      } else if (
        completed &&
        (/\b(finished|completed)\s+(?:(?:the|my|this)\s+)?book\b/i.test(text) ||
          (text.toLowerCase().includes(node.title.toLowerCase()) &&
            !/\b(chapter|pages|lesson)\b/i.test(text)))
      ) {
        mode = "complete";
        value = node.target;
      } else
        return question(
          "How many pages did you read, or what page have you reached?",
        );
    } else if (node.metric === "deliverable") {
      if (!completed)
        return question(
          "You recorded effort. Did you finish this deliverable? You can save time only through manual logging.",
        );
      mode = "complete";
      value = node.target;
    } else if (node.metric === "children")
      return question("Choose the specific book or deliverable you worked on.");
    else if (node.metric === "observation") {
      const measurement = text.match(
        /(?:time|score|measurement|measured|now|at|was)\s*(?:is|of|:)?\s*(\d+(?:\.\d+)?)/i,
      );
      if (!measurement)
        return question(`What ${node.unit} measurement should be recorded?`);
      mode = "observation";
      value = Number(measurement[1]);
    } else if (node.unit === "minutes" && minutes !== undefined)
      value = minutes;
    else if (numeric && numeric[2]!.toLowerCase() === node.unit.toLowerCase())
      value = Number(numeric[1]);
    else return question(`What amount in ${node.unit} did you complete?`);
    const correction = /\b(actually|correction|not\s+\d+)\b/i.test(text);
    const prior = correction
      ? [...c.activities]
          .reverse()
          .find(
            (a) =>
              a.date === date &&
              !a.voided &&
              a.contributions.some((x) => x.nodeId === node.id) &&
              !c.activities.some((x) => x.supersedes === a.id),
          )
      : undefined;
    if (correction && !prior)
      return question(
        "Choose an existing activity to correct, or include its original date and goal.",
      );
    const contribution = { nodeId: node.id, mode, value, unit: node.unit };
    p.operations.push({
      type: "activity",
      value: {
        id: uuid(),
        date,
        minutes: minutes ?? prior?.minutes,
        note: c.settings.retainTranscript ? raw : (prior?.note ?? ""),
        contributions: prior
          ? prior.contributions.map((x) =>
              x.nodeId === node.id ? contribution : x,
            )
          : [contribution],
        habitIds: prior?.habitIds ?? [],
        supersedes: prior?.id,
        voided: false,
      },
    });
    p.summary = `${correction ? "Correct" : "Record"} ${node.title}: ${mode === "absolute" ? "reading position" : mode} ${value} ${node.unit}${minutes !== undefined ? `, ${minutes} minutes` : "; time not provided"}. Review habit links before saving.`;
  }
  if (!p.operations.length)
    return question(
      "I could not safely extract an update in local mock mode. Choose manual entry, or rephrase with the goal, amount and date.",
    );
  return p;
}
