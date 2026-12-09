import {
  ASK_ANT_EVENT,
  askAnt,
  takeAskedContext,
} from "utils/assistant/askAnt";
import { AI_PROMPT_EVENT, AI_WINDOW_ID } from "utils/constants";


type Global = { initialAiPrompt?: string };

const heard = (run: () => void): string[] => {
  const events: string[] = [];
  const hear = ({ type }: Event): void => {
    events.push(type);
  };

  window.addEventListener(ASK_ANT_EVENT, hear);
  window.addEventListener(AI_PROMPT_EVENT, hear);
  run();
  window.removeEventListener(ASK_ANT_EVENT, hear);
  window.removeEventListener(AI_PROMPT_EVENT, hear);

  return events;
};

describe("asking Ant from elsewhere in the OS", () => {
  afterEach(() => {
    delete (window as Global).initialAiPrompt;
    takeAskedContext();
    document.querySelector(`#${AI_WINDOW_ID}`)?.remove();
  });

  it("has the taskbar open the chat with the question, its context taken once", () => {
    const events = heard(() =>
      askAnt("  What is a DataMap?  ", {
        context: { app: "AutonomiBrowser" },
      })
    );

    expect(events).toStrictEqual([ASK_ANT_EVENT]);
    expect((window as Global).initialAiPrompt).toBe("What is a DataMap?");
    expect(takeAskedContext()).toStrictEqual({ app: "AutonomiBrowser" });
    expect(takeAskedContext()).toBeUndefined();
  });

  it("gives the question to a chat open already", () => {
    const chat = document.createElement("section");

    chat.id = AI_WINDOW_ID;
    document.body.append(chat);

    expect(heard(() => askAnt("What does a model do?"))).toStrictEqual([
      AI_PROMPT_EVENT,
    ]);
    expect(takeAskedContext()).toBeUndefined();
  });

  it("asks nothing for an empty question", () => {
    expect(heard(() => askAnt("   "))).toStrictEqual([]);
    expect((window as Global).initialAiPrompt).toBeUndefined();
  });
});
