import { beforeAll, describe, expect, it } from "vitest";
import { tlkProvider } from "../src/game/conversation/tlk";
import type { NpcProfile } from "../src/game/conversation/provider";
import { englishTexts, setGameText } from "../src/data/text";
import { matchStoneColor } from "../src/game/items";
import { LB, HAWKWIND, TAVERN } from "../src/game/town/strings";

// the keyword table words (DS:0x2A90) come from the game catalog
const EN_TOPICS = {
  "msg.town.topicBye": "bye", "msg.town.topicName": "name", "msg.town.topicLook": "look", "msg.town.topicJob": "job",
  "msg.town.topicHealth": "health", "msg.town.topicJoin": "join", "msg.town.topicGive": "give",
  "data.wordOfPassage": "", "data.codexFinal": "",
};
beforeAll(() => setGameText(EN_TOPICS));

const npc: NpcProfile = {
  place: "Testville", tile: 0x52,
  dialogue: {
    questionTrigger: 5, humilityTest: false, turnAwayProb: 0,
    name: "Tester", pronoun: "He", look: "a test", job: "testing", health: "fine",
    response1: "r1", response2: "r2", question: "q?", yes: "y", no: "n",
    keyword1: "RUNE", keyword2: "",
  },
};
const topic = async (input: string, who = npc) => (await tlkProvider.answer(who, input, [])).topic;

describe("TLK conversation provider (1000:A4B4 keyword table)", () => {
  it("matches the first 4 letters, case-insensitively", async () => {
    expect(await topic("job")).toBe("job");
    expect(await topic("HEALTHY")).toBe("health");
    expect(await topic("runes")).toBe("keyword1");
    expect(await topic("bye")).toBe("bye");
  });
  it("stops at an empty keyword (entries after it are unreachable)", async () => {
    expect(await topic("join")).toBe(null);
    expect(await topic("give")).toBe(null);
  });
  it("answers nothing for unknown words", async () => {
    expect(await topic("dragons")).toBe(null);
  });
  it("accepts both translated and original English keywords in a translated game", async () => {
    const fr = {
      "msg.town.topicBye": "adieu", "msg.town.topicName": "nom", "msg.town.topicLook": "aspect",
      "msg.town.topicJob": "métier", "msg.town.topicHealth": "santé", "msg.town.topicJoin": "rejoindre",
      "msg.town.topicGive": "donner",
      "town.lb.keywords": ["adieu", "aide", "santé"],
      "town.hawkwind.none": "aucune", "town.hawkwind.bye": "adieu", "town.hawkwind.virtues": ["Sincérité"],
      "town.tavern.topics": ["pierre noire"],
    };
    const en = {
      ...EN_TOPICS,
      "town.lb.keywords": ["bye", "help", "health"],
      "town.hawkwind.none": "none", "town.hawkwind.bye": "bye", "town.hawkwind.virtues": ["Honesty"],
      "town.tavern.topics": ["black stone"],
    };
    setGameText(fr, en);
    try {
      const frNpc: NpcProfile = {
        place: "Testville", tile: 0x52,
        dialogue: {
          ...npc.dialogue,
          keyword1: "mendiant", keyword2: "pierre",
          origKeyword1: "beggar", origKeyword2: "stone",
        },
      };
      // French keywords
      expect(await topic("nom", frNpc)).toBe("name");
      expect(await topic("metier", frNpc)).toBe("job");
      expect(await topic("sante", frNpc)).toBe("health");
      expect(await topic("mendiant", frNpc)).toBe("keyword1");
      expect(await topic("pierre", frNpc)).toBe("keyword2");
      expect(await topic("rejoindre", frNpc)).toBe("join");
      expect(await topic("donner", frNpc)).toBe("give");
      // Original English keywords still accepted
      expect(await topic("name", frNpc)).toBe("name");
      expect(await topic("job", frNpc)).toBe("job");
      expect(await topic("health", frNpc)).toBe("health");
      expect(await topic("look", frNpc)).toBe("look");
      expect(await topic("bye", frNpc)).toBe("bye");
      expect(await topic("beggar", frNpc)).toBe("keyword1");
      expect(await topic("stone", frNpc)).toBe("keyword2");
      expect(await topic("join", frNpc)).toBe("join");
      expect(await topic("give", frNpc)).toBe("give");
      // englishTexts mirrors LB / Hawkwind / Tavern fallback lists
      expect(englishTexts(LB).keywords).toEqual(["bye", "help", "health"]);
      expect(englishTexts(HAWKWIND).none).toBe("none");
      expect(englishTexts(HAWKWIND).virtues).toEqual(["Honesty"]);
      expect(englishTexts(TAVERN).topics).toEqual(["black stone"]);
    } finally {
      setGameText(EN_TOPICS);
    }
  });
});

describe("stone color matching", () => {
  it("accepts feminine catalog colors and masculine French aliases", () => {
    setGameText({
      ...EN_TOPICS,
      "data.stones": ["Bleue", "Jaune", "Rouge", "Verte", "Orange", "Pourpre", "Blanche", "Noire"],
      "msg.magic.stoneColorAliases": ["Bleu", "", "", "Vert", "", "", "Blanc", "Noir"],
    });
    try {
      expect(matchStoneColor("bleue")).toBe(0);
      expect(matchStoneColor("bleu")).toBe(0);
      expect(matchStoneColor("verte")).toBe(3);
      expect(matchStoneColor("vert")).toBe(3);
      expect(matchStoneColor("blanche")).toBe(6);
      expect(matchStoneColor("blanc")).toBe(6);
      expect(matchStoneColor("noire")).toBe(7);
      expect(matchStoneColor("noir")).toBe(7);
      expect(matchStoneColor("jaune")).toBe(1);
      expect(matchStoneColor("")).toBe(-1);
      expect(matchStoneColor("grise")).toBe(-1);
    } finally {
      setGameText(EN_TOPICS);
    }
  });
});
