
import type { ShotSlug } from "@/lib/screenshots";

export type Group = "The system" | "Media" | "Machines and games" | "Make";

export type Feature = {
  slug: ShotSlug;
  tag: string;
  group: Group;
  title: string;
  paragraphs: string[];
  detail?: string;
  source: string;
};

export const FEATURES: Feature[] = [
  {
    slug: "decentralized-os",
    tag: "Decentralized",
    group: "The system",
    title: "A desktop that lives in a browser tab.",
    paragraphs: [
      "Windows, a taskbar, a Start menu, and a File Explorer with Desktop, Documents, Downloads, Music, Pictures and Videos: Autonomi OS is a whole desktop, and it runs in a browser tab. Your files are kept in this browser until you choose to put one on the Autonomi network, a network of ordinary computers that stores files for good.",
      "A public upload can be read by anyone with its address; a private one only by whoever holds its key. Both are permanent. Reading from the network is free. Writing costs a one-time payment in ANT, and the OS shows the price before anything is paid.",
    ],
    detail: "Reading the network is free. Writing is paid once.",
    source: "top of os-help.md; What leaves this device; What is free and what costs money",
  },
  {
    slug: "app-store",
    tag: "App Store",
    group: "The system",
    title: "An App Store with signed packs.",
    paragraphs: [
      "Apps come as packs: signed files published on the Autonomi network. Before one installs, the App Store shows what it asks for (the network, uploads you confirm, a folder you choose) and nothing is installed until you press Accept. Update all brings every installed app up to date under one progress bar, and an update that asks for a new permission waits for you.",
      "Any pack installs from its Autonomi address, and anyone can publish a catalog of apps. Add one under Imported apps: the App Store checks each pack against its catalog, its size, SHA-256 and signing key, and says plainly that apps from others are yours to trust or not.",
    ],
    detail: "18 packs at launch, each at its own address.",
    source: "App Store and packs; Imported apps",
  },
  {
    slug: "autotube",
    tag: "Video",
    group: "Media",
    title: "Video, stored where it stays.",
    paragraphs: [
      "AutoTube plays videos stored on the Autonomi network, from a catalog you keep. Free videos comes with the OS and shows at once; your own videos and playlists go into your catalog, a JSON file in a folder you choose.",
      "Import a video by its address, or every video and playlist of another catalog. Set thumbnails, build playlists, and share what you made: AutoTube uploads your catalog as a public file and gives you the address to send to friends.",
    ],
    detail: "Your catalog: one file, shared by one address.",
    source: "AutoTube",
  },
  {
    slug: "automusic",
    tag: "Music",
    group: "Media",
    title: "Your music, your catalog.",
    paragraphs: [
      "AutoMusic plays music stored on the Autonomi network and the songs in your Music folder. Free music, songs anyone may play and pass on, comes with the OS with its albums and playlists. Like a song or add it to a playlist and it is copied into your own catalog.",
      "Add music from the Music folder, from this computer or by an Autonomi address, or bring in every song of another catalog with its albums and playlists. Then upload your songs as a catalog a friend can load.",
    ],
    detail: "Free music: 51 songs in 14 albums.",
    source: "AutoMusic",
  },
  {
    slug: "x86-kolibrios",
    tag: "OS-ception",
    group: "Machines and games",
    title: "A PC inside the OS inside your browser.",
    paragraphs: [
      "Virtual x86 runs a whole PC in the browser. So this is KolibriOS, an operating system, running inside Autonomi OS, an operating system, running inside your browser, which runs on your operating system. OS-ception. Every layer still has a mouse pointer.",
      "Your selected .ISO is downloaded from the Autonomi network and booted up directly inside Autonomi OS. The window follows the machine's screen, the machine's state is saved when you go back to the library, and Start fresh boots it from scratch.",
    ],
    detail: "KolibriOS: a desktop on a 1.4 MB floppy.",
    source: "Virtual x86",
  },
  {
    slug: "flash-player",
    tag: "Flash",
    group: "Media",
    title: "Flash lives on.",
    paragraphs: [
      "The Flash Player plays Flash movies and games with Ruffle. Open Flash, and select from a vast catalog of open Flash files, providing hours of entertainment.",
      "A movie played from a catalog is kept in your folder and opens at once next time. Paste an Autonomi address to download a single Flash file, or import a whole Flash catalog by its address.",
    ],
    detail: "Open Flash: 42 movies and games. SWF and SPL.",
    source: "Flash Player",
  },
  {
    slug: "emulator-roms",
    tag: "Consoles",
    group: "Machines and games",
    title: "Console games, from homebrew to your own ROMs.",
    paragraphs: [
      "The Emulator (EmulatorJS) plays ROMs of the consoles its cores emulate. Homebrew games, a catalog of games anyone may play and pass on, comes with the OS; a game is downloaded into your ROM folder the first time you play it.",
      "Your own ROMs sit beside them, in Documents/Games or a folder you choose. Download a ROM by its Autonomi address, upload one, or import a ROM catalog: a lasting address is followed, so newer versions come by themselves.",
    ],
    detail: "Homebrew games: 43 games, free to play and pass on.",
    source: "Emulator",
  },
  {
    slug: "boxedwine",
    tag: "Windows 9x",
    group: "Machines and games",
    title: "Windows programs of the 1990s, in a tab.",
    paragraphs: [
      "BoxedWine is Wine built for the web: it runs a Windows .exe, or a zip of a program's folder, in the browser. Open-source programs comes with the OS, Tux Paint and Simutrans among them, each downloaded into your programs folder the first time you run it.",
      "The library shows the programs you used first, each with its own icon. Download a program by its address, upload your own, or import a catalog of programs.",
    ],
    detail: "Open-source programs: 17 of them.",
    source: "BoxedWine",
  },
  {
    slug: "games-library",
    tag: "Games",
    group: "Machines and games",
    title: "Games that install in a click.",
    paragraphs: [
      "The games are packs too, each published at its own Autonomi address: DX-Ball, ClassiCube, Cube Racer, Penguin Glide, Pinball, Sandspiel, Snake, SuperTux and TIC-80. Press Install, read what the game asks for, press Accept.",
      "Size is not the point. SuperTux is 285 MB, and it is still one click.",
    ],
    detail: "Nine games, each at its own address.",
    source: "App Store and packs",
  },
  {
    slug: "autonomi-browser",
    tag: "Browser",
    group: "The system",
    title: "A browser for the network, with its own search engine.",
    paragraphs: [
      "The Autonomi Browser opens files on the Autonomi network by their address: Markdown and text as pages, pictures as pictures, sound and video to play. Links lead to other files on the network, and nothing comes from a web server unless you ask for it.",
      "Its home page is AutoSearch, a search engine over the address catalogs the OS holds. Known addresses comes with the OS and lists every public file the OS knows of, so a search finds things out of the box. Tabs, bookmarks, and lasting addresses that always open the newest version.",
    ],
    detail: "Known addresses: 303 addresses to search from the start.",
    source: "Autonomi Browser",
  },
  {
    slug: "website-builder",
    tag: "Site Maker",
    group: "Make",
    title: "Publish a website that stays up.",
    paragraphs: [
      "Site Maker, built into the Autonomi Browser, designs a website page by page, in place, looking as the browser will show it: headings, links, pictures, lists, tables and code. Its pages are kept in Documents/Websites.",
      "Upload a page for an address that always shows exactly that version, or publish it as an upgradable website: one address you share once and move to each new version, so readers always get the newest. Lighthouse, an example site of seven pages, shows what a page can carry.",
    ],
    detail: "Pages are Markdown, up to 8 MB each.",
    source: "Site Maker",
  },
  {
    slug: "pdf-reader",
    tag: "Books",
    group: "Media",
    title: "A library of open books.",
    paragraphs: [
      "The PDF viewer opens on Open library, a catalog of books anyone may read and pass on. Each tile is the book's first page; a book is downloaded into your PDF folder the first time you open it.",
      "Download any PDF by its Autonomi address, upload your own, or import a catalog of documents from someone else.",
    ],
    detail: "Open library: 96 documents.",
    source: "PDF",
  },
  {
    slug: "wallet",
    tag: "Wallet",
    group: "The system",
    title: "Your wallet, your payments, shown first.",
    paragraphs: [
      "The OS uses an Ethereum wallet in your browser (MetaMask) to sign you in and pay for uploads, in ANT on Arbitrum One plus a little ETH for the network's fee. It never asks for your wallet's private key or seed phrase: your wallet shows each payment for you to approve.",
      "Every price is shown before anything is paid, “Uploading costs …”, then Pay or Cancel. Cancel pays nothing. Reading and downloading are free.",
    ],
    detail: "ANT on Arbitrum One. Nothing is paid until you press Pay.",
    source: "Wallet; Upload a file, and what it costs; Privacy and costs",
  },
  {
    slug: "files-anywhere",
    tag: "Any PC",
    group: "The system",
    title: "Your files on any PC.",
    paragraphs: [
      "Your OS snapshot holds every file of this OS. Saving it uploads the files not yet on the Autonomi network (private, unless you choose otherwise), then keeps the list of your files, each one's address or key, with your wallet, encrypted so that only your wallet can read it. A public snapshot, which anyone can load, lists your public files alone.",
      "On another computer, or in a new browser, connect the same wallet and choose Restore from wallet: your files come back from the network to where they were, and nothing is downloaded twice. Saving the snapshot is a small payment; restoring it is free.",
    ],
    detail: "Restoring from your wallet is free.",
    source: "Save your OS snapshot; OS snapshot; Restore files; Get your files back in a new browser",
  },
  {
    slug: "upload",
    tag: "Upload",
    group: "The system",
    title: "Upload once, keep forever.",
    paragraphs: [
      "Right-click a file and choose Autonomi › Upload File, or open Add files to Autonomi with one file or several at once, paid for together. Choose Public, readable by anyone with its address, or Private, readable only by whoever holds its key. Either way it is permanent, and you pay once: there is no fee to keep the file or to read it.",
      "When it is done you get the file's address to copy, open, or save as a small .ant file you can send. Files to update lists what you made or changed since, to upload in one go.",
    ],
    detail: "Store files on the network.",
    source: "Add files to Autonomi; Upload a file, and what it costs; Share a file; Autonomi files (.ant); Files to update",
  },
  {
    slug: "local-ai",
    tag: "Ant",
    group: "The system",
    title: "An assistant that never phones home.",
    paragraphs: [
      "Ant, the OS's helper, answers with a language model that runs in your browser on WebGPU. Install one from the App Store's Models (Qwen3 1.7B or Qwen3 4B): it is downloaded once from the Autonomi network, for free, and kept in this browser.",
      "Ant knows the OS's help and Autonomi's documentation and, if you let it, your files. Nothing you ask leaves the device. It shows its sources, offers what the OS can do next, and never pays, uploads or deletes anything.",
    ],
    detail: "Runs on WebGPU. Nothing you ask leaves the device.",
    source: "Ant; Models; Install a model for Ant; Let Ant read your files",
  },
  {
    slug: "db-viewer",
    tag: "Data",
    group: "Make",
    title: "Open a database like a document.",
    paragraphs: [
      "DBViewer reads, searches and edits database files stored on the Autonomi network. A database is downloaded once into a folder of the OS and opened from there.",
      "Try the sample database from the start screen, for free. Edited a database? DBViewer uploads a new version of it, and you confirm the payment.",
    ],
    detail: "SQLite · CSV · TSV · JSON · XLSX",
    source: "DBViewer",
  },
  {
    slug: "catalog-crafter",
    tag: "Catalogs",
    group: "Make",
    title: "Catalogs: the index the network does not have.",
    paragraphs: [
      "The network keeps files by their address; catalogs say what they are. The Catalog Crafter makes, edits, uploads and downloads them: JSON files that list files with their titles, descriptions, tags and pictures, for an app to show. There is a kind for every app (videos, music, games, programs, systems, documents, Flash, addresses, apps) and you can define kinds of your own.",
      "Each upload is a version, and a lasting address lets others follow a catalog, so its newer versions reach them by themselves. Open in sends a catalog straight to its app.",
    ],
    detail: "A kind of your own travels inside its catalog's file.",
    source: "Catalog Crafter",
  },
];
