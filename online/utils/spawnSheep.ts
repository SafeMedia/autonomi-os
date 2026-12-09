import { withBasePath } from "utils/basePath";
import { TASKBAR_HEIGHT } from "utils/constants";
import { loadFiles } from "utils/functions";

type SheepOptions = {
  allowPopup: string;
  collisionsWith: string[];
  footerMargin: number;
  spawnContainer: HTMLElement;
};

declare global {
  interface Window {
    Sheep?: new (options: SheepOptions) => {
      Start: (animationXmlUrl: string) => void;
    };
  }
}

const PETS: Record<string, [string, number]> = {
  neko: ["/Program Files/eSheep/neko.xml", 1],
  pingus: ["/Program Files/eSheep/pingus.xml", 1],
  sheep: ["/Program Files/eSheep/sheep.xml", 1],
};
const FIRST_PET = PETS.sheep[0];

let oneSheepLaunched = false;

const pickRandomPet = (): string => {
  const petNames = Object.keys(PETS).flatMap((pet) => {
    const [, probability] = PETS[pet];

    return Array.from({ length: probability }).fill(pet) as string[];
  });
  const randomPet = Math.floor(Math.random() * petNames.length);
  const [petPath] = PETS[petNames[randomPet]];

  return petPath;
};

export const spawnSheep = (pickRandom?: boolean): Promise<void> =>
  loadFiles(["/Program Files/eSheep/eSheep.js"]).then(() => {
    if (window.Sheep) {
      const sheep = new window.Sheep({
        allowPopup: "no",
        collisionsWith: [
          "#__next main > nav",
          ".react-draggable section",
          "#webamp .window",
        ],
        footerMargin: TASKBAR_HEIGHT,
        spawnContainer: document.querySelector("main") as HTMLElement,
      });

      if (oneSheepLaunched || pickRandom) {
        sheep.Start(withBasePath(pickRandomPet()));
      } else {
        oneSheepLaunched = true;
        sheep.Start(withBasePath(FIRST_PET));
      }
    }
  });

const sheepSelector =
  "main > div[style*='z-index: 2000'] > img[src^='data:image']";

export const killSheep = (): void => {
  const firstSheep = document.querySelector(sheepSelector) as HTMLElement;

  firstSheep?.parentElement?.remove();
};

export const countSheep = (): number =>
  document.querySelectorAll(sheepSelector).length;
